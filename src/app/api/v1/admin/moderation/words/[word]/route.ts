import { NextResponse, type NextRequest } from "next/server";
import { normalizeForOffensiveCheck } from "@/core/game-engine";
import { getDbPool } from "@/lib/server/db";
import { recordAdminAudit, requireAdmin } from "@/lib/server/admin";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ word: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const { word } = await context.params;
  const normalized = normalizeForOffensiveCheck(decodeURIComponent(word));
  if (!normalized) {
    return apiError(400, "INVALID_TERM", "Invalid word.");
  }

  const pool = getDbPool();
  await pool.execute(`DELETE FROM moderation_words WHERE word = ?`, [normalized]);

  await recordAdminAudit({
    adminId: auth.session.profile.userId,
    action: "moderation_word_removed",
    targetType: "moderation_word",
    targetId: normalized,
  });

  return NextResponse.json({ ok: true, word: normalized });
}
