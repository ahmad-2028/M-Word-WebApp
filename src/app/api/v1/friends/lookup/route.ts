import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import {
  areFriends,
  getBlockDirection,
  ONLINE_STATUS_SQL,
} from "@/lib/server/social";
import type { FriendRelation, LookupResult } from "@/lib/social-types";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to search players.");
  }

  const uid = (req.nextUrl.searchParams.get("uid") ?? "").trim();
  if (!/^\d{6}$/.test(uid)) {
    return apiError(400, "INVALID_UID", "Enter an exact 6-digit numeric UID.");
  }

  const pool = getDbPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      p.user_id,
      p.uid,
      p.display_name,
      p.avatar_url,
      p.allow_friend_requests,
      ${ONLINE_STATUS_SQL} AS presence_status
    FROM profiles p
    INNER JOIN users u ON u.id = p.user_id
    WHERE p.uid = ?
      AND u.account_status = 'active'
    LIMIT 1`,
    [uid]
  );

  if (rows.length === 0) {
    return apiError(404, "PLAYER_NOT_FOUND", "No active player found with that UID.");
  }

  const target = rows[0];
  const me = session.profile.userId;

  let relation: FriendRelation = "none";
  let requestId: string | null = null;

  if (target.user_id === me) {
    relation = "self";
  } else {
    const block = await getBlockDirection(pool, me, target.user_id);
    if (block !== "none") {
      relation = block;
    } else if (await areFriends(pool, me, target.user_id)) {
      relation = "friends";
    } else {
      const [reqRows] = await pool.execute<RowDataPacket[]>(
        `SELECT id, sender_id
         FROM friend_requests
         WHERE status = 'pending'
           AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
         LIMIT 1`,
        [me, target.user_id, target.user_id, me]
      );
      if (reqRows.length > 0) {
        requestId = reqRows[0].id;
        relation =
          reqRows[0].sender_id === me ? "outgoing_pending" : "incoming_pending";
      }
    }
  }

  const player: LookupResult = {
    userId: target.user_id,
    uid: target.uid,
    displayName: target.display_name,
    avatarUrl: target.avatar_url,
    presenceStatus: relation === "blocked_me" ? "offline" : target.presence_status,
    relation,
    requestId,
    allowFriendRequests: Boolean(target.allow_friend_requests),
  };

  return NextResponse.json({ player }, { headers: { "Cache-Control": "no-store" } });
}
