import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { getBlockDirection } from "@/lib/server/social";
import {
  finalizeCountdownIfReady,
  getRoomSnapshot,
  verifyRoomPassword,
} from "@/lib/server/rooms";

const joinSchema = z
  .object({
    password: z.string().max(32).optional(),
  })
  .strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to join a room.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
    return apiError(400, "INVALID_CODE", "Room code must be 6 letters or numbers.");
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid join payload.");
  }

  const me = session.profile.userId;
  const pool = getDbPool();
  await finalizeCountdownIfReady(pool, cleaned);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [roomRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, code, host_id, access_mode, password_hash, status, max_players,
              (expires_at <= NOW(3)) AS is_expired
       FROM game_rooms
       WHERE code = ?
       LIMIT 1
       FOR UPDATE`,
      [cleaned]
    );

    if (roomRows.length === 0) {
      await conn.rollback();
      return apiError(404, "ROOM_NOT_FOUND", "No room found with that code.");
    }

    const room = roomRows[0];
    if (room.status === "closed" || Boolean(room.is_expired)) {
      await conn.rollback();
      return apiError(410, "ROOM_CLOSED", "This room has been closed or expired.");
    }

    // Check existing membership (supports reconnect!)
    const [existingRows] = await conn.execute<RowDataPacket[]>(
      `SELECT user_id, left_at, kicked_at
       FROM room_players
       WHERE room_id = ? AND user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [room.id, me]
    );

    if (existingRows.length > 0 && existingRows[0].kicked_at) {
      await conn.rollback();
      return apiError(403, "KICKED_FROM_ROOM", "You were removed from this room by the host.");
    }

    const isAlreadyActive =
      existingRows.length > 0 && !existingRows[0].left_at && !existingRows[0].kicked_at;

    // Existing member reconnecting (even if starting/playing)
    if (isAlreadyActive) {
      await conn.execute(
        `UPDATE room_players
         SET connection_state = 'connected', last_seen_at = NOW(3)
         WHERE room_id = ? AND user_id = ?`,
        [room.id, me]
      );
      await conn.commit();
      const snapshot = await getRoomSnapshot(pool, cleaned, me);
      return NextResponse.json({ room: snapshot, reconnected: true });
    }

    // Late join check: cannot join a room that has already started or is playing
    if (room.status !== "waiting") {
      await conn.rollback();
      return apiError(
        409,
        "MATCH_ALREADY_STARTED",
        "This match has already started. Late joins are not allowed."
      );
    }

    // Block check against room host
    const block = await getBlockDirection(conn, me, room.host_id);
    if (block !== "none") {
      await conn.rollback();
      return apiError(403, "ROOM_BLOCKED", "You cannot join this room.");
    }

    // Capacity check
    const [countRows] = await conn.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt, COALESCE(MAX(seat_order), 0) AS max_seat
       FROM room_players
       WHERE room_id = ? AND left_at IS NULL AND kicked_at IS NULL`,
      [room.id]
    );
    const activeCount = Number(countRows[0].cnt);
    const nextSeat = Number(countRows[0].max_seat) + 1;

    if (activeCount >= Number(room.max_players)) {
      await conn.rollback();
      return apiError(409, "ROOM_FULL", "This room is full.");
    }

    // Access mode checks (password or invite-only)
    if (room.host_id !== me) {
      if (room.access_mode === "password") {
        const pw = parsed.data.password ?? "";
        if (!pw) {
          await conn.rollback();
          return apiError(403, "PASSWORD_REQUIRED", "This room requires a password to join.");
        }
        if (!verifyRoomPassword(pw, room.password_hash)) {
          await conn.rollback();
          return apiError(403, "INVALID_PASSWORD", "Incorrect room password.");
        }
      } else if (room.access_mode === "invite_only") {
        const [invRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM game_invitations
           WHERE room_id = ? AND invitee_id = ?
             AND status IN ('pending', 'accepted')
             AND expires_at > NOW(3)
           LIMIT 1`,
          [room.id, me]
        );
        if (invRows.length === 0) {
          await conn.rollback();
          return apiError(
            403,
            "INVITE_ONLY",
            "This room is invite-only. Ask the host to send you an invitation."
          );
        }
      }
    }

    if (existingRows.length > 0) {
      await conn.execute(
        `UPDATE room_players
         SET seat_order = ?, is_ready = FALSE, connection_state = 'connected',
             left_at = NULL, last_seen_at = NOW(3), joined_at = NOW(3)
         WHERE room_id = ? AND user_id = ?`,
        [nextSeat, room.id, me]
      );
    } else {
      await conn.execute(
        `INSERT INTO room_players (
          room_id, user_id, seat_order, is_ready, connection_state, last_seen_at
        ) VALUES (?, ?, ?, FALSE, 'connected', NOW(3))`,
        [room.id, me, nextSeat]
      );
    }

    await conn.execute(
      `UPDATE game_rooms SET version = version + 1 WHERE id = ?`,
      [room.id]
    );

    await conn.commit();
    const snapshot = await getRoomSnapshot(pool, cleaned, me);
    return NextResponse.json({ room: snapshot, reconnected: false });
  } catch (err) {
    await conn.rollback();
    console.error("[rooms/join] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not join room.");
  } finally {
    conn.release();
  }
}
