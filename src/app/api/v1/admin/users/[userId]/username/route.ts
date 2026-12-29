import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool, isDuplicateEntryError } from "@/lib/server/db";
import { recordAdminAudit, requireAdmin } from "@/lib/server/admin";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

const changeUsernameSchema = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_]{3,24}$/,
        "Username must be 3–24 characters using lowercase letters, numbers, or underscores."
      ),
  })
  .strict();

/**
 * Super Admin ONLY endpoint to change ANY user's or admin's username.
 * Regular users and Super Admins cannot change usernames via /api/v1/profile/me.
 */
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
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = changeUsernameSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "INVALID_USERNAME",
      parsed.error.issues[0]?.message || "Invalid username format."
    );
  }

  const newUsername = parsed.data.username;
  const pool = getDbPool();

  const [targetRows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id, u.role, p.uid, p.username, p.display_name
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
  if (target.username === newUsername) {
    return NextResponse.json({
      ok: true,
      userId,
      username: newUsername,
    });
  }

  try {
    await pool.execute(
      `UPDATE profiles SET username = ? WHERE user_id = ?`,
      [newUsername, userId]
    );
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      return apiError(409, "USERNAME_TAKEN", `Username "@${newUsername}" is already in use.`);
    }
    throw err;
  }

  await recordAdminAudit({
    adminId: auth.session.profile.userId,
    action: "username_changed",
    targetType: target.role === "admin" ? "admin" : "user",
    targetId: userId,
    details: {
      uid: target.uid,
      displayName: target.display_name,
      previousUsername: target.username,
      newUsername,
    },
  });

  return NextResponse.json({
    ok: true,
    userId,
    username: newUsername,
  });
}
