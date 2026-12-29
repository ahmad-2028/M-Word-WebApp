import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/admin";
import { PRESENCE_TTL_SECONDS } from "@/lib/server/social";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const pool = getDbPool();

  const [[userStats]] = await pool.execute<RowDataPacket[]>(
    `SELECT
      COUNT(*) AS total_users,
      SUM(CASE WHEN p.presence_status = 'online'
                AND p.last_seen_at IS NOT NULL
                AND p.last_seen_at >= (NOW(3) - INTERVAL ? SECOND)
                AND u.account_status = 'active'
           THEN 1 ELSE 0 END) AS online_users,
      SUM(CASE WHEN u.account_status = 'suspended' THEN 1 ELSE 0 END) AS suspended_users
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id`,
    [PRESENCE_TTL_SECONDS]
  );

  const [[matchStats]] = await pool.execute<RowDataPacket[]>(
    `SELECT
      COUNT(*) AS total_matches,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_matches,
      SUM(CASE WHEN DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) AS matches_today
     FROM matches`
  );

  const [[roomStats]] = await pool.execute<RowDataPacket[]>(
    `SELECT
      COUNT(*) AS total_rooms,
      SUM(CASE WHEN status IN ('waiting', 'starting', 'playing') AND expires_at > NOW(3) THEN 1 ELSE 0 END) AS active_rooms
     FROM game_rooms`
  );

  const [[reportStats]] = await pool.execute<RowDataPacket[]>(
    `SELECT SUM(CASE WHEN status IN ('open', 'reviewing') THEN 1 ELSE 0 END) AS open_reports
     FROM user_reports`
  );

  const [[modStats]] = await pool.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS custom_words FROM moderation_words WHERE is_active = TRUE`
  );

  const [auditRows] = await pool.execute<RowDataPacket[]>(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.details_json, a.created_at,
            p.display_name AS admin_name, p.uid AS admin_uid
     FROM admin_audit_logs a
     LEFT JOIN profiles p ON p.user_id = a.admin_id
     ORDER BY a.created_at DESC
     LIMIT 30`
  );

  const totalUsers = Number(userStats?.total_users ?? 0);
  const onlineUsers = Number(userStats?.online_users ?? 0);

  return NextResponse.json(
    {
      stats: {
        totalUsers,
        onlineUsers,
        offlineUsers: Math.max(0, totalUsers - onlineUsers),
        suspendedUsers: Number(userStats?.suspended_users ?? 0),
        activeMatches: Number(matchStats?.active_matches ?? 0),
        totalMatches: Number(matchStats?.total_matches ?? 0),
        matchesToday: Number(matchStats?.matches_today ?? 0),
        totalRooms: Number(roomStats?.total_rooms ?? 0),
        activeRooms: Number(roomStats?.active_rooms ?? 0),
        openReports: Number(reportStats?.open_reports ?? 0),
        customModerationWords: Number(modStats?.custom_words ?? 0),
      },
      auditLogs: auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        targetType: a.target_type,
        targetId: a.target_id,
        details:
          typeof a.details_json === "string"
            ? JSON.parse(a.details_json)
            : a.details_json,
        adminName: a.admin_name ?? "Admin",
        adminUid: a.admin_uid ?? null,
        createdAt: new Date(a.created_at).toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
