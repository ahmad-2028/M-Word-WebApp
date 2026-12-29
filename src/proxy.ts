import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || "mw_session";

function isProtectedPath(pathname: string): boolean {
  if (
    pathname === "/profile" ||
    pathname.startsWith("/profile/") ||
    pathname === "/friends" ||
    pathname.startsWith("/friends/") ||
    pathname === "/notifications" ||
    pathname.startsWith("/notifications/") ||
    pathname === "/rooms" ||
    pathname.startsWith("/rooms/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  ) {
    return true;
  }

  // Online matches require Google auth; offline/bot practice stays open.
  if (pathname.startsWith("/match/")) {
    const segment = pathname.split("/")[2] ?? "";
    if (segment && segment !== "practice") {
      return true;
    }
  }

  return false;
}

/**
 * Next.js 16 Proxy: fast optimistic cookie check for authenticated routes.
 * Full session validation and RBAC always run server-side against MySQL.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!hasCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/profile/:path*",
    "/friends/:path*",
    "/notifications/:path*",
    "/rooms/:path*",
    "/match/:path*",
    "/admin/:path*",
  ],
};
