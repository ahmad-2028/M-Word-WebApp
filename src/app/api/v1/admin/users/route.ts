import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/admin";
import { PRESENCE_TTL_SECONDS } from "@/lib/server/social";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const pool = getDbPool();

  const whereClause = q
    ? `WHERE p.display_name LIKE ? OR p.uid LIKE ? OR p.username LIKE ?`
    : ``;
  const params: (string | number)[] = [PRESENCE_TTL_SECONDS];
  if (q) {
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  // Intentionally omits email, passwords, session hashes, and OAuth tokens.
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      u.id AS user_id,
      u.role,
      u.account_status,
      u.created_at AS registered_at,
      p.uid,
      p.username,
      p.display_name,
      p.avatar_url,
      CASE
        WHEN p.presence_status = 'online'
          AND p.last_seen_at IS NOT NULL
          AND p.last_seen_at >= (NOW(3) - INTERVAL ? SECOND)
          AND u.account_status = 'active'
        THEN 'online'
        ELSE 'offline'
      END AS presence_status,
      p.total_matches,
      p.total_wins,
      p.total_losses,
      p.total_draws,
      p.highest_score
    FROM users u
    INNER JOIN profiles p ON p.user_id = u.id
    ${whereClause}
    ORDER BY u.created_at DESC
    LIMIT 100`,
    params
  );

  return NextResponse.json(
    {
      users: rows.map((r) => ({
        userId: r.user_id,
        uid: r.uid,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url ?? null,
        role: r.role,
        accountStatus: r.account_status,
        presenceStatus: r.presence_status,
        registeredAt: new Date(r.registered_at).toISOString(),
        stats: {
          totalMatches: Number(r.total_matches),
          totalWins: Number(r.total_wins),
          totalLosses: Number(r.total_losses),
          totalDraws: Number(r.total_draws),
          highestScore: Number(r.highest_score),
        },
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
