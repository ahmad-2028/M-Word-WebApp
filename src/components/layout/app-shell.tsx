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
              "inline-flex items-center gap-2 rounded-[10px] px-3 py-2 text-sm font-semibold transition-colors duration-150",
              active
                ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                : "text-[var(--text-body)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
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
          "relative inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]",
          pathname.startsWith("/notifications") &&
            "bg-[var(--primary-soft)] text-[var(--primary)]"
        )}
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {unreadNotifications > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-extrabold leading-4 text-white tabular-nums"
          >
            {unreadNotifications > 9 ? "9+" : unreadNotifications}
          </span>
        )}
      </Link>

      <Link
        href="/settings"
        aria-label="Settings"
        className={cn(
          "hidden h-10 w-10 items-center justify-center rounded-[12px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] sm:inline-flex",
          pathname.startsWith("/settings") &&
            "bg-[var(--primary-soft)] text-[var(--primary)]"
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
            "hidden h-10 w-10 items-center justify-center rounded-[12px] border border-transparent text-[var(--text-body)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] lg:inline-flex",
            pathname.startsWith("/admin") &&
              "bg-[var(--primary-soft)] text-[var(--primary)]"
          )}
        >
          <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
        </Link>
      )}

      <span
        className="mx-1 hidden h-6 w-px bg-[var(--border)] sm:inline-block"
        aria-hidden="true"
      />

      {profile ? (
        <Link
          href="/profile"
          className={cn(
            "inline-flex items-center gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 pr-3 text-sm font-semibold text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]",
            pathname.startsWith("/profile") &&
              "border-[var(--primary)]/50 bg-[var(--primary-soft)]/50"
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
            "inline-flex h-10 items-center gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]",
            loading && "opacity-75"
          )}
        >
          <User className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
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
              "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors",
              active ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
            )}
          >
            <span
              className={cn(
                "inline-flex h-7 w-11 items-center justify-center rounded-[10px] transition-colors",
                active && "bg-[var(--primary-soft)]"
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
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md">
        <div
          className={cn(
            "mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-6",
            maxWidthClass
          )}
        >
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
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
          hideMobileNav ? "pb-8" : "pb-24 md:pb-10",
          maxWidthClass
        )}
      >
        {children}
      </main>

      {/* Compact desktop footer */}
      <footer className="hidden border-t border-[var(--border)] bg-[var(--surface)]/50 md:block">
        <div
          className={cn(
            "mx-auto flex w-full flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-[var(--text-muted)]",
            maxWidthClass
          )}
        >
          <p className="font-medium">
            <span className="font-heading font-bold text-[var(--text)]">M-Word</span>{" "}
            — One word leads to another.
          </p>
          <nav aria-label="Footer navigation" className="flex items-center gap-5">
            <Link href="/login" className="hover:text-[var(--text)] transition-colors">
              Sign in
            </Link>
            <Link href="/settings" className="hover:text-[var(--text)] transition-colors">
              Settings
            </Link>
            <Link href="/admin" className="hover:text-[var(--text)] transition-colors">
              Admin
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
