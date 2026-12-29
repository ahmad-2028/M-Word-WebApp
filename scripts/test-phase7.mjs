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
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3005";

  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const adminId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const adminTok = crypto.randomBytes(32).toString("base64url");
  const userTok = crypto.randomBytes(32).toString("base64url");
  const hdr = (t) => ({ "Content-Type": "application/json", Authorization: `Bearer ${t}` });

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    const exp = new Date(Date.now() + 86_400_000);
    await pool.execute(
      "INSERT INTO users (id, email, email_verified, role) VALUES (?, ?, 1, 'admin')",
      [adminId, `p7-admin-${adminId.slice(0, 6)}@test.local`]
    );
    await pool.execute(
      "INSERT INTO profiles (user_id, uid, display_name, presence_status, last_seen_at) VALUES (?, '007701', 'SuperAdminP7', 'online', NOW(3))",
      [adminId]
    );
    await pool.execute(
      "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
      [crypto.randomUUID(), adminId, sha256(adminTok), exp]
    );

    await pool.execute(
      "INSERT INTO users (id, email, email_verified, role) VALUES (?, ?, 1, 'user')",
      [userId, `p7-user-${userId.slice(0, 6)}@test.local`]
    );
    await pool.execute(
      "INSERT INTO profiles (user_id, uid, display_name, presence_status, last_seen_at) VALUES (?, '007702', 'RegularPlayerP7', 'offline', NOW(3))",
      [userId]
    );
    await pool.execute(
      "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
      [crypto.randomUUID(), userId, sha256(userTok), exp]
    );

    console.log("\n=== Phase 7 Super Admin Security, Moderation & Audit Tests ===");

    await check("Unauthenticated calls rejected (401) across admin endpoints", async () => {
      for (const p of ["/api/v1/admin/overview", "/api/v1/admin/users", "/api/v1/admin/games", "/api/v1/admin/moderation/words", "/api/v1/admin/reports"]) {
        const res = await fetch(`${baseUrl}${p}`);
        assert.equal(res.status, 401, `Expected 401 on ${p}`);
      }
    });

    await check("Normal user blocked with 403 ADMIN_REQUIRED across admin endpoints", async () => {
      for (const p of ["/api/v1/admin/overview", "/api/v1/admin/users", "/api/v1/admin/games", "/api/v1/admin/moderation/words", "/api/v1/admin/reports"]) {
        const res = await fetch(`${baseUrl}${p}`, { headers: hdr(userTok) });
        assert.equal(res.status, 403, `Expected 403 on ${p}`);
      }
      const addTry = await fetch(`${baseUrl}/api/v1/admin/moderation/words`, {
        method: "POST",
        headers: hdr(userTok),
        body: JSON.stringify({ word: "badword" }),
      });
      assert.equal(addTry.status, 403);
    });

    await check("Super Admin overview returns live counts & user list hides emails/tokens", async () => {
      const ovRes = await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: hdr(adminTok) });
      assert.equal(ovRes.status, 200);
      const ov = await ovRes.json();
      assert.ok(ov.stats.totalUsers >= 2);
      assert.ok(ov.stats.onlineUsers >= 1);

      const uRes = await fetch(`${baseUrl}/api/v1/admin/users?q=007702`, { headers: hdr(adminTok) });
      assert.equal(uRes.status, 200);
      const users = (await uRes.json()).users;
      assert.equal(users.length, 1);
      assert.equal(users[0].uid, "007702");
      assert.equal("email" in users[0], false);
      assert.equal("token_hash" in users[0], false);
    });

    await check("Admin adds & removes moderation word + writes audit log", async () => {
      const addRes = await fetch(`${baseUrl}/api/v1/admin/moderation/words`, {
        method: "POST",
        headers: hdr(adminTok),
        body: JSON.stringify({ word: "XyzBadTerm", category: "custom" }),
      });
      assert.equal(addRes.status, 201);

      const listRes = await fetch(`${baseUrl}/api/v1/admin/moderation/words`, { headers: hdr(adminTok) });
      const list = await listRes.json();
      assert.ok(list.customWords.some((w) => w.word === "xyzbadterm"));

      const delRes = await fetch(`${baseUrl}/api/v1/admin/moderation/words/xyzbadterm`, {
        method: "DELETE",
        headers: hdr(adminTok),
      });
      assert.equal(delRes.status, 200);
    });

    await check("Admin suspends user (revokes session immediately) & reactivates + audit trail", async () => {
      const susp = await fetch(`${baseUrl}/api/v1/admin/users/${userId}/status`, {
        method: "PATCH",
        headers: hdr(adminTok),
        body: JSON.stringify({ status: "suspended", reason: "Test suspension" }),
      });
      assert.equal(susp.status, 200);

      // Suspended user session MUST immediately return 401!
      const blocked = await fetch(`${baseUrl}/api/v1/profile/me`, { headers: hdr(userTok) });
      assert.equal(blocked.status, 401);

      // Reactivate
      const react = await fetch(`${baseUrl}/api/v1/admin/users/${userId}/status`, {
        method: "PATCH",
        headers: hdr(adminTok),
        body: JSON.stringify({ status: "active" }),
      });
      assert.equal(react.status, 200);

      // Cannot self-suspend
      const selfSusp = await fetch(`${baseUrl}/api/v1/admin/users/${adminId}/status`, {
        method: "PATCH",
        headers: hdr(adminTok),
        body: JSON.stringify({ status: "suspended" }),
      });
      assert.equal(selfSusp.status, 400);
    });

    await check("Player report submission & admin resolution audited cleanly", async () => {
      // Fresh session for userId after reactivation
      const newTok = crypto.randomBytes(32).toString("base64url");
      await pool.execute(
        "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
        [crypto.randomUUID(), userId, sha256(newTok), exp]
      );
      const repRes = await fetch(`${baseUrl}/api/v1/reports`, {
        method: "POST",
        headers: hdr(newTok),
        body: JSON.stringify({
          reportedUserId: adminId,
          reason: "other",
          details: "Integration test report",
        }),
      });
      assert.equal(repRes.status, 201);
      const reportId = (await repRes.json()).reportId;

      const listRes = await fetch(`${baseUrl}/api/v1/admin/reports`, { headers: hdr(adminTok) });
      assert.equal(listRes.status, 200);
      assert.ok((await listRes.json()).reports.some((r) => r.id === reportId));

      const resv = await fetch(`${baseUrl}/api/v1/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: hdr(adminTok),
        body: JSON.stringify({ status: "resolved", resolutionNote: "Verified" }),
      });
      assert.equal(resv.status, 200);

      const ov = await (await fetch(`${baseUrl}/api/v1/admin/overview`, { headers: hdr(adminTok) })).json();
      assert.ok(ov.auditLogs.length >= 5, `Expected >=5 audit log entries, got ${ov.auditLogs.length}`);
    });

    console.log(`\nAll ${passed} Phase 7 checks passed cleanly!\n`);
  } finally {
    await pool.execute("DELETE FROM admin_audit_logs WHERE admin_id = ?", [adminId]);
    await pool.execute("DELETE FROM user_reports WHERE reported_user_id IN (?, ?)", [adminId, userId]);
    await pool.execute("DELETE FROM users WHERE id IN (?, ?)", [adminId, userId]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\nPHASE 7 TEST FAILED:", err);
  process.exit(1);
});
