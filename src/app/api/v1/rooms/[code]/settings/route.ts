import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  getRoomSnapshot,
  hashRoomPassword,
  roomSettingsSchema,
} from "@/lib/server/rooms";

export async function PATCH(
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

  const parsed = roomSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid room settings.", parsed.error.flatten());
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  const me = session.profile.userId;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [roomRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, host_id, status, access_mode, password_hash
       FROM game_rooms
       WHERE code = ?
       LIMIT 1
       FOR UPDATE`,
      [cleaned]
    );

    if (roomRows.length === 0) {
      await conn.rollback();
      return apiError(404, "ROOM_NOT_FOUND", "Room not found.");
    }

    const room = roomRows[0];
    if (room.host_id !== me) {
      await conn.rollback();
      return apiError(403, "HOST_ONLY", "Only the room host can change settings.");
    }
    if (room.status !== "waiting") {
      await conn.rollback();
      return apiError(409, "ROOM_LOCKED", "Settings cannot be changed after match start.");
    }

    const d = parsed.data;
    if (d.maxPlayers !== undefined) {
      const [countRows] = await conn.execute<RowDataPacket[]>(
        `SELECT COUNT(*) AS cnt FROM room_players
         WHERE room_id = ? AND left_at IS NULL AND kicked_at IS NULL`,
        [room.id]
      );
      if (d.maxPlayers < Number(countRows[0].cnt)) {
        await conn.rollback();
        return apiError(
          400,
          "CAPACITY_TOO_LOW",
          `Capacity cannot be lower than the ${countRows[0].cnt} players currently in the room.`
        );
      }
    }

    const sets: string[] = ["version = version + 1"];
    const values: (string | number | null)[] = [];

    if (d.name !== undefined && d.name.trim().length >= 2) {
      sets.push("name = ?");
      values.push(d.name.trim());
    }
    if (d.visibility !== undefined) {
      sets.push("visibility = ?");
      values.push(d.visibility);
    }
    if (d.accessMode !== undefined) {
      sets.push("access_mode = ?");
      values.push(d.accessMode);
      if (d.accessMode !== "password") {
        sets.push("password_hash = NULL");
      } else if (d.password && d.password.trim().length >= 4) {
        sets.push("password_hash = ?");
        values.push(hashRoomPassword(d.password));
      } else if (!room.password_hash) {
        await conn.rollback();
        return apiError(
          400,
          "PASSWORD_REQUIRED",
          "Provide a password of at least 4 characters for password-protected rooms."
        );
      }
    } else if (d.password && d.password.trim().length >= 4 && room.access_mode === "password") {
      sets.push("password_hash = ?");
      values.push(hashRoomPassword(d.password));
    }

    if (d.wordTarget !== undefined) {
      sets.push("word_target = ?");
      values.push(d.wordTarget);
    }
    if (d.turnTimerSeconds !== undefined) {
      sets.push("turn_timer_seconds = ?");
      values.push(d.turnTimerSeconds);
    }
    if (d.minWordLength !== undefined) {
      sets.push("min_word_length = ?");
      values.push(d.minWordLength);
    }
    if (d.livesPerPlayer !== undefined) {
      sets.push("lives_per_player = ?");
      values.push(d.livesPerPlayer);
    }
    if (d.showHistory !== undefined) {
      sets.push("show_history = ?");
      values.push(d.showHistory ? 1 : 0);
    }
    if (d.maxPlayers !== undefined) {
      sets.push("max_players = ?");
      values.push(d.maxPlayers);
    }

    values.push(room.id);
    await conn.execute(`UPDATE game_rooms SET ${sets.join(", ")} WHERE id = ?`, values);
    await conn.commit();

    const snapshot = await getRoomSnapshot(pool, cleaned, me);
    return NextResponse.json({ room: snapshot });
  } catch (err) {
    await conn.rollback();
    console.error("[rooms/settings] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not update room settings.");
  } finally {
    conn.release();
  }
}
