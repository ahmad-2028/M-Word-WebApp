import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { userId } = await context.params;
  const pool = getDbPool();
  await pool.execute(
    `DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?`,
    [session.profile.userId, userId]
  );

  return NextResponse.json({ ok: true });
}
