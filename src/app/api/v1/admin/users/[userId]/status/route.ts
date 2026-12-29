import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { recordAdminAudit, requireAdmin } from "@/lib/server/admin";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const statusSchema = z
  .object({
    status: z.enum(["active", "suspended"]),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const { userId } = await context.params;
  if (userId === auth.session.profile.userId) {
    return apiError(400, "SELF_ACTION_DENIED", "You cannot suspend your own Super Admin account.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Status must be active or suspended.");
  }

  const pool = getDbPool();
  const [targetRows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id, u.role, u.account_status, p.display_name, p.uid
     FROM users u
     INNER JOIN profiles p ON p.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );

  if (targetRows.length === 0) {
    return apiError(404, "USER_NOT_FOUND", "User not found.");
  }
  const target = targetRows[0];
  if (target.role === "admin") {
    return apiError(403, "PROTECTED_ROLE", "Cannot suspend another Super Admin account.");
  }

  await pool.execute(
    `UPDATE users SET account_status = ? WHERE id = ?`,
    [parsed.data.status, userId]
  );

  if (parsed.data.status === "suspended") {
    // Immediately revoke all active sessions & mark offline
    await pool.execute(
      `UPDATE sessions SET revoked_at = NOW(3) WHERE user_id = ? AND revoked_at IS NULL`,
      [userId]
    );
    await pool.execute(
      `UPDATE profiles SET presence_status = 'offline' WHERE user_id = ?`,
      [userId]
    );
  }

  await recordAdminAudit({
    adminId: auth.session.profile.userId,
    action: parsed.data.status === "suspended" ? "user_suspended" : "user_reactivated",
    targetType: "user",
    targetId: userId,
    details: {
      uid: target.uid,
      displayName: target.display_name,
      previousStatus: target.account_status,
      newStatus: parsed.data.status,
      reason: parsed.data.reason || null,
    },
  });

  return NextResponse.json({
    ok: true,
    userId,
    accountStatus: parsed.data.status,
  });
}
