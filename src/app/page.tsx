import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Globe2,
  Languages,
  Play,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { buttonClassName } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { BrandLogo } from "@/components/ui/brand-logo";
import { HomeProfileBar } from "@/components/auth/home-profile-bar";
import { WordMeaningBn } from "@/components/game/word-meaning-bn";

const HERO_CHAIN = [
  { word: "MATCH", start: "", mid: "MATC", end: "H", player: "Starter" },
  { word: "HERO", start: "H", mid: "ER", end: "O", player: "You" },
  { word: "ORBIT", start: "O", mid: "RBI", end: "T", player: "Bot" },
  { word: "TILE", start: "T", mid: "IL", end: "E", player: "You" },
];

const HIGHLIGHTS = [
  {
    roman: "I",
    title: "Link the final letter",
    description:
      "Every accepted word hands its last letter to the next player before the turn clock runs out.",
    Icon: BookOpen,
  },
  {
    roman: "II",
    title: "Learn বাংলা while you play",
    description:
      "Beneath every word played by you, a friend, or the bot, read its Bengali pronunciation (উচ্চারণ) and meaning (অর্থ).",
    Icon: Languages,
  },
  {
    roman: "III",
    title: "Play anywhere, anytime",
    description:
      "Challenge friends in private rooms, pass one phone offline, or face Easy, Medium, and Hard bots.",
    Icon: Globe2,
  },
];

export default function HomePage() {
  return (
    <AppShell>
      {/* Editorial Hero Section */}
      <section className="relative overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        {/* Subtle brass top hairline accent */}
        <div
          className="h-[3px] w-full bg-gradient-to-r from-[var(--accent)]/70 via-[var(--accent)] to-[var(--accent)]/25"
          aria-hidden="true"
        />

        <div className="grid items-center gap-10 p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-12">
          {/* Left column: typography & primary actions */}
          <div className="lg:col-span-7">
            <p className="mb-4 inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] uppercase text-[var(--accent-strong)]">
              <span className="h-px w-6 bg-[var(--accent)]" aria-hidden="true" />
              English Word-Chain Game
            </p>

            <h1 className="font-heading text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--text)] sm:text-5xl lg:text-[56px]">
              One word leads{" "}
              <em className="font-heading font-normal italic text-[var(--accent-strong)]">
                to another.
              </em>
            </h1>

            <p className="mt-5 max-w-[54ch] text-[15px] leading-relaxed text-[var(--text-body)] sm:text-base">
              A sharp, unhurried duel of English vocabulary. Keep the chain alive
              with your opponent&apos;s final letter — and pick up every new
              word&apos;s <span className="font-bengali font-medium text-[var(--text)]" lang="bn">বাংলা উচ্চারণ ও অর্থ</span> right as it hits the board.
            </p>

            {/* Primary play actions */}
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link
                href="/rooms/join"
                className={buttonClassName({ variant: "primary", size: "lg" })}
              >
                <Globe2 className="h-4.5 w-4.5" aria-hidden="true" />
                Play Online
              </Link>
              <Link
                href="/offline?tab=bot"
                className={buttonClassName({ variant: "accent", size: "lg" })}
              >
                <Bot className="h-4.5 w-4.5" aria-hidden="true" />
                Play With Bot
              </Link>
              <Link
                href="/offline"
                className={buttonClassName({ variant: "outline", size: "lg" })}
              >
                <WifiOff className="h-4.5 w-4.5" aria-hidden="true" />
                Offline Match
              </Link>
            </div>

            <HomeProfileBar />
          </div>

          {/* Right column: Word-chain specimen ledger with Bengali learning hints */}
          <div className="lg:col-span-5">
            <div
              className="rounded-[14px] border border-[var(--border-strong)]/80 bg-[var(--bg)] bg-tile-grid p-4 sm:p-5"
              aria-label="Example word chain: Match, Hero, Orbit, Tile with Bengali meanings"
            >
              <div className="mb-3.5 flex items-center justify-between border-b border-[var(--border)] pb-3">
                <BrandLogo size="sm" />
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  Live Chain Example
                </span>
              </div>

              <ol className="space-y-2.5">
                {HERO_CHAIN.map((item, idx) => (
                  <li
                    key={item.word}
                    className="flex items-start justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-[0_1px_2px_rgba(30,36,40,0.03)]"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-[var(--surface-subtle)] text-[11px] font-bold tabular-nums text-[var(--text-muted)]">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <span className="font-heading text-lg font-semibold leading-tight tracking-[0.04em] uppercase text-[var(--text)]">
                          {item.start && (
                            <span className="text-[var(--text-muted)]">{item.start}</span>
                          )}
                          <span>{item.mid}</span>
                          <span className="ml-0.5 inline-block rounded-[4px] bg-[var(--accent-soft)] px-1 text-[var(--accent-strong)]">
                            {item.end}
                          </span>
                        </span>
                        <WordMeaningBn
                          word={item.word}
                          variant="inline"
                          localOnly
                          className="mt-0.5"
                        />
                      </div>
                    </div>
                    <span className="mt-0.5 shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                      {item.player}
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-3.5 flex items-center justify-between rounded-[10px] border border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/55 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[var(--text)]">
                  Next word must start with
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-[7px] bg-[var(--primary)] font-heading text-base font-bold text-[var(--primary-ink)]">
                  E
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial 3-column feature strip — restrained, no SaaS box soup */}
      <section
        aria-label="Why M-Word"
        className="mt-8 grid divide-y divide-[var(--border)] rounded-[14px] border border-[var(--border)] bg-[var(--surface)] sm:mt-10 md:grid-cols-3 md:divide-x md:divide-y-0"
      >
        {HIGHLIGHTS.map(({ roman, title, description, Icon }) => (
          <div key={roman} className="flex flex-col gap-2.5 p-6">
            <div className="flex items-center justify-between">
              <span className="font-heading text-sm font-semibold italic text-[var(--accent-strong)]">
                {roman}.
              </span>
              <Icon className="h-4.5 w-4.5 text-[var(--text-muted)]" aria-hidden="true" />
            </div>
            <h2 className="font-heading text-lg font-semibold text-[var(--text)]">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              {description}
            </p>
          </div>
        ))}
      </section>

      {/* Friends & Quick Start */}
      <section className="mt-8 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Play With Friends</CardTitle>
              <CardDescription>
                Create a private room code or challenge someone online.
              </CardDescription>
            </div>
            <Link
              href="/friends"
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              Friends
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="Start a private word duel"
            description="Sign in with Google to add friends by UID, see who is online, and send instant room invites."
            action={
              <Link
                href="/rooms/create"
                className={buttonClassName({ variant: "secondary", size: "sm" })}
              >
                Create Invite Room
              </Link>
            }
          />
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Solo &amp; Practice</CardTitle>
              <CardDescription>
                Sharp vocabulary practice with instant Bengali word notes.
              </CardDescription>
            </div>
            <Link
              href="/dashboard"
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              All Modes
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="Ready for your first chain?"
            description="Challenge Easy, Medium, or Hard bots offline — no sign-in or internet needed."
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
    </AppShell>
  );
}
