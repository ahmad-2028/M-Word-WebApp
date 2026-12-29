import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { getRoomSnapshot } from "@/lib/server/rooms";

const kickSchema = z.object({ userId: z.string().uuid("Invalid player ID.") }).strict();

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = kickSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Provide a valid userId to remove.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  const me = session.profile.userId;
  const targetId = parsed.data.userId;

  if (targetId === me) {
    return apiError(400, "CANNOT_KICK_SELF", "Use Leave Room to exit.");
  }

  const pool = getDbPool();
  const [roomRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, host_id, status FROM game_rooms WHERE code = ? LIMIT 1`,
    [cleaned]
  );

  if (roomRows.length === 0) {
    return apiError(404, "ROOM_NOT_FOUND", "Room not found.");
  }
  const room = roomRows[0];
  if (room.host_id !== me) {
    return apiError(403, "HOST_ONLY", "Only the room host can remove players.");
  }
  if (room.status !== "waiting") {
    return apiError(409, "ROOM_LOCKED", "Cannot remove players after the match starts.");
  }

  await pool.execute(
    `UPDATE room_players
     SET kicked_at = NOW(3), left_at = NOW(3), connection_state = 'disconnected', is_ready = FALSE
     WHERE room_id = ? AND user_id = ?`,
    [room.id, targetId]
  );

  await pool.execute(`UPDATE game_rooms SET version = version + 1 WHERE id = ?`, [room.id]);

  const snapshot = await getRoomSnapshot(pool, cleaned, me);
  return NextResponse.json({ room: snapshot });
}
