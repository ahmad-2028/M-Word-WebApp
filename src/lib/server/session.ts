import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionCookieName } from "@/lib/server/security";
import type {
  AccountRole,
  AccountStatus,
  OwnProfile,
  PresenceStatus,
} from "@/lib/auth-types";

export const SESSION_TTL_DAYS = Math.max(
  1,
  Number(process.env.SESSION_TTL_DAYS || "30") || 30
);

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

interface SessionProfileRow extends RowDataPacket {
  session_id: string;
  user_id: string;
  role: AccountRole;
  account_status: AccountStatus;
  uid: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  presence_status: PresenceStatus;
  total_matches: number;
  total_wins: number;
  total_losses: number;
  total_draws: number;
  highest_score: number;
  show_online_status: number;
  show_match_stats: number;
  allow_friend_requests: number;
  allow_room_invites: number;
  notify_friend_requests: number;
  notify_game_invites: number;
  notify_system: number;
  profile_created_at: Date;
}

export interface AuthenticatedContext {
  sessionId: string;
  tokenHash: string;
  profile: OwnProfile;
}

function rowToOwnProfile(row: SessionProfileRow): OwnProfile {
  return {
    userId: row.user_id,
    uid: row.uid,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    role: row.role,
    accountStatus: row.account_status,
    presenceStatus: row.presence_status,
    createdAt: new Date(row.profile_created_at).toISOString(),
    stats: {
      totalMatches: Number(row.total_matches),
      totalWins: Number(row.total_wins),
      totalLosses: Number(row.total_losses),
      totalDraws: Number(row.total_draws),
      highestScore: Number(row.highest_score),
    },
    privacy: {
      showOnlineStatus: Boolean(row.show_online_status),
      showMatchStats: Boolean(row.show_match_stats),
      allowFriendRequests: Boolean(row.allow_friend_requests),
      allowRoomInvites: Boolean(row.allow_room_invites),
    },
    notifications: {
      friendRequests: Boolean(row.notify_friend_requests),
      gameInvites: Boolean(row.notify_game_invites),
      system: Boolean(row.notify_system),
    },
  };
}

export function extractRawSessionToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 20) return token;
  }
  const cookieToken = req.cookies.get(getSessionCookieName())?.value;
  return cookieToken && cookieToken.length >= 20 ? cookieToken : null;
}

export async function createSession(params: {
  userId: string;
  clientType?: "web" | "android";
  userAgent?: string | null;
}): Promise<{ rawToken: string; expiresAt: Date; sessionId: string }> {
  const pool = getDbPool();
  const sessionId = crypto.randomUUID();
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const userAgent = params.userAgent ? params.userAgent.slice(0, 255) : null;

  await pool.execute(
    `INSERT INTO sessions (id, user_id, token_hash, client_type, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, params.userId, tokenHash, params.clientType ?? "web", userAgent, expiresAt]
  );

  await pool.execute(
    `UPDATE profiles SET presence_status = 'online', last_seen_at = NOW(3) WHERE user_id = ?`,
    [params.userId]
  );

  return { rawToken, expiresAt, sessionId };
}

export function attachSessionCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  res.cookies.set(getSessionCookieName(), rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(getSessionCookieName(), "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionFromRawToken(
  rawToken: string | null
): Promise<AuthenticatedContext | null> {
  if (!rawToken) return null;
  const pool = getDbPool();
  const tokenHash = hashToken(rawToken);

  const [rows] = await pool.execute<SessionProfileRow[]>(
    `SELECT
      s.id AS session_id,
      u.id AS user_id,
      u.role,
      u.account_status,
      p.uid,
      p.username,
      p.display_name,
      p.avatar_url,
      CASE
        WHEN p.presence_status = 'online'
          AND p.last_seen_at IS NOT NULL
          AND p.last_seen_at >= (NOW(3) - INTERVAL 75 SECOND)
        THEN 'online'
        ELSE 'offline'
      END AS presence_status,
      p.total_matches,
      p.total_wins,
      p.total_losses,
      p.total_draws,
      p.highest_score,
      p.show_online_status,
      p.show_match_stats,
      p.allow_friend_requests,
      p.allow_room_invites,
      p.notify_friend_requests,
      p.notify_game_invites,
      p.notify_system,
      p.created_at AS profile_created_at
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    INNER JOIN profiles p ON p.user_id = u.id
    WHERE s.token_hash = ?
      AND s.revoked_at IS NULL
      AND s.expires_at > NOW(3)
      AND u.account_status = 'active'
    LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) return null;

  // Lightweight activity touch (fire-and-forget safe error handling)
  pool
    .execute(`UPDATE sessions SET last_active_at = NOW(3) WHERE id = ?`, [
      rows[0].session_id,
    ])
    .catch(() => {});

  return {
    sessionId: rows[0].session_id,
    tokenHash,
    profile: rowToOwnProfile(rows[0]),
  };
}

export async function getSessionFromRequest(
  req: NextRequest
): Promise<AuthenticatedContext | null> {
  return getSessionFromRawToken(extractRawSessionToken(req));
}

export async function getServerSession(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(getSessionCookieName())?.value ?? null;
  return getSessionFromRawToken(rawToken);
}

export async function revokeSession(sessionId: string, userId: string): Promise<void> {
  const pool = getDbPool();
  await pool.execute(
    `UPDATE sessions SET revoked_at = NOW(3) WHERE id = ? AND user_id = ?`,
    [sessionId, userId]
  );

  // Set profile offline only if no other active sessions remain
  const [activeRows] = await pool.execute<RowDataPacket[]>(
    `SELECT 1 AS alive
     FROM sessions
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW(3)
     LIMIT 1`,
    [userId]
  );

  if (activeRows.length === 0) {
    await pool.execute(
      `UPDATE profiles SET presence_status = 'offline', last_seen_at = NOW(3) WHERE user_id = ?`,
      [userId]
    );
  }
}
