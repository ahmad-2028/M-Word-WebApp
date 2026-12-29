import { NextResponse, type NextRequest } from "next/server";
import {
  createGoogleAuthorizationUrl,
  getGoogleConfig,
} from "@/lib/server/google-oauth";
import { getAppOrigin, sanitizeNextPath } from "@/lib/server/security";

export async function GET(req: NextRequest) {
  const nextPath = sanitizeNextPath(req.nextUrl.searchParams.get("next"));
  const origin = getAppOrigin();

  if (!getGoogleConfig().configured) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "google_not_configured");
    loginUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const authUrl = await createGoogleAuthorizationUrl(nextPath);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[auth/google/start] failed:", err);
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "oauth_init_failed");
    return NextResponse.redirect(loginUrl);
  }
}
