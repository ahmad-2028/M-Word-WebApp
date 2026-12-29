import crypto from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { hashToken } from "@/lib/server/session";
import {
  ensureHttpsInProduction,
  getAppOrigin,
  sanitizeNextPath,
} from "@/lib/server/security";
import { insertProfileWithUniqueUid } from "@/lib/server/uid";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri = ensureHttpsInProduction(
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
      `${getAppOrigin()}/api/v1/auth/google/callback`
  );

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

function base64UrlSha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("base64url");
}

export async function createGoogleAuthorizationUrl(nextPathRaw?: string | null) {
  const config = getGoogleConfig();
  if (!config.configured) {
    throw new Error("GOOGLE_AUTH_NOT_CONFIGURED");
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = base64UrlSha256(codeVerifier);
  const nonce = crypto.randomBytes(24).toString("base64url");
  const nextPath = sanitizeNextPath(nextPathRaw);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  const pool = getDbPool();
  await pool.execute(
    `INSERT INTO oauth_states (state_hash, code_verifier, nonce, next_path, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [hashToken(state), codeVerifier, nonce, nextPath, expiresAt]
  );

  // Opportunistic cleanup of expired states
  pool
    .execute(`DELETE FROM oauth_states WHERE expires_at < NOW(3)`)
    .catch(() => {});

  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");

  return url.toString();
}

interface OAuthStateRow extends RowDataPacket {
  state_hash: string;
  code_verifier: string;
  nonce: string;
  next_path: string;
}

export async function consumeOAuthState(state: string): Promise<{
  codeVerifier: string;
  nonce: string;
  nextPath: string;
} | null> {
  const pool = getDbPool();
  const stateHash = hashToken(state);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<OAuthStateRow[]>(
      `SELECT state_hash, code_verifier, nonce, next_path
       FROM oauth_states
       WHERE state_hash = ?
         AND consumed_at IS NULL
         AND expires_at > NOW(3)
       FOR UPDATE`,
      [stateHash]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return null;
    }

    await conn.execute(
      `UPDATE oauth_states SET consumed_at = NOW(3) WHERE state_hash = ?`,
      [stateHash]
    );
    await conn.commit();

    return {
      codeVerifier: rows[0].code_verifier,
      nonce: rows[0].nonce,
      nextPath: sanitizeNextPath(rows[0].next_path),
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export interface GoogleProfilePayload {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

export async function exchangeGoogleCode(params: {
  code: string;
  codeVerifier: string;
}): Promise<GoogleProfilePayload> {
  const config = getGoogleConfig();
  if (!config.configured) {
    throw new Error("GOOGLE_AUTH_NOT_CONFIGURED");
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
      code_verifier: params.codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error("GOOGLE_TOKEN_EXCHANGE_FAILED");
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("GOOGLE_ACCESS_TOKEN_MISSING");
  }

  const userRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    throw new Error("GOOGLE_USERINFO_FAILED");
  }

  const info = (await userRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };

  if (!info.sub || !info.email) {
    throw new Error("GOOGLE_PROFILE_INCOMPLETE");
  }

  const safePicture =
    info.picture && info.picture.startsWith("https://")
      ? info.picture.slice(0, 512)
      : null;

  return {
    sub: info.sub,
    email: info.email.toLowerCase(),
    emailVerified: Boolean(info.email_verified),
    name: (info.name || info.email.split("@")[0] || "Player").trim().slice(0, 40),
    picture: safePicture,
  };
}

interface ExistingAccountRow extends RowDataPacket {
  user_id: string;
  account_status: string;
}

export async function upsertGoogleUser(
  google: GoogleProfilePayload
): Promise<{ userId: string; isNewUser: boolean }> {
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // 1. Existing linked Google account
    const [existingOauth] = await conn.execute<ExistingAccountRow[]>(
      `SELECT oa.user_id, u.account_status
       FROM oauth_accounts oa
       INNER JOIN users u ON u.id = oa.user_id
       WHERE oa.provider = 'google' AND oa.provider_account_id = ?
       LIMIT 1`,
      [google.sub]
    );

    if (existingOauth.length > 0) {
      const row = existingOauth[0];
      if (row.account_status !== "active") {
        throw new Error("ACCOUNT_DISABLED");
      }
      await conn.execute(
        `UPDATE profiles SET presence_status = 'online', last_seen_at = NOW(3) WHERE user_id = ?`,
        [row.user_id]
      );
      await conn.commit();
      return { userId: row.user_id, isNewUser: false };
    }

    // 2. Existing user by verified email (safe link)
    const [existingUser] = await conn.execute<ExistingAccountRow[]>(
      `SELECT id AS user_id, account_status FROM users WHERE email = ? LIMIT 1`,
      [google.email]
    );

    if (existingUser.length > 0) {
      if (!google.emailVerified) {
        throw new Error("EMAIL_NOT_VERIFIED");
      }
      const row = existingUser[0];
      if (row.account_status !== "active") {
        throw new Error("ACCOUNT_DISABLED");
      }
      await conn.execute(
        `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id)
         VALUES (?, ?, 'google', ?)`,
        [crypto.randomUUID(), row.user_id, google.sub]
      );
      // Sync avatar (and initial placeholder display name) when linking a pre-provisioned account
      await conn.execute(
        `UPDATE profiles
         SET avatar_url = COALESCE(avatar_url, ?),
             display_name = CASE WHEN display_name = 'Super Admin' THEN ? ELSE display_name END,
             presence_status = 'online',
             last_seen_at = NOW(3)
         WHERE user_id = ?`,
        [google.picture, google.name, row.user_id]
      );
      await conn.commit();
      return { userId: row.user_id, isNewUser: false };
    }

    // 3. Brand new user — always role='user', account_status='active', unique 6-digit UID
    const userId = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO users (id, email, email_verified, role, account_status)
       VALUES (?, ?, ?, 'user', 'active')`,
      [userId, google.email, google.emailVerified ? 1 : 0]
    );

    await conn.execute(
      `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id)
       VALUES (?, ?, 'google', ?)`,
      [crypto.randomUUID(), userId, google.sub]
    );

    await insertProfileWithUniqueUid(conn, {
      userId,
      displayName: google.name,
      avatarUrl: google.picture,
      usernameHint: google.email.split("@")[0] || google.name,
    });

    await conn.commit();
    return { userId, isNewUser: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
