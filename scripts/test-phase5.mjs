import { execSync } from "node:child_process";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import mysql from "mysql2/promise";

const outDir = path.join(process.cwd(), ".tmp-test-engine");
execSync(
  `npx tsc src/core/game-engine/index.ts --outDir "${outDir}" --module commonjs --target es2022 --moduleResolution node --esModuleInterop --skipLibCheck`,
  { stdio: "inherit" }
);
const require = createRequire(import.meta.url);
const {
  applyScoreDelta,
  createSetDictionary,
  isOffensiveWord,
  rankPlayers,
  REMOVED_WORD_LABEL,
  validateMove,
} = require(path.join(outDir, "index.js"));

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

async function main() {
  loadEnvLocal();
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  console.log("\n=== Phase 5 Pure Game Engine & Edge Case Tests ===");

  const dict = createSetDictionary(
    ["apple", "elephant", "tiger", "rabbit", "class", "classic", "assassin", "basement", "grape", "cocktail", "therapist", "scunthorpe", "shift", "button", "anchor", "echo", "ember"],
    "test-v1"
  );

  await check("Accepts valid chained word with whitespace/case normalization (+1)", async () => {
    const res = validateMove({
      rawWord: "  ElEpHaNt  ",
      requiredLetter: "E",
      usedWords: new Set(["apple"]),
      dictionary: dict,
    });
    assert.equal(res.isValid, true);
    assert.equal(res.scoreDelta, 1);
    assert.equal(res.displayWord, "ELEPHANT");
    assert.equal(res.nextRequiredLetter, "T");
    assert.equal(res.incrementsWordCount, true);
  });

  await check("Rejects wrong starting letter (-0.5) & keeps required letter", async () => {
    const res = validateMove({
      rawWord: "tiger",
      requiredLetter: "E",
      usedWords: new Set(["apple"]),
      dictionary: dict,
    });
    assert.equal(res.isValid, false);
    assert.equal(res.code, "WRONG_START_LETTER");
    assert.equal(res.scoreDelta, -0.5);
    assert.equal(res.nextRequiredLetter, "E");
    assert.equal(res.incrementsWordCount, false);
  });

  await check("Rejects non-alphabet, numbers, hyphens, abbreviations, spaces (-0.5)", async () => {
    for (const bad of ["e-mail", "e123", "echo!", "e cho", "U.S."]) {
      const res = validateMove({
        rawWord: bad,
        requiredLetter: "E",
        usedWords: new Set(["apple"]),
        dictionary: dict,
      });
      assert.equal(res.isValid, false);
      assert.equal(res.code, "INVALID_FORMAT");
      assert.equal(res.scoreDelta, -0.5);
    }
  });

  await check("Rejects 1-letter words (-0.5)", async () => {
    const res = validateMove({
      rawWord: "e",
      requiredLetter: "E",
      usedWords: new Set(["apple"]),
      dictionary: dict,
    });
    assert.equal(res.code, "TOO_SHORT");
    assert.equal(res.scoreDelta, -0.5);
  });

  await check("Rejects repeated word in same match (-0.5)", async () => {
    const res = validateMove({
      rawWord: "apple",
      requiredLetter: "A",
      usedWords: new Set(["apple"]),
      dictionary: dict,
    });
    assert.equal(res.code, "ALREADY_USED");
    assert.equal(res.scoreDelta, -0.5);
  });

  await check("Rejects non-dictionary / misspelled word (-0.5)", async () => {
    const res = validateMove({
      rawWord: "elephnttt",
      requiredLetter: "E",
      usedWords: new Set(["apple"]),
      dictionary: dict,
    });
    assert.equal(res.code, "NOT_IN_DICTIONARY");
    assert.equal(res.scoreDelta, -0.5);
  });

  await check("Offensive filter takes priority (-2), catches bypasses & hides word as 'Removed word'", async () => {
    for (const bad of ["fuck", "F.U.C.K", "f u c k", "fuuuuck", "sh1t", "b1tch", "a$$hole", "s_h_i_t"]) {
      assert.equal(isOffensiveWord(bad), true, `Expected offensive: ${bad}`);
      const res = validateMove({
        rawWord: bad,
        requiredLetter: "E", // even wrong starting letter -> offensive MUST take priority!
        usedWords: new Set(["apple"]),
        dictionary: dict,
      });
      assert.equal(res.code, "OFFENSIVE_WORD");
      assert.equal(res.isOffensive, true);
      assert.equal(res.scoreDelta, -2);
      assert.equal(res.displayWord, REMOVED_WORD_LABEL);
      assert.equal(res.incrementsWordCount, false);
    }
  });

  await check("No false positives on benign words with prohibited substrings", async () => {
    for (const safe of ["class", "classic", "assassin", "basement", "grape", "cocktail", "therapist", "scunthorpe", "shift", "button"]) {
      assert.equal(isOffensiveWord(safe), false, `False positive on safe word: ${safe}`);
    }
  });

  await check("Negative score math avoids floating point drift & tie-breakers work", async () => {
    assert.equal(applyScoreDelta(0, -0.5), -0.5);
    assert.equal(applyScoreDelta(-0.5, -2), -2.5);
    assert.equal(applyScoreDelta(-2.5, 1), -1.5);

    const ranked = rankPlayers([
      { userId: "a", displayName: "A", turnOrder: 1, score: 2, validWords: 3, invalidPenalties: 0, offensivePenalties: 0, timeouts: 2 },
      { userId: "b", displayName: "B", turnOrder: 2, score: 2, validWords: 3, invalidPenalties: 1, offensivePenalties: 0, timeouts: 0 },
    ]);
    assert.equal(ranked.isDraw, false);
    assert.equal(ranked.winnerUserId, "b");

    const draw = rankPlayers([
      { userId: "a", displayName: "A", turnOrder: 1, score: 1.5, validWords: 2, invalidPenalties: 1, offensivePenalties: 0, timeouts: 0 },
      { userId: "b", displayName: "B", turnOrder: 2, score: 1.5, validWords: 2, invalidPenalties: 1, offensivePenalties: 0, timeouts: 0 },
    ]);
    assert.equal(draw.isDraw, true);
    assert.equal(draw.winnerUserId, null);
  });

  console.log("\n=== Phase 5 Server-Authoritative Match API, Concurrency & Anti-Cheat Tests ===");

  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3004";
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
  const roomId = crypto.randomUUID();
  const matchId = crypto.randomUUID();
  const roomCode = "P5TEST";

  const hdr = (t) => ({ "Content-Type": "application/json", Authorization: `Bearer ${t}` });

  try {
    const exp = new Date(Date.now() + 86_400_000);
    for (const [id, email, uid, name, tok] of [
      [aId, `p5-a-${aId.slice(0, 6)}@test.local`, "005501", "AliceP5", aTok],
      [bId, `p5-b-${bId.slice(0, 6)}@test.local`, "005502", "BobP5", bTok],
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

    await pool.execute(
      `INSERT INTO game_rooms (id, code, host_id, name, visibility, status, word_target, turn_timer_seconds, min_word_length, lives_per_player, max_players, expires_at)
       VALUES (?, ?, ?, 'Phase5 Room', 'private', 'playing', 2, 20, 2, 3, 2, NOW(3) + INTERVAL 2 HOUR)`,
      [roomId, roomCode, aId]
    );
    await pool.execute(
      `INSERT INTO matches (
        id, room_id, room_code, status, word_target, turn_timer_seconds,
        min_word_length, lives_per_player, starting_word, current_word,
        required_letter, current_turn_user_id, turn_seq, turn_deadline_at
      ) VALUES (?, ?, ?, 'active', 2, 20, 2, 3, 'APPLE', 'APPLE', 'E', ?, 1, NOW(3) + INTERVAL 20 SECOND)`,
      [matchId, roomId, roomCode, aId]
    );
    await pool.execute(
      `INSERT INTO match_players (match_id, user_id, turn_order, score, lives_remaining)
       VALUES (?, ?, 1, 0, 3), (?, ?, 2, 0, 3)`,
      [matchId, aId, matchId, bId]
    );

    await check("Rejects out-of-turn submission (403)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
        method: "POST",
        headers: hdr(bTok),
        body: JSON.stringify({ word: "elephant", expectedSeq: 1 }),
      });
      assert.equal(res.status, 403);
    });

    await check("Prevents duplicate simultaneous submissions on same turn (atomic lock)", async () => {
      const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
          method: "POST",
          headers: hdr(aTok),
          body: JSON.stringify({ word: "ELEPHANT", expectedSeq: 1 }),
        }),
        fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
          method: "POST",
          headers: hdr(aTok),
          body: JSON.stringify({ word: "EAGLE", expectedSeq: 1 }),
        }),
      ]);
      const statuses = [r1.status, r2.status].sort();
      assert.equal(statuses[0], 200);
      assert.ok(statuses[1] === 403 || statuses[1] === 409, `Expected 403/409, got ${statuses[1]}`);
    });

    await check("Offensive word applies -2 penalty, hides word as 'Removed word', does NOT advance word count", async () => {
      const snap0 = (await (await fetch(`${baseUrl}/api/v1/matches/${matchId}`, { headers: hdr(bTok) })).json()).match;
      const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
        method: "POST",
        headers: hdr(bTok),
        body: JSON.stringify({ word: "sh1t", expectedSeq: snap0.turnSeq }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.outcome.isOffensive, true);
      assert.equal(body.outcome.scoreDelta, -2);
      assert.equal(body.outcome.displayWord, REMOVED_WORD_LABEL);
      assert.equal(body.match.successfulWordCount, 1);

      const lastMove = body.match.moves[body.match.moves.length - 1];
      assert.equal(lastMove.displayWord, REMOVED_WORD_LABEL);
      const bob = body.match.players.find((p) => p.userId === bId);
      assert.equal(bob.score, -2);
    });

    await check("Expired turn rejects submitted word, applies -0.5 timeout penalty, advances turn", async () => {
      await pool.execute(
        "UPDATE matches SET turn_deadline_at = NOW(3) - INTERVAL 2 SECOND WHERE id = ?",
        [matchId]
      );
      const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
        method: "POST",
        headers: hdr(aTok),
        body: JSON.stringify({ word: "tiger", expectedSeq: 3 }),
      });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, "TIME_EXPIRED");
      const alice = body.match.players.find((p) => p.userId === aId);
      assert.equal(alice.score, 0.5); // +1 - 0.5 = 0.5
      assert.equal(body.match.currentTurnUserId, bId);
    });

    await check("Hitting word_target completes match, computes rankings, writes score_events & profile stats", async () => {
      const snap = (await (await fetch(`${baseUrl}/api/v1/matches/${matchId}`, { headers: hdr(bTok) })).json()).match;
      // Pick a valid word matching whichever letter won the concurrency race ("E" -> "ECHO", "T" -> "TIGER")
      const nextWord = snap.requiredLetter === "T" ? "tiger" : "echo";
      const res = await fetch(`${baseUrl}/api/v1/matches/${matchId}/moves`, {
        method: "POST",
        headers: hdr(bTok),
        body: JSON.stringify({ word: nextWord, expectedSeq: snap.turnSeq }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.outcome.isValid, true);
      assert.equal(body.match.status, "completed");
      assert.equal(body.match.successfulWordCount, 2);
      assert.equal(body.match.winnerId, aId); // Alice 0.5 vs Bob -1.0

      const [scoreEvents] = await pool.execute(
        "SELECT delta, reason FROM match_score_events WHERE match_id = ?",
        [matchId]
      );
      assert.equal(scoreEvents.length, 4);

      const [auditEvents] = await pool.execute(
        "SELECT event_type FROM match_events WHERE match_id = ?",
        [matchId]
      );
      assert.ok(auditEvents.length >= 4);

      const [profiles] = await pool.execute(
        "SELECT user_id, total_matches, total_wins, total_losses, highest_score FROM profiles WHERE user_id IN (?, ?)",
        [aId, bId]
      );
      const aliceProfile = profiles.find((p) => p.user_id === aId);
      assert.equal(Number(aliceProfile.total_matches), 1);
      assert.equal(Number(aliceProfile.total_wins), 1);
      assert.equal(Number(aliceProfile.highest_score), 0.5);
    });

    console.log(`\nAll ${passed} Phase 5 checks passed cleanly!\n`);
  } finally {
    await pool.execute("DELETE FROM game_rooms WHERE id = ?", [roomId]);
    await pool.execute("DELETE FROM users WHERE id IN (?, ?)", [aId, bId]);
    await pool.end();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("\nPHASE 5 TEST FAILED:", err);
  process.exit(1);
});
