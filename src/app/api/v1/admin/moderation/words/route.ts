import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getOffensiveWordList, normalizeForOffensiveCheck } from "@/core/game-engine";
import { getDbPool } from "@/lib/server/db";
import { recordAdminAudit, requireAdmin } from "@/lib/server/admin";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const addWordSchema = z
  .object({
    word: z
      .string()
      .trim()
      .min(2, "Term must be at least 2 characters.")
      .max(48, "Term must be 48 characters or fewer."),
    category: z.enum(["offensive", "adult", "abusive", "custom"]).default("offensive"),
  })
  .strict();

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const pool = getDbPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT mw.word, mw.category, mw.is_active, mw.created_at,
            p.display_name AS added_by_name
     FROM moderation_words mw
     LEFT JOIN profiles p ON p.user_id = mw.added_by
     WHERE mw.is_active = TRUE
     ORDER BY mw.created_at DESC`
  );

  return NextResponse.json(
    {
      customWords: rows.map((r) => ({
        word: r.word,
        category: r.category,
        addedByName: r.added_by_name ?? "Admin",
        createdAt: new Date(r.created_at).toISOString(),
      })),
      builtInCount: getOffensiveWordList().length,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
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

  const parsed = addWordSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid moderation term.", parsed.error.flatten());
  }

  const normalized = normalizeForOffensiveCheck(parsed.data.word);
  if (normalized.length < 2) {
    return apiError(400, "INVALID_TERM", "Term must contain at least 2 English letters.");
  }

  const pool = getDbPool();
  await pool.execute(
    `INSERT INTO moderation_words (word, category, is_active, added_by)
     VALUES (?, ?, TRUE, ?)
     ON DUPLICATE KEY UPDATE category = VALUES(category), is_active = TRUE, added_by = VALUES(added_by)`,
    [normalized, parsed.data.category, auth.session.profile.userId]
  );

  await recordAdminAudit({
    adminId: auth.session.profile.userId,
    action: "moderation_word_added",
    targetType: "moderation_word",
    targetId: normalized,
    details: { category: parsed.data.category },
  });

  return NextResponse.json(
    { ok: true, word: normalized, category: parsed.data.category },
    { status: 201 }
  );
}
