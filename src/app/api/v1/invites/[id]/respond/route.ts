import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  createNotificationIfAllowed,
  getBlockDirection,
} from "@/lib/server/social";

const respondSchema = z
  .object({
    action: z.enum(["accept", "decline"]),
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
    return apiError(400, "INVALID_ACTION", "Action must be accept or decline.");
  }

  const { id } = await context.params;
  const me = session.profile.userId;
  const action = parsed.data.action;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT
        gi.id, gi.room_id, gi.room_code, gi.inviter_id, gi.invitee_id,
        gi.status, gi.expires_at,
        (gi.expires_at <= NOW(3)) AS is_expired,
        r.name AS room_name, r.status AS room_status,
        (r.expires_at IS NULL OR r.expires_at <= NOW(3)) AS room_is_expired
       FROM game_invitations gi
       LEFT JOIN game_rooms r ON r.id = gi.room_id
       WHERE gi.id = ?
       LIMIT 1
       FOR UPDATE`,
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return apiError(404, "INVITE_NOT_FOUND", "Game invitation not found.");
    }

    const inv = rows[0];
    if (inv.invitee_id !== me) {
      await conn.rollback();
      return apiError(403, "FORBIDDEN", "Only the invited player can respond to this invitation.");
    }

    if (inv.status !== "pending") {
      await conn.rollback();
      return apiError(
        409,
        "INVITE_ALREADY_HANDLED",
        `This invitation is no longer active (${inv.status}).`
      );
    }

    if (Boolean(inv.is_expired)) {
      await conn.execute(
        `UPDATE game_invitations SET status = 'expired', responded_at = NOW(3) WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return apiError(410, "INVITE_EXPIRED", "This game invitation has expired.");
    }

    if (action === "decline") {
      await conn.execute(
        `UPDATE game_invitations SET status = 'declined', responded_at = NOW(3) WHERE id = ?`,
        [id]
      );
      await conn.execute(
        `UPDATE notifications SET is_read = TRUE, read_at = NOW(3)
         WHERE user_id = ? AND type = 'game_invite' AND reference_id = ?`,
        [me, id]
      );

      await createNotificationIfAllowed(conn, {
        userId: inv.inviter_id,
        type: "game_invite_declined",
        actorId: me,
        title: "Invitation declined",
        body: `${session.profile.displayName} declined your invite to room ${inv.room_code}.`,
        referenceId: id,
        metadata: { roomCode: inv.room_code },
      });

      await conn.commit();
      return NextResponse.json({ ok: true, status: "declined" });
    }

    // Accept flow — verify block status & room availability
    const block = await getBlockDirection(conn, me, inv.inviter_id);
    if (block !== "none") {
      await conn.execute(
        `UPDATE game_invitations SET status = 'cancelled', responded_at = NOW(3) WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return apiError(403, "USER_BLOCKED", "Cannot join a game from a blocked player.");
    }

    const roomUnavailable =
      !inv.room_status ||
      inv.room_status !== "waiting" ||
      Boolean(inv.room_is_expired);

    if (roomUnavailable) {
      await conn.execute(
        `UPDATE game_invitations SET status = 'expired', responded_at = NOW(3) WHERE id = ?`,
        [id]
      );
      await conn.commit();
      return apiError(
        410,
        "ROOM_UNAVAILABLE",
        "This room is no longer available — the game may have started or closed."
      );
    }

    await conn.execute(
      `UPDATE game_invitations SET status = 'accepted', responded_at = NOW(3) WHERE id = ?`,
      [id]
    );
    await conn.execute(
      `UPDATE notifications SET is_read = TRUE, read_at = NOW(3)
       WHERE user_id = ? AND type = 'game_invite' AND reference_id = ?`,
      [me, id]
    );

    await createNotificationIfAllowed(conn, {
      userId: inv.inviter_id,
      type: "game_invite_accepted",
      actorId: me,
      title: "Invitation accepted",
      body: `${session.profile.displayName} accepted your invite and is heading to room ${inv.room_code}.`,
      referenceId: id,
      metadata: { roomCode: inv.room_code },
    });

    await conn.commit();
    return NextResponse.json({
      ok: true,
      status: "accepted",
      roomCode: inv.room_code,
    });
  } catch (err) {
    await conn.rollback();
    console.error("[invites/respond] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not respond to invitation.");
  } finally {
    conn.release();
  }
}
