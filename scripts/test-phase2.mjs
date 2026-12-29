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

function sha256(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

async function runTests() {
  loadEnvLocal();
  const baseUrl = process.env.TEST_BASE_URL || "http://127.0.0.1:3001";
  const cookieName = process.env.SESSION_COOKIE_NAME || "mw_session";

  const pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || "3306"),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "word",
  });

  const user1Id = crypto.randomUUID();
  const user2Id = crypto.randomUUID();
  const rawToken1 = crypto.randomBytes(32).toString("base64url");
  const tokenHash1 = sha256(rawToken1);
  const testEmail1 = `test-p2-${user1Id.slice(0, 8)}@example.test`;
  const testEmail2 = `test-p2-${user2Id.slice(0, 8)}@example.test`;

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  try {
    console.log("\n=== Phase 2 DB & Schema Tests ===");

    await check("Schema tables and public_profiles view exist", async () => {
      const [rows] = await pool.query("SHOW FULL TABLES");
      const names = new Set(rows.map((r) => Object.values(r)[0]));
      for (const expected of [
        "users",
        "oauth_accounts",
        "profiles",
        "sessions",
        "oauth_states",
        "schema_migrations",
        "public_profiles",
      ]) {
        assert.ok(names.has(expected), `Missing DB object: ${expected}`);
      }
    });

    await check("CHECK constraint rejects invalid non-numeric / short UID", async () => {
      await pool.execute(
        "INSERT INTO users (id, email, email_verified) VALUES (?, ?, 1)",
        [user1Id, testEmail1]
      );
      await assert.rejects(
        pool.execute(
          "INSERT INTO profiles (user_id, uid, display_name) VALUES (?, '12345', 'Bad')",
          [user1Id]
        )
      );
      await assert.rejects(
        pool.execute(
          "INSERT INTO profiles (user_id, uid, display_name) VALUES (?, '12AB56', 'Bad')",
          [user1Id]
        )
      );
    });

    await check("Allows 6-digit UID with leading zeros & defaults role='user'", async () => {
      await pool.execute(
        "INSERT INTO profiles (user_id, uid, display_name, presence_status) VALUES (?, '004207', 'Alpha Player', 'online')",
        [user1Id]
      );
      const [rows] = await pool.execute(
        "SELECT u.role, u.account_status, p.uid, p.total_matches, p.highest_score FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?",
        [user1Id]
      );
      assert.equal(rows[0].role, "user");
      assert.equal(rows[0].account_status, "active");
      assert.equal(rows[0].uid, "004207");
      assert.equal(Number(rows[0].total_matches), 0);
      assert.equal(Number(rows[0].highest_score), 0);
    });

    await check("DB UNIQUE constraint triggers collision retry to next UID", async () => {
      await pool.execute(
        "INSERT INTO users (id, email, email_verified) VALUES (?, ?, 1)",
        [user2Id, testEmail2]
      );
      const candidates = ["004207", "004208"];
      let assigned = null;
      for (const candidate of candidates) {
        try {
          await pool.execute(
            "INSERT INTO profiles (user_id, uid, display_name) VALUES (?, ?, 'Beta Player')",
            [user2Id, candidate]
          );
          assigned = candidate;
          break;
        } catch (err) {
          assert.equal(err.code, "ER_DUP_ENTRY");
        }
      }
      assert.equal(assigned, "004208");
    });

    await check("Session stores SHA-256 hash only (never raw token)", async () => {
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await pool.execute(
        "INSERT INTO sessions (id, user_id, token_hash, client_type, expires_at) VALUES (?, ?, ?, 'web', ?)",
        [crypto.randomUUID(), user1Id, tokenHash1, expiresAt]
      );
      const [rows] = await pool.execute(
        "SELECT token_hash FROM sessions WHERE user_id = ?",
        [user1Id]
      );
      assert.equal(rows[0].token_hash, tokenHash1);
      assert.notEqual(rows[0].token_hash, rawToken1);
      assert.equal(rows[0].token_hash.length, 64);
    });

    console.log("\n=== Phase 2 HTTP API, Route Guard & Security Tests ===");

    await check("GET /api/v1/auth/session reports unauthenticated state", async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/session`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.authenticated, false);
      assert.equal(body.profile, null);
    });

    await check("GET /api/v1/profile/me rejects unauthenticated request (401)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`);
      assert.equal(res.status, 401);
    });

    await check("Protected pages redirect unauthenticated visitors to /login", async () => {
      for (const route of ["/profile", "/friends", "/rooms/create", "/admin", "/match/ROOM99"]) {
        const res = await fetch(`${baseUrl}${route}`, { redirect: "manual" });
        assert.equal(res.status, 307, `Expected 307 on ${route}, got ${res.status}`);
        const loc = res.headers.get("location") || "";
        assert.ok(loc.startsWith("/login?next="), `Expected /login redirect on ${route}, got ${loc}`);
      }
    });

    await check("Offline practice route remains accessible without login (200)", async () => {
      const res = await fetch(`${baseUrl}/match/practice?mode=bot`, { redirect: "manual" });
      assert.equal(res.status, 200);
    });

    await check("GET /api/v1/auth/google/start redirects safely to Google OAuth PKCE or setup error", async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/google/start`, { redirect: "manual" });
      assert.equal(res.status, 307);
      const loc = res.headers.get("location") || "";
      const isConfiguredRedirect =
        loc.startsWith("https://accounts.google.com/o/oauth2/v2/auth?") &&
        loc.includes("code_challenge_method=S256") &&
        loc.includes("state=") &&
        loc.includes("nonce=");
      const isUnconfiguredRedirect = loc.includes("/login?error=google_not_configured");
      assert.ok(isConfiguredRedirect || isUnconfiguredRedirect, `Unexpected location: ${loc}`);
    });

    await check("Authenticated Cookie session reads profile & hides email", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
        headers: { Cookie: `${cookieName}=${rawToken1}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.profile.uid, "004207");
      assert.equal(body.profile.role, "user");
      assert.equal("email" in body.profile, false);
    });

    await check("Authenticated Bearer token works (Android API readiness)", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
        headers: { Authorization: `Bearer ${rawToken1}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.profile.uid, "004207");
    });

    await check("Security: PATCH blocks role escalation, score tampering, UID change, javascript: avatar", async () => {
      const maliciousPayloads = [
        { role: "admin" },
        { totalWins: 999, highestScore: 99999 },
        { userId: user2Id },
        { uid: "999999" },
        { avatarUrl: "javascript:alert(1)" },
      ];
      for (const payload of maliciousPayloads) {
        const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${rawToken1}`,
          },
          body: JSON.stringify(payload),
        });
        assert.equal(
          res.status,
          400,
          `Expected 400 for payload ${JSON.stringify(payload)}, got ${res.status}`
        );
      }

      const [rows] = await pool.execute("SELECT role FROM users WHERE id = ?", [user1Id]);
      assert.equal(rows[0].role, "user");
    });

    await check("PATCH updates displayName, preset avatar, and privacy settings", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profile/me`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${rawToken1}`,
        },
        body: JSON.stringify({
          displayName: "Wordsmith Test",
          avatarUrl: "preset:emerald",
          privacy: {
            showOnlineStatus: false,
            showMatchStats: false,
          },
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.profile.displayName, "Wordsmith Test");
      assert.equal(body.profile.avatarUrl, "preset:emerald");
      assert.equal(body.profile.privacy.showOnlineStatus, false);
      assert.equal(body.profile.privacy.showMatchStats, false);
    });

    await check("Public profile by UID hides email, role, and honors privacy settings", async () => {
      const res = await fetch(`${baseUrl}/api/v1/profiles/004207`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.profile.uid, "004207");
      assert.equal(body.profile.displayName, "Wordsmith Test");
      assert.equal(body.profile.presenceStatus, "offline");
      assert.equal(body.profile.stats, null);
      assert.equal("email" in body.profile, false);
      assert.equal("role" in body.profile, false);
    });

    await check("POST /api/v1/auth/logout revokes session & sets presence offline", async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Cookie: `${cookieName}=${rawToken1}` },
      });
      assert.equal(res.status, 200);

      const retry = await fetch(`${baseUrl}/api/v1/profile/me`, {
        headers: { Cookie: `${cookieName}=${rawToken1}` },
      });
      assert.equal(retry.status, 401);

      const [profileRows] = await pool.execute(
        "SELECT presence_status FROM profiles WHERE user_id = ?",
        [user1Id]
      );
      assert.equal(profileRows[0].presence_status, "offline");
    });

    console.log(`\nAll ${passed} Phase 2 checks passed cleanly!\n`);
  } finally {
    await pool.execute("DELETE FROM users WHERE id IN (?, ?)", [user1Id, user2Id]);
    await pool.end();
  }
}

runTests().catch((err) => {
  console.error("\nTEST FAILED:", err);
  process.exit(1);
});
