import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import {
  getMatchSnapshot,
  resolveExpiredTurnIfNeeded,
} from "@/lib/server/matches";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { id } = await context.params;
  const pool = getDbPool();
  await resolveExpiredTurnIfNeeded(pool, id);

  const snapshot = await getMatchSnapshot(pool, id, session.profile.userId);
  if (!snapshot) {
    return apiError(404, "MATCH_NOT_FOUND", "Match not found or access denied.");
  }

  return NextResponse.json(
    { match: snapshot },
    { headers: { "Cache-Control": "no-store" } }
  );
}
