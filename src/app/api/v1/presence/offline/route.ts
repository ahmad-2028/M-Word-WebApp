import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ ok: true });
  }

  const pool = getDbPool();
  await pool.execute(
    `UPDATE profiles
     SET presence_status = 'offline', last_seen_at = NOW(3)
     WHERE user_id = ?`,
    [session.profile.userId]
  );

  return NextResponse.json(
    { ok: true, presenceStatus: "offline" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
