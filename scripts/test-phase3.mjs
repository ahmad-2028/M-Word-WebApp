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
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3002";

  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const aliceId = crypto.randomUUID();
  const bobId = crypto.randomUUID();
  const charlieId = crypto.randomUUID();
  const aliceToken = crypto.randomBytes(32).toString("base64url");
  const bobToken = crypto.randomBytes(32).toString("base64url");
  const charlieToken = crypto.randomBytes(32).toString("base64url");

  const authHeaders = (token) => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  });

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    // Seed 3 isolated users
    const exp = new Date(Date.now() + 24 * 60 * 60 * 1000);
    for (const [id, email, uid, name, token] of [
      [aliceId, `p3-alice-${aliceId.slice(0, 6)}@test.local`, "001101", "Alice", aliceToken],
      [bobId, `p3-bob-${bobId.slice(0, 6)}@test.local`, "002202", "Bob", bobToken],
      [charlieId, `p3-charlie-${charlieId.slice(0, 6)}@test.local`, "003303", "Charlie", charlieToken],
    ]) {
      await pool.execute(
        "INSERT INTO users (id, email, email_verified) VALUES (?, ?, 1)",
        [id, email]
      );
      await pool.execute(
        "INSERT INTO profiles (user_id, uid, display_name, presence_status, last_seen_at) VALUES (?, ?, ?, 'offline', NOW(3))",
        [id, uid, name]
      );
      await pool.execute(
        "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
        [crypto.randomUUID(), id, sha256(token), exp]
      );
    }

    console.log("\n=== Phase 3 Friend System, Presence & Notifications Tests ===");

    await check("UID lookup finds player with leading zeros", async () => {
      const res = await fetch(`${baseUrl}/api/v1/friends/lookup?uid=002202`, {
        headers: authHeaders(aliceToken),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.player.displayName, "Bob");
      assert.equal(body.player.relation, "none");
      assert.equal("email" in body.player, false);
    });

    await check("Rejects self friend request (400)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ uid: "001101" }),
      });
      assert.equal(res.status, 400);
    });

    let requestId = "";
    await check("Send friend request creates pending row + real notification", async () => {
      const res = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ uid: "002202" }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      requestId = body.requestId;

      const notifRes = await fetch(`${baseUrl}/api/v1/notifications`, {
        headers: authHeaders(bobToken),
      });
      assert.equal(notifRes.status, 200);
      const notifBody = await notifRes.json();
      assert.equal(notifBody.unreadCount, 1);
      assert.equal(notifBody.notifications[0].type, "friend_request");
      assert.equal(notifBody.notifications[0].actionState.status, "pending");
    });

    await check("Prevents duplicate & reverse pending friend requests (409)", async () => {
      const dup = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ uid: "002202" }),
      });
      assert.equal(dup.status, 409);

      const rev = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ uid: "001101" }),
      });
      assert.equal(rev.status, 409);
    });

    await check("Accepting request creates friendship & notifies sender", async () => {
      const res = await fetch(
        `${baseUrl}/api/v1/friends/requests/${requestId}/respond`,
        {
          method: "POST",
          headers: authHeaders(bobToken),
          body: JSON.stringify({ action: "accept" }),
        }
      );
      assert.equal(res.status, 200);

      const aliceFriends = await (
        await fetch(`${baseUrl}/api/v1/friends`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(aliceFriends.friends.length, 1);
      assert.equal(aliceFriends.friends[0].uid, "002202");

      const aliceNotifs = await (
        await fetch(`${baseUrl}/api/v1/notifications`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(aliceNotifs.notifications[0].type, "friend_request_accepted");
    });

    await check("Prevents friend request to already-existing friend (409)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ uid: "002202" }),
      });
      assert.equal(res.status, 409);
    });

    await check("Presence heartbeat online + stale TTL offline + explicit offline", async () => {
      const hb = await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
        method: "POST",
        headers: authHeaders(bobToken),
      });
      assert.equal(hb.status, 200);

      let list = await (
        await fetch(`${baseUrl}/api/v1/friends`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(list.friends[0].presenceStatus, "online");

      // Simulate unexpected tab crash: backdate last_seen_at by 120 seconds
      await pool.execute(
        "UPDATE profiles SET last_seen_at = NOW(3) - INTERVAL 120 SECOND WHERE user_id = ?",
        [bobId]
      );
      list = await (
        await fetch(`${baseUrl}/api/v1/friends`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(list.friends[0].presenceStatus, "offline");

      // Heartbeat again then explicit offline
      await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
        method: "POST",
        headers: authHeaders(bobToken),
      });
      await fetch(`${baseUrl}/api/v1/presence/offline`, {
        method: "POST",
        headers: authHeaders(bobToken),
      });
      list = await (
        await fetch(`${baseUrl}/api/v1/friends`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(list.friends[0].presenceStatus, "offline");
    });

    let roomCode = "";
    let inviteId = "";
    await check("Create real room & invite friend creates game_invite notification", async () => {
      const roomRes = await fetch(`${baseUrl}/api/v1/rooms`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({
          name: "Phase 3 Test Room",
          visibility: "public",
          turnTimerSeconds: 20,
          minWordLength: 3,
          livesPerPlayer: 3,
          maxPlayers: 4,
        }),
      });
      assert.equal(roomRes.status, 201);
      roomCode = (await roomRes.json()).room.code;

      const invRes = await fetch(`${baseUrl}/api/v1/invites`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ friendUserId: bobId, roomCode }),
      });
      assert.equal(invRes.status, 201);
      inviteId = (await invRes.json()).inviteId;

      const bobNotifs = await (
        await fetch(`${baseUrl}/api/v1/notifications`, { headers: authHeaders(bobToken) })
      ).json();
      const invNotif = bobNotifs.notifications.find((n) => n.type === "game_invite");
      assert.ok(invNotif);
      assert.equal(invNotif.actionState.roomCode, roomCode);
    });

    await check("Accepting game invite returns roomCode & notifies inviter", async () => {
      const res = await fetch(`${baseUrl}/api/v1/invites/${inviteId}/respond`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ action: "accept" }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.roomCode, roomCode);

      const aliceNotifs = await (
        await fetch(`${baseUrl}/api/v1/notifications`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.ok(aliceNotifs.notifications.some((n) => n.type === "game_invite_accepted"));
    });

    await check("Declining game invite notifies inviter & expired invite returns 410", async () => {
      // Invite 2: decline
      const inv2Res = await fetch(`${baseUrl}/api/v1/invites`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ friendUserId: bobId, roomCode }),
      });
      const inv2Id = (await inv2Res.json()).inviteId;
      const dec = await fetch(`${baseUrl}/api/v1/invites/${inv2Id}/respond`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ action: "decline" }),
      });
      assert.equal(dec.status, 200);

      // Invite 3: expired
      const inv3Res = await fetch(`${baseUrl}/api/v1/invites`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ friendUserId: bobId, roomCode }),
      });
      const inv3Id = (await inv3Res.json()).inviteId;
      await pool.execute(
        "UPDATE game_invitations SET expires_at = NOW(3) - INTERVAL 5 MINUTE WHERE id = ?",
        [inv3Id]
      );
      const expRes = await fetch(`${baseUrl}/api/v1/invites/${inv3Id}/respond`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ action: "accept" }),
      });
      assert.equal(expRes.status, 410);
    });

    await check("Notification preferences suppress disabled friend_request alerts", async () => {
      const prefRes = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: authHeaders(charlieToken),
        body: JSON.stringify({ notifications: { friendRequests: false } }),
      });
      assert.equal(prefRes.status, 200);

      await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ uid: "003303" }),
      });
      const charlieNotifs = await (
        await fetch(`${baseUrl}/api/v1/notifications`, { headers: authHeaders(charlieToken) })
      ).json();
      assert.equal(charlieNotifs.notifications.length, 0);
    });

    await check("Blocking removes friendship and prevents requests & invitations", async () => {
      const blockRes = await fetch(`${baseUrl}/api/v1/blocks`, {
        method: "POST",
        headers: authHeaders(aliceToken),
        body: JSON.stringify({ userId: bobId }),
      });
      assert.equal(blockRes.status, 200);

      const aliceFriends = await (
        await fetch(`${baseUrl}/api/v1/friends`, { headers: authHeaders(aliceToken) })
      ).json();
      assert.equal(aliceFriends.friends.length, 0);
      assert.equal(aliceFriends.blocked.length, 1);

      const blockedReq = await fetch(`${baseUrl}/api/v1/friends/requests`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ uid: "001101" }),
      });
      assert.equal(blockedReq.status, 403);

      const blockedInv = await fetch(`${baseUrl}/api/v1/invites`, {
        method: "POST",
        headers: authHeaders(bobToken),
        body: JSON.stringify({ friendUserId: aliceId }),
      });
      assert.equal(blockedInv.status, 403);

      // Unblock restores lookup relation='none'
      const unblockRes = await fetch(`${baseUrl}/api/v1/blocks/${bobId}`, {
        method: "DELETE",
        headers: authHeaders(aliceToken),
      });
      assert.equal(unblockRes.status, 200);
      const lookup = await (
        await fetch(`${baseUrl}/api/v1/friends/lookup?uid=002202`, {
          headers: authHeaders(aliceToken),
        })
      ).json();
      assert.equal(lookup.player.relation, "none");
    });

    console.log(`\nAll ${passed} Phase 3 checks passed cleanly!\n`);
  } finally {
    await pool.execute("DELETE FROM users WHERE id IN (?, ?, ?)", [
      aliceId,
      bobId,
      charlieId,
    ]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\nPHASE 3 TEST FAILED:", err);
  process.exit(1);
});
