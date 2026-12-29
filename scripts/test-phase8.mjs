import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (!(k in process.env)) process.env[k] = v;
  }
}

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

function buildValidChain(dictWords, startWord, length) {
  const byFirst = new Map();
  for (const w of dictWords) {
    if (w.length < 3 || w.length > 10) continue;
    const ch = w[0];
    let arr = byFirst.get(ch);
    if (!arr) {
      arr = [];
      byFirst.set(ch, arr);
    }
    arr.push(w);
  }
  const used = new Set([startWord.toLowerCase()]);
  const chain = [];
  let req = startWord[startWord.length - 1].toLowerCase();
  for (let i = 0; i < length; i++) {
    const bucket = byFirst.get(req) || [];
    let picked = null;
    for (const w of bucket) {
      if (!used.has(w)) {
        // Ensure next letter has plenty of words
        const end = w[w.length - 1];
        if ((byFirst.get(end)?.length || 0) > 200) {
          picked = w;
          break;
        }
      }
    }
    if (!picked) {
      picked = bucket.find((w) => !used.has(w));
    }
    if (!picked) throw new Error(`Could not build 300-word chain at step ${i} for letter ${req}`);
    used.add(picked);
    chain.push(picked);
    req = picked[picked.length - 1];
  }
  return chain;
}

async function main() {
  loadEnvLocal();
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3008";

  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const aId = crypto.randomUUID();
  const bId = crypto.randomUUID();
  const aTok = crypto.randomBytes(32).toString("base64url");
  const bTok = crypto.randomBytes(32).toString("base64url");
  const createdRooms = [];
  const hdr = (t) => ({ "Content-Type": "application/json", Authorization: `Bearer ${t}` });

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    const exp = new Date(Date.now() + 86_400_000);
    for (const [id, email, uid, name, tok] of [
      [aId, `p8-a-${aId.slice(0, 6)}@test.local`, "008801", "AliceP8", aTok],
      [bId, `p8-b-${bId.slice(0, 6)}@test.local`, "008802", "BobP8", bTok],
    ]) {
      await pool.execute("INSERT INTO users (id, email, email_verified) VALUES (?, ?, 1)", [id, email]);
      await pool.execute(
        "INSERT INTO profiles (user_id, uid, display_name, presence_status, last_seen_at) VALUES (?, ?, ?, 'online', NOW(3))",
        [id, uid, name]
      );
      await pool.execute(
        "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
        [crypto.randomUUID(), id, sha256(tok), exp]
      );
    }

    console.log("\n=== Phase 8 PWA, Security, 300-Word & Edge-Case QA Suite ===");

    await check("Health endpoint, PWA manifest, icons, SW, and security headers", async () => {
      const h = await fetch(`${baseUrl}/api/v1/health`);
      assert.equal(h.status, 200);
      assert.equal(h.headers.get("x-content-type-options"), "nosniff");
      assert.equal(h.headers.get("x-frame-options"), "DENY");
      assert.equal(h.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      const hBody = await h.json();
      assert.equal(hBody.status, "ok");
      assert.equal(hBody.database, "connected");
      assert.ok(hBody.dictionary.wordCount > 270000);

      const m = await fetch(`${baseUrl}/manifest.webmanifest`);
      assert.equal(m.status, 200);
      const manifest = await m.json();
      assert.equal(manifest.short_name, "M-Word");
      assert.equal(manifest.display, "standalone");
      assert.ok(manifest.icons.length >= 3);

      for (const icon of ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png", "/sw.js"]) {
        const res = await fetch(`${baseUrl}${icon}`);
        assert.equal(res.status, 200, `Missing asset: ${icon}`);
      }
      const swRes = await fetch(`${baseUrl}/sw.js`);
      assert.equal(swRes.headers.get("service-worker-allowed"), "/");
    });

    await check("Security: malformed JSON, SQLi-like UID lookup, and unauth access blocked", async () => {
      const badJson = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: hdr(aTok),
        body: "{not-json",
      });
      assert.equal(badJson.status, 400);

      const sqli = await fetch(`${baseUrl}/api/v1/friends/lookup?uid=${encodeURIComponent("008801' OR '1'='1")}`, {
        headers: hdr(aTok),
      });
      assert.equal(sqli.status, 400);

      const badAdmin = await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: hdr(aTok) });
      assert.equal(badAdmin.status, 403);
    });

    await check("Deep negative scores (-4.5) & exact Draw/Tie result persisted cleanly", async () => {
      const roomId = crypto.randomUUID();
      const matchId = crypto.randomUUID();
      createdRooms.push(roomId);
      await pool.execute(
        `INSERT INTO game_rooms (id, code, host_id, name, visibility, status, word_target, turn_timer_seconds, min_word_length, lives_per_player, max_players, expires_at)
         VALUES (?, 'P8DRAW', ?, 'Draw Test', 'private', 'playing', 2, 0, 2, 3, 2, NOW(3) + INTERVAL 1 HOUR)`,
        [roomId, aId]
      );
      await pool.execute(
        `INSERT INTO matches (id, room_id, room_code, status, word_target, turn_timer_seconds, min_word_length, lives_per_player, starting_word, current_word, required_letter, current_turn_user_id, turn_seq)
         VALUES (?, ?, 'P8DRAW', 'active', 2, 0, 2, 3, 'APPLE', 'APPLE', 'E', ?, 1)`,
        [matchId, roomId, aId]
      );
      await pool.execute(
        `INSERT INTO match_players (match_id, user_id, turn_order, score) VALUES (?, ?, 1, 0), (?, ?, 2, 0)`,
        [matchId, aId, matchId, bId]
      );

      // Both players get 1 offensive (-2), 1 invalid (-0.5), 1 valid (+1) => exact tie at -1.5!
      let seq = 1;
      for (const [tok, word] of [
        [aTok, "f.u.c.k"], // -2
        [bTok, "s_h_i_t"], // -2
        [aTok, "zzzzzz"],  // -0.5
        [bTok, "yyyyyy"],  // -0.5
        [aTok, "echo"],    // +1 (accepted #1, next 'O')
        [bTok, "orbit"],   // +1 (accepted #2 -> completed!)
      ]) {
        const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
          method: "POST",
          headers: hdr(tok),
          body: JSON.stringify({ word, expectedSeq: seq++ }),
        });
        assert.equal(res.status, 200);
      }

      const finalMatch = (await (await fetch(`${baseUrl}/api/v1/matches/${matchId}`, { headers: hdr(aTok) })).json()).match;
      assert.equal(finalMatch.status, "completed");
      assert.equal(finalMatch.isDraw, true);
      assert.equal(finalMatch.winnerId, null);
      assert.equal(finalMatch.players[0].score, -1.5);
      assert.equal(finalMatch.players[1].score, -1.5);
      assert.equal(finalMatch.players[0].result, "draw");
      assert.equal(finalMatch.players[1].result, "draw");
      assert.equal(finalMatch.moves[0].displayWord, "Removed word");
      assert.equal(finalMatch.moves[1].displayWord, "Removed word");
    });

    await check("Full 300-word match completes end-to-end with exact scores, draw & 300 audit rows", async () => {
      const dictPath = path.join(process.cwd(), "public", "data", "dictionary-en-v1.txt");
      const dictWords = fs.readFileSync(dictPath, "utf8").split(/\r?\n/).filter((w) => w.length >= 3);
      const chain = buildValidChain(dictWords, "APPLE", 300);

      const roomId = crypto.randomUUID();
      const matchId = crypto.randomUUID();
      createdRooms.push(roomId);
      await pool.execute(
        `INSERT INTO game_rooms (id, code, host_id, name, visibility, status, word_target, turn_timer_seconds, min_word_length, lives_per_player, max_players, expires_at)
         VALUES (?, 'P8300W', ?, '300-Word Test', 'private', 'playing', 300, 0, 2, 3, 2, NOW(3) + INTERVAL 1 HOUR)`,
        [roomId, aId]
      );
      await pool.execute(
        `INSERT INTO matches (id, room_id, room_code, status, word_target, turn_timer_seconds, min_word_length, lives_per_player, starting_word, current_word, required_letter, current_turn_user_id, turn_seq)
         VALUES (?, ?, 'P8300W', 'active', 300, 0, 2, 3, 'APPLE', 'APPLE', 'E', ?, 1)`,
        [matchId, roomId, aId]
      );
      await pool.execute(
        `INSERT INTO match_players (match_id, user_id, turn_order, score) VALUES (?, ?, 1, 0), (?, ?, 2, 0)`,
        [matchId, aId, matchId, bId]
      );

      let lastBody = null;
      for (let i = 0; i < 300; i++) {
        const tok = i % 2 === 0 ? aTok : bTok;
        const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
          method: "POST",
          headers: hdr(tok),
          body: JSON.stringify({ word: chain[i], expectedSeq: i + 1 }),
        });
        assert.equal(res.status, 200, `Move ${i + 1} (${chain[i]}) failed with ${res.status}`);
        lastBody = await res.json();
      }

      assert.equal(lastBody.match.status, "completed");
      assert.equal(lastBody.match.successfulWordCount, 300);
      assert.equal(lastBody.match.isDraw, true);
      assert.equal(lastBody.match.players[0].score, 150);
      assert.equal(lastBody.match.players[1].score, 150);

      const [[moveCount]] = await pool.execute(
        "SELECT COUNT(*) AS cnt FROM match_moves WHERE match_id = ?",
        [matchId]
      );
      const [[scoreCount]] = await pool.execute(
        "SELECT COUNT(*) AS cnt FROM match_score_events WHERE match_id = ?",
        [matchId]
      );
      assert.equal(Number(moveCount.cnt), 300);
      assert.equal(Number(scoreCount.cnt), 300);
    });

    console.log(`\nAll ${passed} Phase 8 QA checks passed cleanly!\n`);
  } finally {
    if (createdRooms.length > 0) {
      const ph = createdRooms.map(() => "?").join(", ");
      await pool.execute(`DELETE FROM game_rooms WHERE id IN (${ph})`, createdRooms);
    }
    await pool.execute("DELETE FROM users WHERE id IN (?, ?)", [aId, bId]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\nPHASE 8 QA FAILED:", err);
  process.exit(1);
});
