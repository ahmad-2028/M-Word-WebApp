import { NextResponse, type NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import {
  finalizeCountdownIfReady,
  getRoomSnapshot,
} from "@/lib/server/rooms";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
    return apiError(400, "INVALID_CODE", "Room code must be 6 letters or numbers.");
  }

  const pool = getDbPool();
  await finalizeCountdownIfReady(pool, cleaned);

  const snapshot = await getRoomSnapshot(pool, cleaned, session.profile.userId);
  if (!snapshot) {
    return apiError(404, "ROOM_NOT_FOUND", "This room does not exist or has expired.");
  }

  return NextResponse.json(
    { room: snapshot, expired: snapshot.status === "closed" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
