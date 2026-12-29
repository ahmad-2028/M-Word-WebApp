import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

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
    await conn.execute(
      `UPDATE room_players
       SET left_at = NOW(3), connection_state = 'disconnected', is_ready = FALSE
       WHERE room_id = ? AND user_id = ? AND left_at IS NULL`,
      [room.id, me]
    );

    const [remaining] = await conn.execute<RowDataPacket[]>(
      `SELECT user_id
       FROM room_players
       WHERE room_id = ? AND left_at IS NULL AND kicked_at IS NULL
       ORDER BY seat_order ASC, joined_at ASC`,
      [room.id]
    );

    let newHostId: string | null = room.host_id;
    let closed = false;

    if (remaining.length === 0 && room.status !== "playing") {
      await conn.execute(
        `UPDATE game_rooms
         SET status = 'closed', countdown_ends_at = NULL, version = version + 1
         WHERE id = ?`,
        [room.id]
      );
      await conn.execute(
        `UPDATE game_invitations SET status = 'expired', responded_at = NOW(3)
         WHERE room_id = ? AND status = 'pending'`,
        [room.id]
      );
      newHostId = null;
      closed = true;
    } else if (room.host_id === me && remaining.length > 0) {
      // Graceful host transfer to next remaining player
      newHostId = remaining[0].user_id as string;
      await conn.execute(
        `UPDATE game_rooms
         SET host_id = ?,
             status = CASE WHEN status = 'starting' THEN 'waiting' ELSE status END,
             countdown_ends_at = CASE WHEN status = 'starting' THEN NULL ELSE countdown_ends_at END,
             version = version + 1
         WHERE id = ?`,
        [newHostId, room.id]
      );
      await conn.execute(
        `UPDATE room_players SET is_ready = TRUE WHERE room_id = ? AND user_id = ?`,
        [room.id, newHostId]
      );
    } else {
      await conn.execute(
        `UPDATE game_rooms
         SET status = CASE WHEN status = 'starting' AND ? < 2 THEN 'waiting' ELSE status END,
             countdown_ends_at = CASE WHEN status = 'starting' AND ? < 2 THEN NULL ELSE countdown_ends_at END,
             version = version + 1
         WHERE id = ?`,
        [remaining.length, remaining.length, room.id]
      );
    }

    await conn.commit();
    return NextResponse.json({ ok: true, closed, newHostId });
  } catch (err) {
    await conn.rollback();
    console.error("[rooms/leave] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not leave room.");
  } finally {
    conn.release();
  }
}
