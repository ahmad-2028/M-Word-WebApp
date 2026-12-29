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

  const [roomRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, host_id FROM game_rooms WHERE code = ? LIMIT 1`,
    [cleaned]
  );
  if (roomRows.length === 0) {
    return apiError(404, "ROOM_NOT_FOUND", "Room not found.");
  }
  const room = roomRows[0];
  if (room.host_id !== me) {
    return apiError(403, "HOST_ONLY", "Only the room host can close this room.");
  }

  await pool.execute(
    `UPDATE game_rooms
     SET status = 'closed', countdown_ends_at = NULL, version = version + 1
     WHERE id = ?`,
    [room.id]
  );

  await pool.execute(
    `UPDATE game_invitations
     SET status = 'expired', responded_at = NOW(3)
     WHERE room_id = ? AND status = 'pending'`,
    [room.id]
  );

  return NextResponse.json({ ok: true, status: "closed" });
}
