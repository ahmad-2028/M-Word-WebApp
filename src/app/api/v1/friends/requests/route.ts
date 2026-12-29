import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool, isDuplicateEntryError } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  areFriends,
  createNotificationIfAllowed,
  getBlockDirection,
  pairKey,
} from "@/lib/server/social";

const sendRequestSchema = z
  .object({
    uid: z.string().trim().regex(/^\d{6}$/, "UID must be exactly 6 numeric digits."),
  })
  .strict();

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to add friends.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = sendRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "INVALID_UID", "Enter an exact 6-digit numeric UID.");
  }

  const me = session.profile.userId;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [targetRows] = await conn.execute<RowDataPacket[]>(
      `SELECT p.user_id, p.uid, p.display_name, p.allow_friend_requests, u.account_status
       FROM profiles p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.uid = ?
       LIMIT 1`,
      [parsed.data.uid]
    );

    if (targetRows.length === 0 || targetRows[0].account_status !== "active") {
      await conn.rollback();
      return apiError(404, "PLAYER_NOT_FOUND", "No active player found with that UID.");
    }

    const target = targetRows[0];
    const targetId = target.user_id as string;

    if (targetId === me) {
      await conn.rollback();
      return apiError(400, "SELF_REQUEST", "You cannot send a friend request to yourself.");
    }

    const block = await getBlockDirection(conn, me, targetId);
    if (block === "blocked_by_me") {
      await conn.rollback();
      return apiError(403, "USER_BLOCKED", "You blocked this user. Unblock them first to send a request.");
    }
    if (block === "blocked_me") {
      await conn.rollback();
      return apiError(403, "REQUEST_BLOCKED", "Cannot send a friend request to this player.");
    }

    if (await areFriends(conn, me, targetId)) {
      await conn.rollback();
      return apiError(409, "ALREADY_FRIENDS", "You are already friends with this player.");
    }

    if (!target.allow_friend_requests) {
      await conn.rollback();
      return apiError(403, "REQUESTS_DISABLED", "This player is not accepting friend requests right now.");
    }

    // Check existing pending request in either direction
    const key = pairKey(me, targetId);
    const [existing] = await conn.execute<RowDataPacket[]>(
      `SELECT id, sender_id FROM friend_requests WHERE pending_pair_key = ? LIMIT 1 FOR UPDATE`,
      [key]
    );

    if (existing.length > 0) {
      await conn.rollback();
      if (existing[0].sender_id === me) {
        return apiError(409, "DUPLICATE_REQUEST", "You already sent a pending friend request to this player.");
      }
      return apiError(
        409,
        "INCOMING_REQUEST_EXISTS",
        "This player already sent you a friend request — check your Requests tab to accept.",
        { requestId: existing[0].id }
      );
    }

    const requestId = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO friend_requests (id, sender_id, receiver_id, status, pending_pair_key)
       VALUES (?, ?, ?, 'pending', ?)`,
      [requestId, me, targetId, key]
    );

    await createNotificationIfAllowed(conn, {
      userId: targetId,
      type: "friend_request",
      actorId: me,
      title: "New friend request",
      body: `${session.profile.displayName} (#${session.profile.uid}) wants to be your friend.`,
      referenceId: requestId,
      metadata: {
        requestId,
        senderUid: session.profile.uid,
        senderName: session.profile.displayName,
      },
    });

    await conn.commit();
    return NextResponse.json(
      { ok: true, requestId, status: "pending" },
      { status: 201 }
    );
  } catch (err) {
    await conn.rollback();
    if (isDuplicateEntryError(err)) {
      return apiError(409, "DUPLICATE_REQUEST", "A pending friend request already exists.");
    }
    console.error("[friends/requests POST] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not send friend request.");
  } finally {
    conn.release();
  }
}
