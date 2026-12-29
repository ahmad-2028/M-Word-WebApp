import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Compass,
  Flame,
  Globe2,
  Languages,
  Plus,
  Sparkles,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";

const MODE_CARDS = [
  {
    title: "Play Online",
    badge: "Multiplayer",
    badgeVariant: "blue" as const,
    description:
      "Create a private room, join by 6-letter code, or match with players worldwide.",
    href: "/rooms/join",
    cta: "Find a Room",
    Icon: Globe2,
    iconWrap:
      "bg-[var(--primary)] text-[var(--primary-ink)] border border-[var(--accent)]/40",
    btnVariant: "primary" as const,
  },
  {
    title: "Play With Bot",
    badge: "Solo Practice",
    badgeVariant: "yellow" as const,
    description:
      "Challenge Easy, Medium, or Hard bots with Bengali pronunciation & meaning under every word.",
    href: "/offline?tab=bot",
    cta: "Start Bot Match",
    Icon: Bot,
    iconWrap:
      "bg-[var(--accent)] text-[var(--accent-ink)] border border-black/5",
    btnVariant: "accent" as const,
  },
  {
    title: "Play Offline",
    badge: "No Internet",
    badgeVariant: "neutral" as const,
    description:
      "Same-device pass-the-phone multiplayer for 2–6 players — zero login required.",
    href: "/offline",
    cta: "Play Offline",
    Icon: WifiOff,
    iconWrap:
      "bg-[var(--surface-subtle)] text-[var(--text)] border border-[var(--border-strong)]",
    btnVariant: "outline" as const,
  },
];

export default function DashboardPage() {
  return (
    <AppShell>
      <PageHeader
        eyebrow="Game Dashboard"
        title="Ready to chain?"
        description="Choose a mode, jump into a room, or sharpen your English vocabulary with Bengali hints."
        actions={
          <>
            <Link
              href="/rooms/join"
              className={buttonClassName({ variant: "outline", size: "md" })}
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Join Code
            </Link>
            <Link
              href="/rooms/create"
              className={buttonClassName({ variant: "primary", size: "md" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Room
            </Link>
          </>
        }
      />

      {/* Mode selection grid with crisp custom icon medallions */}
      <section aria-label="Game modes" className="grid gap-4 md:grid-cols-3">
        {MODE_CARDS.map(
          ({
            title,
            badge,
            badgeVariant,
            description,
            href,
            cta,
            Icon,
            iconWrap,
            btnVariant,
          }) => (
            <Card key={title} variant="interactive" className="flex flex-col">
              <div className="mb-5 flex items-center justify-between gap-3">
                <span
                  className={cn(
                    "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] shadow-xs",
                    iconWrap
                  )}
                >
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <Badge variant={badgeVariant}>{badge}</Badge>
              </div>
              <h2 className="font-heading text-xl font-semibold text-[var(--text)]">
                {title}
              </h2>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[var(--text-muted)]">
                {description}
              </p>
              <Link
                href={href}
                className={buttonClassName({
                  variant: btnVariant,
                  size: "md",
                  fullWidth: true,
                  className: "mt-6",
                })}
              >
                {cta}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Card>
          )
        )}
      </section>

      {/* Bilingual learning note strip */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--accent)]/35 bg-[var(--accent-soft)]/55 px-4 py-3 text-sm">
        <div className="flex items-center gap-2.5 text-[var(--text)]">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent)]/25 text-[var(--accent-strong)]">
            <Languages className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="leading-snug">
            <strong className="font-semibold">Learn as you play:</strong>{" "}
            <span className="text-[var(--text-body)]">
              Every word played shows its{" "}
              <span className="font-bengali font-medium text-[var(--text)]" lang="bn">
                বাংলা উচ্চারণ ও অর্থ
              </span>{" "}
              right beneath it.
            </span>
          </p>
        </div>
        <Link
          href="/offline?tab=bot"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-strong)] hover:underline"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Try a quick bot round
        </Link>
      </div>

      {/* Stats + quick links */}
      <section className="mt-6 grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Recent Matches</CardTitle>
              <CardDescription>
                Track wins, words chained, and fastest turns.
              </CardDescription>
            </div>
            <Link
              href="/offline"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-strong)] hover:underline"
            >
              Local history
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="No recent games yet"
            description="Finish a match in any mode and your breakdown will appear right here."
          />
        </Card>

        <div className="space-y-5 lg:col-span-4">
          <Card padding="sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Quick Stats
              </span>
              <Flame className="h-4 w-4 text-[var(--accent-strong)]" aria-hidden="true" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Played</p>
                <p className="mt-0.5 font-heading text-2xl font-semibold tabular-nums">
                  0
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Wins</p>
                <p className="mt-0.5 font-heading text-2xl font-semibold tabular-nums">
                  0
                </p>
              </div>
            </div>
          </Card>

          <Card padding="sm">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-heading text-base font-semibold text-[var(--text)]">
                Friends
              </span>
              <Link
                href="/friends"
                className="text-xs font-semibold text-[var(--accent-strong)] hover:underline"
              >
                Manage
              </Link>
            </div>
            <div className="flex items-center gap-3 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg)]/60 p-3.5 text-xs text-[var(--text-muted)]">
              <Users
                className="h-4.5 w-4.5 shrink-0 text-[var(--accent-strong)]"
                aria-hidden="true"
              />
              <span>Sign in to see online friends and send instant challenges.</span>
            </div>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}
