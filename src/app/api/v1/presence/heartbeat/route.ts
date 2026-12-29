import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { PRESENCE_TTL_SECONDS } from "@/lib/server/social";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const pool = getDbPool();
  await pool.execute(
    `UPDATE profiles
     SET presence_status = 'online', last_seen_at = NOW(3)
     WHERE user_id = ?`,
    [session.profile.userId]
  );

  // Opportunistically mark stale sessions offline so DB presence stays clean
  pool
    .execute(
      `UPDATE profiles
       SET presence_status = 'offline'
       WHERE presence_status = 'online'
         AND (last_seen_at IS NULL OR last_seen_at < (NOW(3) - INTERVAL ? SECOND))`,
      [PRESENCE_TTL_SECONDS]
    )
    .catch(() => {});

  return NextResponse.json(
    { ok: true, presenceStatus: "online", ttlSeconds: PRESENCE_TTL_SECONDS },
    { headers: { "Cache-Control": "no-store" } }
  );
}
