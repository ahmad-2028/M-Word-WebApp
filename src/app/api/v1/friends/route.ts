import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import { ONLINE_STATUS_SQL } from "@/lib/server/social";
import type {
  BlockedUserItem,
  FriendRequestItem,
  FriendSummary,
} from "@/lib/social-types";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to view friends.");
  }

  const userId = session.profile.userId;
  const pool = getDbPool();

  const [friendRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      p.user_id,
      p.uid,
      p.display_name,
      p.avatar_url,
      p.allow_room_invites,
      ${ONLINE_STATUS_SQL} AS presence_status,
      f.created_at AS friends_since
    FROM friendships f
    INNER JOIN profiles p
      ON p.user_id = CASE WHEN f.user_a_id = ? THEN f.user_b_id ELSE f.user_a_id END
    INNER JOIN users u ON u.id = p.user_id
    WHERE (f.user_a_id = ? OR f.user_b_id = ?)
      AND u.account_status = 'active'
    ORDER BY presence_status = 'online' DESC, p.display_name ASC`,
    [userId, userId, userId]
  );

  const [incomingRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      fr.id,
      fr.status,
      fr.created_at,
      p.user_id,
      p.uid,
      p.display_name,
      p.avatar_url,
      ${ONLINE_STATUS_SQL} AS presence_status
    FROM friend_requests fr
    INNER JOIN profiles p ON p.user_id = fr.sender_id
    INNER JOIN users u ON u.id = p.user_id
    WHERE fr.receiver_id = ?
      AND fr.status = 'pending'
      AND u.account_status = 'active'
    ORDER BY fr.created_at DESC`,
    [userId]
  );

  const [outgoingRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      fr.id,
      fr.status,
      fr.created_at,
      p.user_id,
      p.uid,
      p.display_name,
      p.avatar_url,
      ${ONLINE_STATUS_SQL} AS presence_status
    FROM friend_requests fr
    INNER JOIN profiles p ON p.user_id = fr.receiver_id
    INNER JOIN users u ON u.id = p.user_id
    WHERE fr.sender_id = ?
      AND fr.status = 'pending'
      AND u.account_status = 'active'
    ORDER BY fr.created_at DESC`,
    [userId]
  );

  const [blockedRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      p.user_id,
      p.uid,
      p.display_name,
      p.avatar_url,
      b.created_at AS blocked_at
    FROM user_blocks b
    INNER JOIN profiles p ON p.user_id = b.blocked_id
    WHERE b.blocker_id = ?
    ORDER BY b.created_at DESC`,
    [userId]
  );

  const friends: FriendSummary[] = friendRows.map((r) => ({
    userId: r.user_id,
    uid: r.uid,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    presenceStatus: r.presence_status,
    allowRoomInvites: Boolean(r.allow_room_invites),
    friendsSince: new Date(r.friends_since).toISOString(),
  }));

  const incoming: FriendRequestItem[] = incomingRows.map((r) => ({
    id: r.id,
    direction: "incoming",
    status: r.status,
    userId: r.user_id,
    uid: r.uid,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    presenceStatus: r.presence_status,
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const outgoing: FriendRequestItem[] = outgoingRows.map((r) => ({
    id: r.id,
    direction: "outgoing",
    status: r.status,
    userId: r.user_id,
    uid: r.uid,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    presenceStatus: r.presence_status,
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const blocked: BlockedUserItem[] = blockedRows.map((r) => ({
    userId: r.user_id,
    uid: r.uid,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    blockedAt: new Date(r.blocked_at).toISOString(),
  }));

  return NextResponse.json(
    { friends, incoming, outgoing, blocked },
    { headers: { "Cache-Control": "no-store" } }
  );
}
