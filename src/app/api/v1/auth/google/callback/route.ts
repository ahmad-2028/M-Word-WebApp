import { NextResponse, type NextRequest } from "next/server";
import {
  consumeOAuthState,
  exchangeGoogleCode,
  upsertGoogleUser,
} from "@/lib/server/google-oauth";
import { attachSessionCookie, createSession } from "@/lib/server/session";
import { getAppOrigin } from "@/lib/server/security";

function redirectWithError(code: string) {
  const url = new URL("/login", getAppOrigin());
  url.searchParams.set("error", code);
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest) {
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithError(oauthError === "access_denied" ? "access_denied" : "oauth_failed");
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state) {
    return redirectWithError("invalid_callback");
  }

  try {
    const consumed = await consumeOAuthState(state);
    if (!consumed) {
      return redirectWithError("state_expired");
    }

    const googleProfile = await exchangeGoogleCode({
      code,
      codeVerifier: consumed.codeVerifier,
    });

    const { userId } = await upsertGoogleUser(googleProfile);
    const session = await createSession({
      userId,
      clientType: "web",
      userAgent: req.headers.get("user-agent"),
    });

    const target = new URL(consumed.nextPath, getAppOrigin());
    const res = NextResponse.redirect(target);
    attachSessionCookie(res, session.rawToken, session.expiresAt);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message === "ACCOUNT_DISABLED") return redirectWithError("account_disabled");
    if (message === "EMAIL_NOT_VERIFIED") return redirectWithError("email_not_verified");
    if (message === "GOOGLE_AUTH_NOT_CONFIGURED") return redirectWithError("google_not_configured");
    console.error("[auth/google/callback] error:", err);
    return redirectWithError("oauth_failed");
  }
}
