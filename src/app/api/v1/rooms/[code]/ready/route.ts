import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { getRoomSnapshot } from "@/lib/server/rooms";

const readySchema = z.object({ ready: z.boolean() }).strict();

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

  const parsed = readySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Specify ready: boolean.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  const me = session.profile.userId;
  const pool = getDbPool();

  const [roomRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, status FROM game_rooms WHERE code = ? LIMIT 1`,
    [cleaned]
  );
  if (roomRows.length === 0) {
    return apiError(404, "ROOM_NOT_FOUND", "Room not found.");
  }
  if (roomRows[0].status !== "waiting") {
    return apiError(409, "ROOM_LOCKED", "Cannot change ready status after match start begins.");
  }

  const [result] = await pool.execute(
    `UPDATE room_players
     SET is_ready = ?, last_seen_at = NOW(3), connection_state = 'connected'
     WHERE room_id = ? AND user_id = ? AND left_at IS NULL AND kicked_at IS NULL`,
    [parsed.data.ready ? 1 : 0, roomRows[0].id, me]
  );

  if ((result as { affectedRows?: number }).affectedRows === 0) {
    return apiError(403, "NOT_IN_ROOM", "Join this room before toggling ready status.");
  }

  await pool.execute(`UPDATE game_rooms SET version = version + 1 WHERE id = ?`, [
    roomRows[0].id,
  ]);

  const snapshot = await getRoomSnapshot(pool, cleaned, me);
  return NextResponse.json({ room: snapshot });
}
