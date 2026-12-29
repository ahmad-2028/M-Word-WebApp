import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import { canonicalPair } from "@/lib/server/social";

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
  if (!userId || userId === session.profile.userId) {
    return apiError(400, "INVALID_USER", "Invalid friend ID.");
  }

  const [a, b] = canonicalPair(session.profile.userId, userId);
  const pool = getDbPool();
  await pool.execute(
    `DELETE FROM friendships WHERE user_a_id = ? AND user_b_id = ?`,
    [a, b]
  );

  return NextResponse.json({ ok: true });
}
