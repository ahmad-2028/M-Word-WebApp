"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Compass,
  Gamepad2,
  Home,
  Settings,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Avatar } from "@/components/ui/avatar";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/cn";

const desktopLinks = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/dashboard", label: "Play", Icon: Gamepad2 },
  { href: "/rooms/join", label: "Rooms", Icon: Compass },
  { href: "/friends", label: "Friends", Icon: Users },
];

const mobileLinks = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/dashboard", label: "Play", Icon: Gamepad2 },
  { href: "/rooms/join", label: "Rooms", Icon: Compass },
  { href: "/friends", label: "Friends", Icon: Users },
  { href: "/profile", label: "Profile", Icon: User },
];

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/rooms/join") return pathname.startsWith("/rooms");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function DesktopNavContent({ pathname }: { pathname: string }) {
  return (
    <>
      {desktopLinks.map(({ href, label, Icon }) => {
        const active = pathname ? isActivePath(pathname, href) : false;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-sm font-medium transition-colors duration-150",
              active
                ? "bg-[var(--surface-subtle)] text-[var(--text)] font-semibold"
                : "text-[var(--text-body)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            )}
          >
            <Icon
              className={cn(
                "h-4 w-4",
                active ? "text-[var(--accent-strong)]" : "text-[var(--text-muted)]"
              )}
              aria-hidden="true"
            />
            {label}
          </Link>
        );
      })}
    </>
  );
}

function DesktopNavActive() {
  const pathname = usePathname();
  return <DesktopNavContent pathname={pathname} />;
}

function HeaderActionsContent({ pathname }: { pathname: string }) {
  const { profile, loading, unreadNotifications } = useAuth();
  const isAdmin = profile?.role === "admin";

  return (
    <>
      <Link
        href="/notifications"
        aria-label={
          unreadNotifications > 0
            ? `Notifications (${unreadNotifications} unread)`
            : "Notifications"
        }
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]",
          pathname.startsWith("/notifications") &&
            "bg-[var(--surface-subtle)] text-[var(--text)]"
        )}
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {unreadNotifications > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold leading-4 text-white tabular-nums"
          >
            {unreadNotifications > 9 ? "9+" : unreadNotifications}
          </span>
        )}
      </Link>

      <Link
        href="/settings"
        aria-label="Settings"
        className={cn(
          "hidden h-9 w-9 items-center justify-center rounded-[10px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] sm:inline-flex",
          pathname.startsWith("/settings") &&
            "bg-[var(--surface-subtle)] text-[var(--text)]"
        )}
      >
        <Settings className="h-4.5 w-4.5" aria-hidden="true" />
      </Link>

      {isAdmin && (
        <Link
          href="/admin"
          aria-label="Super Admin Dashboard"
          title="Admin Console"
          className={cn(
            "hidden h-9 w-9 items-center justify-center rounded-[10px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] lg:inline-flex",
            pathname.startsWith("/admin") &&
              "bg-[var(--surface-subtle)] text-[var(--text)]"
          )}
        >
          <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
        </Link>
      )}

      <span
        className="mx-1 hidden h-5 w-px bg-[var(--border)] sm:inline-block"
        aria-hidden="true"
      />

      {profile ? (
        <Link
          href="/profile"
          className={cn(
            "inline-flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 pr-3 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]",
            pathname.startsWith("/profile") && "border-[var(--accent)]"
          )}
        >
          <Avatar
            name={profile.displayName}
            avatarUrl={profile.avatarUrl}
            size="xs"
            status={profile.presenceStatus}
          />
          <span className="hidden max-w-[120px] truncate sm:inline">
            {profile.displayName}
          </span>
        </Link>
      ) : (
        <Link
          href="/login"
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]",
            loading && "opacity-75"
          )}
        >
          <User className="h-4 w-4 text-[var(--accent-strong)]" aria-hidden="true" />
          <span>Sign in</span>
        </Link>
      )}
    </>
  );
}

function HeaderActionsActive() {
  const pathname = usePathname();
  return <HeaderActionsContent pathname={pathname} />;
}

function MobileNavContent({ pathname }: { pathname: string }) {
  return (
    <div className="mx-auto grid max-w-md grid-cols-5">
      {mobileLinks.map(({ href, label, Icon }) => {
        const active = pathname ? isActivePath(pathname, href) : false;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors",
              active ? "text-[var(--text)] font-semibold" : "text-[var(--text-muted)]"
            )}
          >
            <span
              className={cn(
                "inline-flex h-7 w-11 items-center justify-center rounded-[9px] transition-colors",
                active && "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
              )}
            >
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span>{label}</span>
          </Link>
        );
      })}
    </div>
  );
}

function MobileNavActive() {
  const pathname = usePathname();
  return <MobileNavContent pathname={pathname} />;
}

export interface AppShellProps {
  children: ReactNode;
  hideMobileNav?: boolean;
  maxWidthClass?: string;
}

export function AppShell({
  children,
  hideMobileNav = false,
  maxWidthClass = "max-w-6xl",
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Top navigation header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/92 backdrop-blur-md">
        <div
          className={cn(
            "mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-6",
            maxWidthClass
          )}
        >
          <div className="flex items-center gap-7">
            <Link
              href="/"
              className="rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)]"
              aria-label="M-Word Home"
            >
              <BrandLogo size="sm" />
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              <Suspense fallback={<DesktopNavContent pathname="" />}>
                <DesktopNavActive />
              </Suspense>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Suspense fallback={<HeaderActionsContent pathname="" />}>
              <HeaderActionsActive />
            </Suspense>
          </div>
        </div>
      </header>

      {/* Main page content */}
      <main
        id="main-content"
        className={cn(
          "mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-8",
          hideMobileNav ? "pb-8" : "pb-24 md:pb-12",
          maxWidthClass
        )}
      >
        {children}
      </main>

      {/* Clean editorial footer (without Sign in, Settings, or Admin links) */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)]/50 pb-20 md:pb-0">
        <div
          className={cn(
            "mx-auto flex w-full flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-[var(--text-muted)] sm:px-6 md:py-5",
            maxWidthClass
          )}
        >
          <div className="flex items-center gap-3">
            <BrandLogo variant="mark" size="sm" className="scale-90 opacity-90" />
            <p className="leading-snug">
              <span className="font-heading text-sm font-semibold text-[var(--text)]">
                M-Word
              </span>{" "}
              <span className="mx-1.5 text-[var(--border-strong)]">·</span>
              One word leads to another.
            </p>
          </div>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 font-medium"
          >
            <Link
              href="/dashboard"
              className="hidden transition-colors hover:text-[var(--text)] md:inline"
            >
              Play
            </Link>
            <Link
              href="/offline"
              className="hidden transition-colors hover:text-[var(--text)] md:inline"
            >
              Offline &amp; Bot
            </Link>
            <Link
              href="/rooms/join"
              className="hidden transition-colors hover:text-[var(--text)] md:inline"
            >
              Online Rooms
            </Link>
            <Link
              href="/friends"
              className="hidden transition-colors hover:text-[var(--text)] md:inline"
            >
              Friends
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-[var(--text)]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-[var(--text)]">
              Terms of Service
            </Link>
          </nav>
        </div>
      </footer>

      {/* Mobile bottom navigation */}
      {!hideMobileNav && (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
        >
          <Suspense fallback={<MobileNavContent pathname="" />}>
            <MobileNavActive />
          </Suspense>
        </nav>
      )}
    </div>
  );
}
