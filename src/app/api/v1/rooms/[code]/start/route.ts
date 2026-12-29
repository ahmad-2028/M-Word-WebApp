import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { COUNTDOWN_SECONDS, getRoomSnapshot } from "@/lib/server/rooms";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  const me = session.profile.userId;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [roomRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, host_id, status FROM game_rooms WHERE code = ? LIMIT 1 FOR UPDATE`,
      [cleaned]
    );
    if (roomRows.length === 0) {
      await conn.rollback();
      return apiError(404, "ROOM_NOT_FOUND", "Room not found.");
    }

    const room = roomRows[0];
    if (room.host_id !== me) {
      await conn.rollback();
      return apiError(403, "HOST_ONLY", "Only the room host can start the match.");
    }
    if (room.status !== "waiting") {
      await conn.rollback();
      return apiError(409, "MATCH_ALREADY_STARTED", "Match start is already in progress.");
    }

    const [members] = await conn.execute<RowDataPacket[]>(
      `SELECT user_id, is_ready
       FROM room_players
       WHERE room_id = ? AND left_at IS NULL AND kicked_at IS NULL`,
      [room.id]
    );

    if (members.length < 2) {
      await conn.rollback();
      return apiError(
        409,
        "NOT_ENOUGH_PLAYERS",
        "At least 2 players are required to start a match."
      );
    }

    const unreadyCount = members.filter(
      (m) => m.user_id !== room.host_id && !m.is_ready
    ).length;
    if (unreadyCount > 0) {
      await conn.rollback();
      return apiError(
        409,
        "PLAYERS_NOT_READY",
        `Waiting for ${unreadyCount} ${unreadyCount === 1 ? "player" : "players"} to mark ready.`
      );
    }

    await conn.execute(
      `UPDATE game_rooms
       SET status = 'starting',
           countdown_ends_at = NOW(3) + INTERVAL ? SECOND,
           version = version + 1
       WHERE id = ?`,
      [COUNTDOWN_SECONDS, room.id]
    );

    await conn.commit();

    const snapshot = await getRoomSnapshot(pool, cleaned, me);
    return NextResponse.json({ room: snapshot, countdownSeconds: COUNTDOWN_SECONDS });
  } catch (err) {
    await conn.rollback();
    console.error("[rooms/start] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not start match.");
  } finally {
    conn.release();
  }
}
