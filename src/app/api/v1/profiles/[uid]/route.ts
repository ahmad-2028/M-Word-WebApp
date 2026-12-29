import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { apiError } from "@/lib/server/security";
import type { AccountStatus, PresenceStatus, PublicProfile } from "@/lib/auth-types";

interface PublicProfileRow extends RowDataPacket {
  user_id: string;
  uid: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  presence_status: PresenceStatus;
  total_matches: number | null;
  total_wins: number | null;
  total_losses: number | null;
  total_draws: number | null;
  highest_score: number | null;
  account_status: AccountStatus;
  created_at: Date;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ uid: string }> }
) {
  const { uid } = await context.params;
  if (!/^\d{6}$/.test(uid)) {
    return apiError(400, "INVALID_UID", "UID must be exactly 6 numeric digits.");
  }

  const pool = getDbPool();
  // Uses public_profiles view: never returns email, role, or private toggles.
  const [rows] = await pool.execute<PublicProfileRow[]>(
    `SELECT
      user_id, uid, username, display_name, avatar_url, presence_status,
      total_matches, total_wins, total_losses, total_draws, highest_score,
      account_status, created_at
    FROM public_profiles
    WHERE uid = ?
    LIMIT 1`,
    [uid]
  );

  if (rows.length === 0) {
    return apiError(404, "PROFILE_NOT_FOUND", "No active player found with that UID.");
  }

  const r = rows[0];
  const profile: PublicProfile = {
    userId: r.user_id,
    uid: r.uid,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    presenceStatus: r.presence_status,
    accountStatus: r.account_status,
    createdAt: new Date(r.created_at).toISOString(),
    stats:
      r.total_matches === null
        ? null
        : {
            totalMatches: Number(r.total_matches),
            totalWins: Number(r.total_wins ?? 0),
            totalLosses: Number(r.total_losses ?? 0),
            totalDraws: Number(r.total_draws ?? 0),
            highestScore: Number(r.highest_score ?? 0),
          },
  };

  return NextResponse.json(
    { profile },
    { headers: { "Cache-Control": "no-store" } }
  );
}
