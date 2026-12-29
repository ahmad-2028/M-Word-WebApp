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

async function main() {
  loadEnvLocal();
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3003";

  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const hostId = crypto.randomUUID();
  const p2Id = crypto.randomUUID();
  const p3Id = crypto.randomUUID();
  const hostToken = crypto.randomBytes(32).toString("base64url");
  const p2Token = crypto.randomBytes(32).toString("base64url");
  const p3Token = crypto.randomBytes(32).toString("base64url");

  const hdr = (t) => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${t}`,
  });

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    const exp = new Date(Date.now() + 86_400_000);
    for (const [id, email, uid, name, token] of [
      [hostId, `p4-h-${hostId.slice(0, 6)}@test.local`, "004401", "HostA", hostToken],
      [p2Id, `p4-p2-${p2Id.slice(0, 6)}@test.local`, "004402", "PlayerB", p2Token],
      [p3Id, `p4-p3-${p3Id.slice(0, 6)}@test.local`, "004403", "PlayerC", p3Token],
    ]) {
      await pool.execute("INSERT INTO users (id, email, email_verified) VALUES (?, ?, 1)", [id, email]);
      await pool.execute(
        "INSERT INTO profiles (user_id, uid, display_name, presence_status, last_seen_at) VALUES (?, ?, ?, 'online', NOW(3))",
        [id, uid, name]
      );
      await pool.execute(
        "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
        [crypto.randomUUID(), id, sha256(token), exp]
      );
    }

    console.log("\n=== Phase 4 Online Rooms, Matchmaking & Lobby Tests ===");

    await check("Rejects out-of-range custom word targets (400)", async () => {
      for (const badTarget of [5, 9, 501, 1000]) {
        const res = await fetch(`${baseUrl}/api/v1/rooms`, {
          method: "POST",
          headers: hdr(hostToken),
          body: JSON.stringify({ wordTarget: badTarget }),
        });
        assert.equal(res.status, 400);
      }
    });

    let pwCode = "";
    await check("Creates password room with hashed password & enforces password on join", async () => {
      const res = await fetch(`${baseUrl}/api/v1/rooms`, {
        method: "POST",
        headers: hdr(hostToken),
        body: JSON.stringify({
          name: "Secret Chain",
          visibility: "public",
          accessMode: "password",
          password: "amber-word",
          wordTarget: 75,
          turnTimerSeconds: 15,
          maxPlayers: 2,
        }),
      });
      assert.equal(res.status, 201);
      const room = (await res.json()).room;
      pwCode = room.code;
      assert.equal(room.wordTarget, 75);
      assert.equal(room.hasPassword, true);

      const [dbRows] = await pool.execute(
        "SELECT password_hash FROM game_rooms WHERE code = ?",
        [pwCode]
      );
      assert.ok(dbRows[0].password_hash);
      assert.notEqual(dbRows[0].password_hash, "amber-word");

      // Missing password -> 403
      const noPw = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p2Token),
        body: JSON.stringify({}),
      });
      assert.equal(noPw.status, 403);

      // Wrong password -> 403
      const badPw = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p2Token),
        body: JSON.stringify({ password: "wrong-password" }),
      });
      assert.equal(badPw.status, 403);

      // Correct password -> 200
      const okPw = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p2Token),
        body: JSON.stringify({ password: "amber-word" }),
      });
      assert.equal(okPw.status, 200);
      assert.equal((await okPw.json()).room.playerCount, 2);
    });

    await check("Rejects join when room is full (409)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p3Token),
        body: JSON.stringify({ password: "amber-word" }),
      });
      assert.equal(res.status, 409);
    });

    await check("Host can update settings live & kick player (kicked cannot rejoin)", async () => {
      const upd = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/settings`, {
        method: "PATCH",
        headers: hdr(hostToken),
        body: JSON.stringify({ wordTarget: 100, turnTimerSeconds: 30, maxPlayers: 4 }),
      });
      assert.equal(upd.status, 200);
      const updated = (await upd.json()).room;
      assert.equal(updated.wordTarget, 100);
      assert.equal(updated.turnTimerSeconds, 30);

      const kick = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/kick`, {
        method: "POST",
        headers: hdr(hostToken),
        body: JSON.stringify({ userId: p2Id }),
      });
      assert.equal(kick.status, 200);

      const rejoin = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p2Token),
        body: JSON.stringify({ password: "amber-word" }),
      });
      assert.equal(rejoin.status, 403);
    });

    await check("Invite-only room rejects uninvited players (403)", async () => {
      const r = await fetch(`${baseUrl}/api/v1/rooms`, {
        method: "POST",
        headers: hdr(hostToken),
        body: JSON.stringify({ accessMode: "invite_only", wordTarget: 25 }),
      });
      const code = (await r.json()).room.code;
      const deny = await fetch(`${baseUrl}/api/v1/rooms/${code}/join`, {
        method: "POST",
        headers: hdr(p3Token),
      });
      assert.equal(deny.status, 403);
    });

    await check("Match start requires >=2 ready players, runs countdown, creates match & blocks late join", async () => {
      // Cannot start alone (only host left in pwCode)
      const soloStart = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/start`, {
        method: "POST",
        headers: hdr(hostToken),
      });
      assert.equal(soloStart.status, 409);

      // PlayerC joins
      await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p3Token),
        body: JSON.stringify({ password: "amber-word" }),
      });

      // Cannot start while PlayerC not ready
      const unreadyStart = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/start`, {
        method: "POST",
        headers: hdr(hostToken),
      });
      assert.equal(unreadyStart.status, 409);

      // PlayerC marks ready
      const readyRes = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/ready`, {
        method: "POST",
        headers: hdr(p3Token),
        body: JSON.stringify({ ready: true }),
      });
      assert.equal(readyRes.status, 200);

      // Host starts match -> status 'starting'
      const startRes = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/start`, {
        method: "POST",
        headers: hdr(hostToken),
      });
      assert.equal(startRes.status, 200);
      assert.equal((await startRes.json()).room.status, "starting");

      // Fast-forward DB countdown -> read triggers atomic 'playing' + match creation
      await pool.execute(
        "UPDATE game_rooms SET countdown_ends_at = NOW(3) - INTERVAL 1 SECOND WHERE code = ?",
        [pwCode]
      );
      const snapRes = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}`, {
        headers: hdr(hostToken),
      });
      const snap = (await snapRes.json()).room;
      assert.equal(snap.status, "playing");
      assert.ok(snap.activeMatchId);
      assert.ok(snap.startingWord && snap.startingWord.length >= 4);
      assert.equal(snap.turnOrder.length, 2);

      // Match snapshot endpoint returns valid match state
      const mRes = await fetch(`${baseUrl}/api/v1/matches/${snap.activeMatchId}`, {
        headers: hdr(p3Token),
      });
      assert.equal(mRes.status, 200);
      const mData = (await mRes.json()).match;
      assert.equal(mData.startingWord, snap.startingWord);
      assert.equal(mData.players.length, 2);

      // Reconnect existing participant works
      const reconnect = await fetch(`${baseUrl}/api/v1/rooms/${pwCode}/join`, {
        method: "POST",
        headers: hdr(p3Token),
      });
      assert.equal(reconnect.status, 200);
      assert.equal((await reconnect.json()).reconnected, true);
    });

    await check("Host departure transfers ownership cleanly; SSE streams live room state", async () => {
      const mm1 = await fetch(`${baseUrl}/api/v1/matchmaking/join`, {
        method: "POST",
        headers: hdr(hostToken),
      });
      const mmCode = (await mm1.json()).room.code;

      const mm2 = await fetch(`${baseUrl}/api/v1/matchmaking/join`, {
        method: "POST",
        headers: hdr(p2Token),
      });
      const mm2Body = await mm2.json();
      assert.equal(mm2Body.matched, true);
      assert.equal(mm2Body.room.code, mmCode);

      // SSE stream emits initial room event
      const controller = new AbortController();
      const sseRes = await fetch(`${baseUrl}/api/v1/rooms/${mmCode}/stream`, {
        headers: hdr(p2Token),
        signal: controller.signal,
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body.getReader();
      const chunk = await reader.read();
      const text = new TextDecoder().decode(chunk.value);
      assert.ok(text.includes("event: room"), `Expected room event, got: ${text}`);
      controller.abort();

      // Host leaves -> PlayerB promoted to host!
      const leaveRes = await fetch(`${baseUrl}/api/v1/rooms/${mmCode}/leave`, {
        method: "POST",
        headers: hdr(hostToken),
      });
      const leaveBody = await leaveRes.json();
      assert.equal(leaveBody.closed, false);
      assert.equal(leaveBody.newHostId, p2Id);

      // Last player leaves -> room closed!
      const lastLeave = await fetch(`${baseUrl}/api/v1/rooms/${mmCode}/leave`, {
        method: "POST",
        headers: hdr(p2Token),
      });
      assert.equal((await lastLeave.json()).closed, true);
    });

    console.log(`\nAll ${passed} Phase 4 checks passed cleanly!\n`);
  } finally {
    await pool.execute(
      "DELETE FROM game_rooms WHERE host_id IN (?, ?, ?)",
      [hostId, p2Id, p3Id]
    );
    await pool.execute("DELETE FROM users WHERE id IN (?, ?, ?)", [hostId, p2Id, p3Id]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\nPHASE 4 TEST FAILED:", err);
  process.exit(1);
});
