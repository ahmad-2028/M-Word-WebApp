import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  areFriends,
  createNotificationIfAllowed,
  generateRoomCode,
  getBlockDirection,
  INVITE_TTL_MINUTES,
  ONLINE_STATUS_SQL,
  ROOM_TTL_HOURS,
} from "@/lib/server/social";

const inviteSchema = z
  .object({
    friendUserId: z.string().uuid("Invalid friend user ID."),
    roomCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6}$/, "Room code must be 6 characters.")
      .optional(),
  })
  .strict();

export async function POST(req: NextRequest) {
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

  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid invitation payload.", parsed.error.flatten());
  }

  const me = session.profile.userId;
  const friendId = parsed.data.friendUserId;
  if (friendId === me) {
    return apiError(400, "SELF_INVITE", "You cannot invite yourself.");
  }

  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Verify target exists, privacy allows invites, and not blocked
    const [targetRows] = await conn.execute<RowDataPacket[]>(
      `SELECT p.user_id, p.display_name, p.allow_room_invites,
              ${ONLINE_STATUS_SQL} AS presence_status,
              u.account_status
       FROM profiles p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ?
       LIMIT 1`,
      [friendId]
    );

    if (targetRows.length === 0 || targetRows[0].account_status !== "active") {
      await conn.rollback();
      return apiError(404, "USER_NOT_FOUND", "Player not found.");
    }

    const block = await getBlockDirection(conn, me, friendId);
    if (block !== "none") {
      await conn.rollback();
      return apiError(403, "INVITE_BLOCKED", "Cannot send a game invitation to this player.");
    }

    if (!(await areFriends(conn, me, friendId))) {
      await conn.rollback();
      return apiError(403, "NOT_FRIENDS", "You can only invite friends to a room.");
    }

    if (!targetRows[0].allow_room_invites) {
      await conn.rollback();
      return apiError(403, "INVITES_DISABLED", "This friend is not accepting room invitations.");
    }

    // Resolve or create an available waiting room
    let roomId: string;
    let roomCode: string;
    let roomName: string;

    if (parsed.data.roomCode) {
      const [roomRows] = await conn.execute<RowDataPacket[]>(
        `SELECT id, code, name, status, (expires_at <= NOW(3)) AS is_expired
         FROM game_rooms
         WHERE code = ?
         LIMIT 1
         FOR UPDATE`,
        [parsed.data.roomCode]
      );
      if (roomRows.length === 0) {
        await conn.rollback();
        return apiError(404, "ROOM_NOT_FOUND", "That room is no longer available.");
      }
      const room = roomRows[0];
      if (room.status !== "waiting" || Boolean(room.is_expired)) {
        await conn.rollback();
        return apiError(409, "ROOM_UNAVAILABLE", "This room is already closed or in progress.");
      }
      roomId = room.id;
      roomCode = room.code;
      roomName = room.name;
    } else {
      roomId = crypto.randomUUID();
      roomCode = generateRoomCode();
      roomName = `${session.profile.displayName}'s Room`.slice(0, 40);
      await conn.execute(
        `INSERT INTO game_rooms (id, code, host_id, name, visibility, status, expires_at)
         VALUES (?, ?, ?, ?, 'private', 'waiting', NOW(3) + INTERVAL ? HOUR)`,
        [roomId, roomCode, me, roomName, ROOM_TTL_HOURS]
      );
    }

    // Prevent spamming duplicate pending invites to the exact same room
    const [dupRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM game_invitations
       WHERE room_id = ? AND invitee_id = ? AND status = 'pending' AND expires_at > NOW(3)
       LIMIT 1`,
      [roomId, friendId]
    );
    if (dupRows.length > 0) {
      await conn.rollback();
      return apiError(409, "DUPLICATE_INVITE", "An active invitation for this room was already sent.");
    }

    const inviteId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + INVITE_TTL_MINUTES * 60 * 1000);

    await conn.execute(
      `INSERT INTO game_invitations (id, room_id, room_code, inviter_id, invitee_id, status, expires_at)
       VALUES (?, ?, ?, ?, ?, 'pending', NOW(3) + INTERVAL ? MINUTE)`,
      [inviteId, roomId, roomCode, me, friendId, INVITE_TTL_MINUTES]
    );

    await createNotificationIfAllowed(conn, {
      userId: friendId,
      type: "game_invite",
      actorId: me,
      title: "Game invitation",
      body: `${session.profile.displayName} invited you to join "${roomName}" (${roomCode}).`,
      referenceId: inviteId,
      metadata: {
        inviteId,
        roomCode,
        roomName,
        expiresAt: expiresAt.toISOString(),
      },
    });

    await conn.commit();
    return NextResponse.json(
      {
        ok: true,
        inviteId,
        roomCode,
        roomName,
        expiresAt: expiresAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    await conn.rollback();
    console.error("[invites POST] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not send game invitation.");
  } finally {
    conn.release();
  }
}
