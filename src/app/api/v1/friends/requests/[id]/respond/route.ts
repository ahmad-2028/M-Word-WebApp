import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  canonicalPair,
  createNotificationIfAllowed,
  getBlockDirection,
} from "@/lib/server/social";

const respondSchema = z
  .object({
    action: z.enum(["accept", "decline", "cancel"]),
  })
  .strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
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

  const parsed = respondSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "INVALID_ACTION", "Action must be accept, decline, or cancel.");
  }

  const { id } = await context.params;
  const me = session.profile.userId;
  const action = parsed.data.action;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, sender_id, receiver_id, status
       FROM friend_requests
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return apiError(404, "REQUEST_NOT_FOUND", "Friend request not found.");
    }

    const fr = rows[0];
    if (fr.status !== "pending") {
      await conn.rollback();
      return apiError(409, "REQUEST_ALREADY_HANDLED", `This request was already ${fr.status}.`);
    }

    if (action === "cancel") {
      if (fr.sender_id !== me) {
        await conn.rollback();
        return apiError(403, "FORBIDDEN", "Only the sender can cancel this request.");
      }
      await conn.execute(
        `UPDATE friend_requests
         SET status = 'cancelled', pending_pair_key = NULL, responded_at = NOW(3)
         WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return NextResponse.json({ ok: true, status: "cancelled" });
    }

    if (fr.receiver_id !== me) {
      await conn.rollback();
      return apiError(403, "FORBIDDEN", "Only the recipient can respond to this request.");
    }

    if (action === "decline") {
      await conn.execute(
        `UPDATE friend_requests
         SET status = 'declined', pending_pair_key = NULL, responded_at = NOW(3)
         WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return NextResponse.json({ ok: true, status: "declined" });
    }

    // Accept flow
    const block = await getBlockDirection(conn, me, fr.sender_id);
    if (block !== "none") {
      await conn.execute(
        `UPDATE friend_requests
         SET status = 'cancelled', pending_pair_key = NULL, responded_at = NOW(3)
         WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return apiError(403, "USER_BLOCKED", "Cannot accept a request from a blocked user.");
    }

    await conn.execute(
      `UPDATE friend_requests
       SET status = 'accepted', pending_pair_key = NULL, responded_at = NOW(3)
       WHERE id = ?`,
      [id]
    );

    const [a, b] = canonicalPair(fr.sender_id, fr.receiver_id);
    await conn.execute(
      `INSERT IGNORE INTO friendships (user_a_id, user_b_id) VALUES (?, ?)`,
      [a, b]
    );

    // Mark recipient's matching notification read
    await conn.execute(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW(3)
       WHERE user_id = ? AND type = 'friend_request' AND reference_id = ?`,
      [me, id]
    );

    await createNotificationIfAllowed(conn, {
      userId: fr.sender_id,
      type: "friend_request_accepted",
      actorId: me,
      title: "Friend request accepted",
      body: `${session.profile.displayName} (#${session.profile.uid}) accepted your friend request.`,
      referenceId: id,
      metadata: {
        friendUid: session.profile.uid,
        friendName: session.profile.displayName,
      },
    });

    await conn.commit();
    return NextResponse.json({ ok: true, status: "accepted" });
  } catch (err) {
    await conn.rollback();
    console.error("[friends/requests/respond] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not process friend request.");
  } finally {
    conn.release();
  }
}
