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
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3009";
  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const adminA = crypto.randomUUID();
  const adminB = crypto.randomUUID();
  const userA = crypto.randomUUID();
  const adminATok = crypto.randomBytes(32).toString("base64url");
  const userATok = crypto.randomBytes(32).toString("base64url");
  const hdr = (t) => ({ "Content-Type": "application/json", Authorization: `Bearer ${t}` });

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    const exp = new Date(Date.now() + 86_400_000);
    for (const [id, email, role, uid, username, name, tok] of [
      [adminA, `un-aa-${adminA.slice(0, 6)}@t.local`, "admin", "009901", "admin_alpha", "Admin Alpha", adminATok],
      [adminB, `un-ab-${adminB.slice(0, 6)}@t.local`, "admin", "009902", "admin_beta", "Admin Beta", null],
      [userA, `un-ua-${userA.slice(0, 6)}@t.local`, "user", "009903", "player_one", "Player One", userATok],
    ]) {
      await pool.execute("INSERT INTO users (id, email, email_verified, role) VALUES (?, ?, 1, ?)", [id, email, role]);
      await pool.execute(
        "INSERT INTO profiles (user_id, uid, username, display_name, presence_status, last_seen_at) VALUES (?, ?, ?, ?, 'online', NOW(3))",
        [id, uid, username, name]
      );
      if (tok) {
        await pool.execute(
          "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
          [crypto.randomUUID(), id, sha256(tok), exp]
        );
      }
    }

    console.log("\n=== Username & Super Admin Permission Tests ===");

    await check("Optional SEED_ADMIN_EMAIL check (if set)", async () => {
      const seedEmail = process.env.SEED_ADMIN_EMAIL;
      if (!seedEmail) return;
      const [rows] = await pool.execute(
        "SELECT u.role, u.account_status, p.uid FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.email = ?",
        [seedEmail]
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].role, "admin");
      assert.equal(rows[0].account_status, "active");
    });

    await check("Regular user can change own displayName (account name)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: hdr(userATok),
        body: JSON.stringify({ displayName: "Player One Renamed" }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).profile.displayName, "Player One Renamed");
    });

    await check("Super Admin can change own displayName (account name)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ displayName: "Admin Alpha Renamed" }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).profile.displayName, "Admin Alpha Renamed");
    });

    await check("Neither user NOR Super Admin can change username via /api/v1/profile/me (400)", async () => {
      const uRes = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: hdr(userATok),
        body: JSON.stringify({ username: "hacked_user" }),
      });
      assert.equal(uRes.status, 400);

      const aRes = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ username: "hacked_admin" }),
      });
      assert.equal(aRes.status, 400);
    });

    await check("Regular user blocked (403) from admin username endpoint", async () => {
      const res = await fetch(`${baseUrl}/api/v1/admin/users/${userA}/username`, {
        method: "PATCH",
        headers: hdr(userATok),
        body: JSON.stringify({ username: "new_name_user" }),
      });
      assert.equal(res.status, 403);
    });

    await check("Super Admin can change a regular user's username (+ audit log)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/admin/users/${userA}/username`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ username: "player_one_new" }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).username, "player_one_new");
    });

    await check("Super Admin can change another admin's username (+ audit log)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/admin/users/${adminB}/username`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ username: "admin_beta_new" }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).username, "admin_beta_new");
    });

    await check("Super Admin rejects duplicate (409) and invalid format (400) usernames", async () => {
      const dup = await fetch(`${baseUrl}/api/v1/admin/users/${userA}/username`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ username: "admin_beta_new" }),
      });
      assert.equal(dup.status, 409);

      const bad = await fetch(`${baseUrl}/api/v1/admin/users/${userA}/username`, {
        method: "PATCH",
        headers: hdr(adminATok),
        body: JSON.stringify({ username: "a!" }),
      });
      assert.equal(bad.status, 400);
    });

    await check("Audit log recorded both username changes", async () => {
      const [rows] = await pool.execute(
        "SELECT action, target_type FROM admin_audit_logs WHERE admin_id = ? AND action = 'username_changed'",
        [adminA]
      );
      assert.equal(rows.length, 2);
    });

    console.log(`\nAll ${passed} username & Super Admin checks passed cleanly!\n`);
  } finally {
    await pool.execute("DELETE FROM admin_audit_logs WHERE admin_id = ?", [adminA]);
    await pool.execute("DELETE FROM users WHERE id IN (?, ?, ?)", [adminA, adminB, userA]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\nTEST FAILED:", err);
  process.exit(1);
});
