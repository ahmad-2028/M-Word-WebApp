import crypto from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { NotificationType } from "@/lib/social-types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/social.ts cannot be imported in client code.");
}

export const PRESENCE_TTL_SECONDS = 75;
export const INVITE_TTL_MINUTES = 10;
export const ROOM_TTL_HOURS = 4;

type Queryable = Pool | PoolConnection;

export function canonicalPair(idA: string, idB: string): [string, string] {
  return idA < idB ? [idA, idB] : [idB, idA];
}

export function pairKey(idA: string, idB: string): string {
  const [a, b] = canonicalPair(idA, idB);
  return `${a}:${b}`;
}

export function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

export async function getBlockDirection(
  db: Queryable,
  viewerId: string,
  otherId: string
): Promise<"none" | "blocked_by_me" | "blocked_me"> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT blocker_id, blocked_id
     FROM user_blocks
     WHERE (blocker_id = ? AND blocked_id = ?)
        OR (blocker_id = ? AND blocked_id = ?)
     LIMIT 2`,
    [viewerId, otherId, otherId, viewerId]
  );

  if (rows.length === 0) return "none";
  if (rows.some((r) => r.blocker_id === viewerId && r.blocked_id === otherId)) {
    return "blocked_by_me";
  }
  return "blocked_me";
}

export async function areFriends(
  db: Queryable,
  idA: string,
  idB: string
): Promise<boolean> {
  const [a, b] = canonicalPair(idA, idB);
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT 1 AS ok FROM friendships WHERE user_a_id = ? AND user_b_id = ? LIMIT 1`,
    [a, b]
  );
  return rows.length > 0;
}

export async function createNotificationIfAllowed(
  db: Queryable,
  params: {
    userId: string;
    type: NotificationType;
    actorId?: string | null;
    title: string;
    body: string;
    referenceId?: string | null;
    metadata?: Record<string, unknown> | null;
  }
): Promise<string | null> {
  const [prefRows] = await db.execute<RowDataPacket[]>(
    `SELECT notify_friend_requests, notify_game_invites, notify_system
     FROM profiles
     WHERE user_id = ?
     LIMIT 1`,
    [params.userId]
  );
  if (prefRows.length === 0) return null;
  const prefs = prefRows[0];

  const isFriendType =
    params.type === "friend_request" || params.type === "friend_request_accepted";
  const isInviteType =
    params.type === "game_invite" ||
    params.type === "game_invite_accepted" ||
    params.type === "game_invite_declined";
  const isSystemType = params.type === "system";

  if (isFriendType && !prefs.notify_friend_requests) return null;
  if (isInviteType && !prefs.notify_game_invites) return null;
  if (isSystemType && !prefs.notify_system) return null;

  const id = crypto.randomUUID();
  await db.execute(
    `INSERT INTO notifications (
      id, user_id, type, actor_id, title, body, reference_id, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.type,
      params.actorId ?? null,
      params.title.slice(0, 100),
      params.body.slice(0, 280),
      params.referenceId ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
  return id;
}

export const ONLINE_STATUS_SQL = `
  CASE
    WHEN p.show_online_status
      AND p.presence_status = 'online'
      AND p.last_seen_at IS NOT NULL
      AND p.last_seen_at >= (NOW(3) - INTERVAL ${PRESENCE_TTL_SECONDS} SECOND)
    THEN 'online'
    ELSE 'offline'
  END
`;
