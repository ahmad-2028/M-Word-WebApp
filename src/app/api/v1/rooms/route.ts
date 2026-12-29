import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool, isDuplicateEntryError } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { generateRoomCode, ROOM_TTL_HOURS } from "@/lib/server/social";
import {
  getRoomSnapshot,
  hashRoomPassword,
  roomSettingsSchema,
} from "@/lib/server/rooms";
import type { PublicRoomListItem } from "@/lib/room-types";

function rowToListItem(r: RowDataPacket): PublicRoomListItem {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    hostId: r.host_id,
    hostName: r.host_name,
    hostUid: r.host_uid,
    hostAvatarUrl: r.host_avatar_url ?? null,
    visibility: r.visibility,
    accessMode: r.access_mode,
    status: r.status,
    wordTarget: Number(r.word_target),
    turnTimerSeconds: Number(r.turn_timer_seconds),
    minWordLength: Number(r.min_word_length),
    livesPerPlayer: Number(r.lives_per_player),
    showHistory: r.show_history === undefined ? true : Boolean(r.show_history),
    maxPlayers: Number(r.max_players),
    playerCount: Number(r.player_count ?? 0),
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const scope = req.nextUrl.searchParams.get("scope") ?? "public";
  const pool = getDbPool();

  if (scope === "mine") {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT r.*, p.display_name AS host_name, p.uid AS host_uid, p.avatar_url AS host_avatar_url,
              (SELECT COUNT(*) FROM room_players rp
               WHERE rp.room_id = r.id AND rp.left_at IS NULL AND rp.kicked_at IS NULL) AS player_count
       FROM game_rooms r
       INNER JOIN profiles p ON p.user_id = r.host_id
       WHERE r.host_id = ?
         AND r.status = 'waiting'
         AND r.expires_at > NOW(3)
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [session.profile.userId]
    );
    return NextResponse.json(
      { rooms: rows.map(rowToListItem) },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT r.*, p.display_name AS host_name, p.uid AS host_uid, p.avatar_url AS host_avatar_url,
            (SELECT COUNT(*) FROM room_players rp
             WHERE rp.room_id = r.id AND rp.left_at IS NULL AND rp.kicked_at IS NULL) AS player_count
     FROM game_rooms r
     INNER JOIN profiles p ON p.user_id = r.host_id
     WHERE r.visibility = 'public'
       AND r.status = 'waiting'
       AND r.expires_at > NOW(3)
     ORDER BY r.created_at DESC
     LIMIT 30`
  );

  return NextResponse.json(
    { rooms: rows.map(rowToListItem) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to create a room.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = roomSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid room configuration.", parsed.error.flatten());
  }

  const d = parsed.data;
  const name =
    d.name && d.name.trim().length >= 2
      ? d.name.trim()
      : `${session.profile.displayName}'s Room`.slice(0, 40);
  const visibility = d.visibility ?? "private";
  const accessMode = d.accessMode ?? (visibility === "private" ? "open" : "open");
  const wordTarget = d.wordTarget ?? 50;
  const turnTimerSeconds = d.turnTimerSeconds ?? 20;
  const minWordLength = d.minWordLength ?? 3;
  const livesPerPlayer = d.livesPerPlayer ?? 3;
  const showHistory = d.showHistory ?? true;
  const maxPlayers = d.maxPlayers ?? 4;

  if (accessMode === "password" && (!d.password || d.password.trim().length < 4)) {
    return apiError(
      400,
      "PASSWORD_REQUIRED",
      "Password-protected rooms require a password of at least 4 characters."
    );
  }

  const passwordHash =
    accessMode === "password" && d.password ? hashRoomPassword(d.password) : null;

  const pool = getDbPool();
  const roomId = crypto.randomUUID();

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateRoomCode();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      await conn.execute(
        `INSERT INTO game_rooms (
          id, code, host_id, name, visibility, access_mode, password_hash,
          status, word_target, turn_timer_seconds, min_word_length,
          lives_per_player, show_history, max_players, version, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, 1, NOW(3) + INTERVAL ? HOUR)`,
        [
          roomId,
          code,
          session.profile.userId,
          name,
          visibility,
          accessMode,
          passwordHash,
          wordTarget,
          turnTimerSeconds,
          minWordLength,
          livesPerPlayer,
          showHistory ? 1 : 0,
          maxPlayers,
          ROOM_TTL_HOURS,
        ]
      );

      // Host automatically occupies seat 1 and starts Ready
      await conn.execute(
        `INSERT INTO room_players (room_id, user_id, seat_order, is_ready, connection_state, last_seen_at)
         VALUES (?, ?, 1, TRUE, 'connected', NOW(3))`,
        [roomId, session.profile.userId]
      );

      await conn.commit();
      const snapshot = await getRoomSnapshot(pool, code, session.profile.userId);
      return NextResponse.json({ room: snapshot }, { status: 201 });
    } catch (err) {
      await conn.rollback();
      if (isDuplicateEntryError(err)) continue;
      console.error("[rooms POST] error:", err);
      return apiError(500, "INTERNAL_ERROR", "Could not create room.");
    } finally {
      conn.release();
    }
  }

  return apiError(500, "CODE_ALLOCATION_FAILED", "Could not allocate a unique room code.");
}
