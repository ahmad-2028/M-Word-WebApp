import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const reportSchema = z
  .object({
    reportedUserId: z.string().uuid("Invalid target user."),
    matchId: z.string().uuid().optional(),
    reason: z.enum([
      "offensive_language",
      "cheating",
      "harassment",
      "impersonation",
      "other",
    ]),
    details: z.string().trim().max(500).optional(),
  })
  .strict();

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid report submission.");
  }

  if (parsed.data.reportedUserId === session.profile.userId) {
    return apiError(400, "SELF_REPORT", "You cannot report yourself.");
  }

  const id = crypto.randomUUID();
  const pool = getDbPool();
  await pool.execute(
    `INSERT INTO user_reports (id, reporter_id, reported_user_id, match_id, reason, details)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      session.profile.userId,
      parsed.data.reportedUserId,
      parsed.data.matchId ?? null,
      parsed.data.reason,
      parsed.data.details || null,
    ]
  );

  return NextResponse.json({ ok: true, reportId: id }, { status: 201 });
}
