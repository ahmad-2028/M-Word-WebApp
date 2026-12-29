import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const markReadSchema = z
  .object({
    all: z.boolean().optional(),
    ids: z.array(z.string().uuid()).max(50).optional(),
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

  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid notification read request.");
  }

  const pool = getDbPool();
  const userId = session.profile.userId;

  if (parsed.data.all) {
    await pool.execute(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW(3)
       WHERE user_id = ? AND is_read = FALSE`,
      [userId]
    );
  } else if (parsed.data.ids && parsed.data.ids.length > 0) {
    const placeholders = parsed.data.ids.map(() => "?").join(", ");
    await pool.execute(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW(3)
       WHERE user_id = ? AND id IN (${placeholders})`,
      [userId, ...parsed.data.ids]
    );
  }

  return NextResponse.json({ ok: true });
}
