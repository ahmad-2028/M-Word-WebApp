import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { canonicalPair, pairKey } from "@/lib/server/social";

const blockSchema = z
  .object({
    userId: z.string().uuid("Invalid user ID."),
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

  const parsed = blockSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "INVALID_USER", "Provide a valid user ID to block.");
  }

  const me = session.profile.userId;
  const targetId = parsed.data.userId;
  if (targetId === me) {
    return apiError(400, "SELF_BLOCK", "You cannot block yourself.");
  }

  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [exists] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM users WHERE id = ? LIMIT 1`,
      [targetId]
    );
    if (exists.length === 0) {
      await conn.rollback();
      return apiError(404, "USER_NOT_FOUND", "Player not found.");
    }

    await conn.execute(
      `INSERT IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)`,
      [me, targetId]
    );

    // Clean up friendship, pending friend requests, and pending game invitations
    const [a, b] = canonicalPair(me, targetId);
    await conn.execute(
      `DELETE FROM friendships WHERE user_a_id = ? AND user_b_id = ?`,
      [a, b]
    );

    await conn.execute(
      `UPDATE friend_requests
       SET status = 'cancelled', pending_pair_key = NULL, responded_at = NOW(3)
       WHERE pending_pair_key = ?`,
      [pairKey(me, targetId)]
    );

    await conn.execute(
      `UPDATE game_invitations
       SET status = 'cancelled', responded_at = NOW(3)
       WHERE status = 'pending'
         AND ((inviter_id = ? AND invitee_id = ?) OR (inviter_id = ? AND invitee_id = ?))`,
      [me, targetId, targetId, me]
    );

    await conn.commit();
    return NextResponse.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    console.error("[blocks POST] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not block user.");
  } finally {
    conn.release();
  }
}
