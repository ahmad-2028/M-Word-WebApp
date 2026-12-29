import Link from "next/link";
import {
  Bot,
  Clock,
  Globe2,
  Play,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { buttonClassName } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { BrandLogo } from "@/components/ui/brand-logo";
import { PreviewBanner } from "@/components/ui/preview-banner";
import { HomeProfileBar } from "@/components/auth/home-profile-bar";

const HERO_CHAIN = [
  { word: "MATCH", start: "", mid: "MATC", end: "H" },
  { word: "HERO", start: "H", mid: "ER", end: "O" },
  { word: "ORBIT", start: "O", mid: "RBI", end: "T" },
  { word: "TILE", start: "T", mid: "IL", end: "E" },
];

export default function HomePage() {
  return (
    <AppShell>
      {/* Hero section — tactile editorial word-game feel */}
      <section className="relative overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--surface)] bg-tile-grid p-6 shadow-[var(--shadow-card)] sm:p-9 lg:p-11">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <Badge variant="blue">English Word-Chain Game</Badge>
              <Badge variant="yellow">Online &amp; Offline</Badge>
            </div>

            <h1 className="font-heading text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-[var(--text)] sm:text-5xl">
              One word leads{" "}
              <span className="text-[var(--primary)]">to another.</span>
            </h1>

            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--text-body)] sm:text-base">
              Keep the chain alive before the clock runs out. Start your next word
              with the last letter of your opponent&apos;s word — play friends online,
              challenge the bot, or practice offline anywhere.
            </p>

            {/* Primary play modes */}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link
                href="/rooms/join"
                className={buttonClassName({ variant: "primary", size: "lg" })}
              >
                <Globe2 className="h-4.5 w-4.5" aria-hidden="true" />
                Play Online
              </Link>
              <Link
                href="/offline"
                className={buttonClassName({ variant: "outline", size: "lg" })}
              >
                <WifiOff className="h-4.5 w-4.5" aria-hidden="true" />
                Play Offline
              </Link>
              <Link
                href="/offline?tab=bot"
                className={buttonClassName({ variant: "secondary", size: "lg" })}
              >
                <Bot className="h-4.5 w-4.5" aria-hidden="true" />
                Play With Bot
              </Link>
            </div>

            <HomeProfileBar />
          </div>

          {/* Illustrative word-chain showcase card */}
          <div className="lg:col-span-5">
            <div
              className="rounded-[16px] border border-[var(--border)] bg-[var(--bg)] p-4 sm:p-5"
              aria-label="Example word chain: Match, Hero, Orbit, Tile"
            >
              <div className="mb-3.5 flex items-center justify-between">
                <BrandLogo size="sm" />
                <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  How it chains
                </span>
              </div>

              <ol className="space-y-2.5">
                {HERO_CHAIN.map((item, idx) => (
                  <li
                    key={item.word}
                    className="flex items-center justify-between rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-[0_1px_2px_rgba(29,39,53,0.03)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] bg-[var(--surface-subtle)] text-xs font-bold tabular-nums text-[var(--text-muted)]">
                        {idx + 1}
                      </span>
                      <span className="font-heading text-lg font-extrabold tracking-[0.06em] uppercase text-[var(--text)]">
                        {item.start && (
                          <span className="inline-block rounded-[6px] bg-[var(--primary-soft)] px-1 text-[var(--primary)]">
                            {item.start}
                          </span>
                        )}
                        <span>{item.mid}</span>
                        <span className="inline-block rounded-[6px] bg-[var(--accent-soft)] px-1 text-[var(--accent-ink)] dark:text-[var(--accent)]">
                          {item.end}
                        </span>
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      Next: <strong className="text-[var(--primary)]">{item.end}</strong>
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-3.5 flex items-center justify-between rounded-[12px] border border-dashed border-[var(--primary)]/40 bg-[var(--primary-soft)]/60 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[var(--primary)]">
                  Your turn starts with
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] bg-[var(--primary)] font-heading text-base font-extrabold text-white">
                  E
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Simple stats strip */}
      <section aria-label="Player statistics" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: "Matches Played", value: "0", hint: "No matches recorded yet" },
          { label: "Wins", value: "0", hint: "Play your first game" },
          { label: "Win Rate", value: "—", hint: "Tracked after 1 match" },
          { label: "Best Streak", value: "0", hint: "Longest valid word chain" },
        ].map((stat) => (
          <Card key={stat.label} padding="sm" className="rounded-[14px]">
            <p className="text-xs font-semibold text-[var(--text-muted)]">
              {stat.label}
            </p>
            <p className="mt-1 font-heading text-2xl font-extrabold tabular-nums text-[var(--text)]">
              {stat.value}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{stat.hint}</p>
          </Card>
        ))}
      </section>

      {/* Two-column Friends & Recent Matches */}
      <section className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Friends</CardTitle>
              <CardDescription>Challenge friends or see who is online.</CardDescription>
            </div>
            <Link
              href="/friends"
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              View all
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No friends connected yet"
            description="Sign in with Google once accounts go live to add friends and send direct room invites."
            action={
              <Link
                href="/rooms/create"
                className={buttonClassName({ variant: "secondary", size: "sm" })}
              >
                Create invite room
              </Link>
            }
          />
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent Matches</CardTitle>
              <CardDescription>Your latest word-chain battles and scores.</CardDescription>
            </div>
            <Link
              href="/dashboard"
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              Dashboard
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="Ready for your first chain?"
            description="Complete a practice round or multiplayer match and your results will appear here."
            action={
              <Link
                href="/offline?tab=bot"
                className={buttonClassName({ variant: "primary", size: "sm" })}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Bot Match
              </Link>
            }
          />
        </Card>
      </section>

      <PreviewBanner
        className="mt-6"
        message="Phase 1 UI is live. Dictionary validation, Google OAuth, and real-time multiplayer backend connect in Phases 2–4."
        actionHref="/match/practice?mode=bot"
        actionLabel="Try active gameplay UI →"
      />
    </AppShell>
  );
}
