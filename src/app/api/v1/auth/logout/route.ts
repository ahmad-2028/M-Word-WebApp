import { NextResponse, type NextRequest } from "next/server";
import {
  clearSessionCookie,
  getSessionFromRequest,
  revokeSession,
} from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site logout request rejected.");
  }

  try {
    const session = await getSessionFromRequest(req);
    if (session) {
      await revokeSession(session.sessionId, session.profile.userId);
    }

    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    console.error("[auth/logout] error:", err);
    const res = NextResponse.json({ ok: false }, { status: 500 });
    clearSessionCookie(res);
    return res;
  }
}
