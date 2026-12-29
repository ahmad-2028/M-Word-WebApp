import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/server/db";
import { recordAdminAudit, requireAdmin } from "@/lib/server/admin";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const resolveSchema = z
  .object({
    status: z.enum(["reviewing", "resolved", "dismissed"]),
    resolutionNote: z.string().trim().max(300).optional(),
  })
  .strict();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = resolveSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid report resolution payload.");
  }

  const { id } = await context.params;
  const pool = getDbPool();
  await pool.execute(
    `UPDATE user_reports
     SET status = ?,
         resolution_note = ?,
         resolved_by = ?,
         resolved_at = CASE WHEN ? IN ('resolved', 'dismissed') THEN NOW(3) ELSE NULL END
     WHERE id = ?`,
    [
      parsed.data.status,
      parsed.data.resolutionNote || null,
      auth.session.profile.userId,
      parsed.data.status,
      id,
    ]
  );

  await recordAdminAudit({
    adminId: auth.session.profile.userId,
    action: `report_${parsed.data.status}`,
    targetType: "user_report",
    targetId: id,
    details: { note: parsed.data.resolutionNote || null },
  });

  return NextResponse.json({ ok: true, id, status: parsed.data.status });
}
