import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import {
  getSessionFromRequest,
  type AuthenticatedContext,
} from "@/lib/server/session";
import { apiError } from "@/lib/server/security";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/admin.ts cannot be imported in client code.");
}

export type AdminAuthResult =
  | { ok: true; session: AuthenticatedContext }
  | { ok: false; response: NextResponse };

/**
 * Authoritative server-side Super Admin role guard.
 * Never trusts client headers, cookies flags, or frontend state.
 */
export async function requireAdmin(req: NextRequest): Promise<AdminAuthResult> {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return {
      ok: false,
      response: apiError(401, "UNAUTHORIZED", "Authentication required."),
    };
  }

  if (session.profile.role !== "admin") {
    return {
      ok: false,
      response: apiError(403, "ADMIN_REQUIRED", "Super Admin access required."),
    };
  }

  return { ok: true, session };
}

export async function recordAdminAudit(params: {
  adminId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const pool = getDbPool();
  await pool.execute(
    `INSERT INTO admin_audit_logs (id, admin_id, action, target_type, target_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.adminId,
      params.action.slice(0, 64),
      params.targetType.slice(0, 40),
      params.targetId ?? null,
      params.details ? JSON.stringify(params.details) : null,
    ]
  );
}

/**
 * Returns active custom moderation words stored in MySQL so server move validation
 * immediately honors admin additions/removals without rebuilding.
 */
export async function getActiveCustomModerationWords(): Promise<Set<string>> {
  const pool = getDbPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT word FROM moderation_words WHERE is_active = TRUE`
  );
  const set = new Set<string>();
  for (const r of rows) {
    set.add(String(r.word).toLowerCase());
  }
  return set;
}
