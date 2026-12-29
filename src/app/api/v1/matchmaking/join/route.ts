import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool, isDuplicateEntryError } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { generateRoomCode, getBlockDirection, ROOM_TTL_HOURS } from "@/lib/server/social";
import { getRoomSnapshot } from "@/lib/server/rooms";

/**
 * Quick Match / Matchmaking:
 * Atomically finds the best open public waiting room with available capacity
 * and joins it. If none is available, creates a fresh public room ready for players.
 */
export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google for quick match.");
  }

  const me = session.profile.userId;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Find open public waiting rooms with space
    const [candidates] = await conn.execute<RowDataPacket[]>(
      `SELECT r.id, r.code, r.host_id, r.max_players,
              (SELECT COUNT(*) FROM room_players rp
               WHERE rp.room_id = r.id AND rp.left_at IS NULL AND rp.kicked_at IS NULL) AS player_count
       FROM game_rooms r
       WHERE r.visibility = 'public'
         AND r.access_mode = 'open'
         AND r.status = 'waiting'
         AND r.expires_at > NOW(3)
       ORDER BY player_count DESC, r.created_at ASC
       LIMIT 10
       FOR UPDATE`
    );

    for (const c of candidates) {
      if (Number(c.player_count) >= Number(c.max_players)) continue;
      const block = await getBlockDirection(conn, me, c.host_id);
      if (block !== "none") continue;

      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT left_at, kicked_at FROM room_players WHERE room_id = ? AND user_id = ? LIMIT 1`,
        [c.id, me]
      );
      if (existing.length > 0 && existing[0].kicked_at) continue;

      if (existing.length > 0 && !existing[0].left_at) {
        await conn.execute(
          `UPDATE room_players SET connection_state = 'connected', last_seen_at = NOW(3)
           WHERE room_id = ? AND user_id = ?`,
          [c.id, me]
        );
      } else if (existing.length > 0) {
        await conn.execute(
          `UPDATE room_players
           SET seat_order = ?, is_ready = FALSE, connection_state = 'connected',
               left_at = NULL, last_seen_at = NOW(3)
           WHERE room_id = ? AND user_id = ?`,
          [Number(c.player_count) + 1, c.id, me]
        );
      } else {
        await conn.execute(
          `INSERT INTO room_players (room_id, user_id, seat_order, is_ready, connection_state, last_seen_at)
           VALUES (?, ?, ?, FALSE, 'connected', NOW(3))`,
          [c.id, me, Number(c.player_count) + 1]
        );
      }

      await conn.execute(`UPDATE game_rooms SET version = version + 1 WHERE id = ?`, [c.id]);
      await conn.commit();

      const snapshot = await getRoomSnapshot(pool, c.code, me);
      return NextResponse.json({ room: snapshot, matched: true });
    }

    // No open public room found — create one
    const roomId = crypto.randomUUID();
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = generateRoomCode();
      try {
        await conn.execute(
          `INSERT INTO game_rooms (
            id, code, host_id, name, visibility, access_mode, status,
            word_target, turn_timer_seconds, min_word_length, lives_per_player,
            max_players, version, expires_at
          ) VALUES (?, ?, ?, ?, 'public', 'open', 'waiting', 50, 20, 3, 3, 4, 1, NOW(3) + INTERVAL ? HOUR)`,
          [
            roomId,
            code,
            me,
            `${session.profile.displayName}'s Quick Match`.slice(0, 40),
            ROOM_TTL_HOURS,
          ]
        );

        await conn.execute(
          `INSERT INTO room_players (room_id, user_id, seat_order, is_ready, connection_state, last_seen_at)
           VALUES (?, ?, 1, TRUE, 'connected', NOW(3))`,
          [roomId, me]
        );

        await conn.commit();
        const snapshot = await getRoomSnapshot(pool, code, me);
        return NextResponse.json({ room: snapshot, matched: false }, { status: 201 });
      } catch (err) {
        if (isDuplicateEntryError(err)) continue;
        throw err;
      }
    }

    await conn.rollback();
    return apiError(500, "CODE_ALLOCATION_FAILED", "Could not create matchmaking room.");
  } catch (err) {
    await conn.rollback();
    console.error("[matchmaking/join] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Matchmaking failed.");
  } finally {
    conn.release();
  }
}
