import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import {
  apiError,
  updateProfileSchema,
  verifyCsrfOrigin,
} from "@/lib/server/security";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to view your profile.");
  }

  return NextResponse.json(
    { profile: session.profile },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to update your profile.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  // Strict schema rejects client attempts to send role, uid, userId, email, scores, etc.
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_FAILED",
      "Invalid profile update payload.",
      parsed.error.flatten()
    );
  }

  const data = parsed.data;
  const sets: string[] = [];
  const values: (string | number | null)[] = [];

  if (data.displayName !== undefined) {
    sets.push("display_name = ?");
    values.push(data.displayName);
  }
  if (data.avatarUrl !== undefined) {
    sets.push("avatar_url = ?");
    values.push(data.avatarUrl === "" ? null : data.avatarUrl);
  }
  if (data.privacy?.showOnlineStatus !== undefined) {
    sets.push("show_online_status = ?");
    values.push(data.privacy.showOnlineStatus ? 1 : 0);
  }
  if (data.privacy?.showMatchStats !== undefined) {
    sets.push("show_match_stats = ?");
    values.push(data.privacy.showMatchStats ? 1 : 0);
  }
  if (data.privacy?.allowFriendRequests !== undefined) {
    sets.push("allow_friend_requests = ?");
    values.push(data.privacy.allowFriendRequests ? 1 : 0);
  }
  if (data.privacy?.allowRoomInvites !== undefined) {
    sets.push("allow_room_invites = ?");
    values.push(data.privacy.allowRoomInvites ? 1 : 0);
  }
  if (data.notifications?.friendRequests !== undefined) {
    sets.push("notify_friend_requests = ?");
    values.push(data.notifications.friendRequests ? 1 : 0);
  }
  if (data.notifications?.gameInvites !== undefined) {
    sets.push("notify_game_invites = ?");
    values.push(data.notifications.gameInvites ? 1 : 0);
  }
  if (data.notifications?.system !== undefined) {
    sets.push("notify_system = ?");
    values.push(data.notifications.system ? 1 : 0);
  }

  if (sets.length === 0) {
    return NextResponse.json({ profile: session.profile });
  }

  const pool = getDbPool();
  // Always scoped to session.profile.userId — never trusts any client-supplied user ID.
  values.push(session.profile.userId);
  await pool.execute(
    `UPDATE profiles SET ${sets.join(", ")} WHERE user_id = ?`,
    values
  );

  const refreshed = await getSessionFromRequest(req);
  return NextResponse.json(
    { profile: refreshed?.profile ?? session.profile },
    { headers: { "Cache-Control": "no-store" } }
  );
}
