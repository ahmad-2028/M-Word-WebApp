import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import type { NotificationItem } from "@/lib/social-types";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const userId = session.profile.userId;
  const pool = getDbPool();

  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      n.id,
      n.type,
      n.title,
      n.body,
      n.reference_id,
      n.metadata_json,
      n.is_read,
      n.created_at,
      ap.user_id AS actor_user_id,
      ap.uid AS actor_uid,
      ap.display_name AS actor_display_name,
      ap.avatar_url AS actor_avatar_url,
      fr.status AS fr_status,
      gi.status AS gi_status,
      gi.expires_at AS gi_expires_at,
      (gi.expires_at <= NOW(3)) AS gi_is_expired,
      gi.room_code AS gi_room_code,
      r.status AS room_status,
      (r.expires_at IS NULL OR r.expires_at <= NOW(3)) AS room_is_expired
    FROM notifications n
    LEFT JOIN profiles ap ON ap.user_id = n.actor_id
    LEFT JOIN friend_requests fr ON n.type = 'friend_request' AND fr.id = n.reference_id
    LEFT JOIN game_invitations gi ON n.type = 'game_invite' AND gi.id = n.reference_id
    LEFT JOIN game_rooms r ON r.id = gi.room_id
    WHERE n.user_id = ?
    ORDER BY n.created_at DESC
    LIMIT 60`,
    [userId]
  );

  const notifications: NotificationItem[] = rows.map((r) => {
    let metadata: Record<string, unknown> | null = null;
    if (r.metadata_json) {
      metadata =
        typeof r.metadata_json === "string"
          ? (JSON.parse(r.metadata_json) as Record<string, unknown>)
          : (r.metadata_json as Record<string, unknown>);
    }

    let actionState: NotificationItem["actionState"] = null;
    if (r.type === "friend_request" && r.fr_status) {
      actionState = {
        kind: "friend_request",
        status: r.fr_status,
      };
    } else if (r.type === "game_invite" && r.gi_status) {
      const expired = r.gi_status === "expired" || Boolean(r.gi_is_expired);
      const roomClosed =
        !r.room_status ||
        r.room_status !== "waiting" ||
        Boolean(r.room_is_expired);
      actionState = {
        kind: "game_invite",
        status: expired && r.gi_status === "pending" ? "expired" : r.gi_status,
        expired: Boolean(expired || roomClosed),
        roomCode: r.gi_room_code ?? undefined,
        roomStatus: roomClosed ? "closed" : r.room_status,
      };
    }

    return {
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      referenceId: r.reference_id,
      metadata,
      isRead: Boolean(r.is_read),
      createdAt: new Date(r.created_at).toISOString(),
      actor: r.actor_user_id
        ? {
            userId: r.actor_user_id,
            uid: r.actor_uid,
            displayName: r.actor_display_name,
            avatarUrl: r.actor_avatar_url,
          }
        : null,
      actionState,
    };
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return NextResponse.json(
    { notifications, unreadCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
