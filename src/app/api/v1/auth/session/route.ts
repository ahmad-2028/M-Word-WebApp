import { NextResponse, type NextRequest } from "next/server";
import { getGoogleConfig } from "@/lib/server/google-oauth";
import { getSessionFromRequest } from "@/lib/server/session";
import type { AuthSessionResponse } from "@/lib/auth-types";

export async function GET(req: NextRequest) {
  const googleConfigured = getGoogleConfig().configured;
  try {
    const session = await getSessionFromRequest(req);
    const payload: AuthSessionResponse = {
      authenticated: Boolean(session),
      googleConfigured,
      profile: session?.profile ?? null,
    };
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      (err as { digest?: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw err;
    }
    console.error("[auth/session] error:", err);
    return NextResponse.json(
      {
        authenticated: false,
        googleConfigured,
        profile: null,
      } satisfies AuthSessionResponse,
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
