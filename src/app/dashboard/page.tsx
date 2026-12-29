import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Compass,
  Flame,
  Globe2,
  Plus,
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
import { LetterTile } from "@/components/ui/letter-tile";

const MODE_CARDS = [
  {
    title: "Play Online",
    description: "Create a private room, join by code, or face players worldwide.",
    href: "/rooms/join",
    cta: "Find a Room",
    Icon: Globe2,
    tile: "O",
    tileVariant: "hero" as const,
    btnVariant: "primary" as const,
  },
  {
    title: "Play With Bot",
    description: "Challenge Easy, Medium, or Hard local bots with zero internet needed.",
    href: "/offline?tab=bot",
    cta: "Start Bot Match",
    Icon: Bot,
    tile: "B",
    tileVariant: "accent" as const,
    btnVariant: "secondary" as const,
  },
  {
    title: "Play Offline",
    description: "Play same-device local multiplayer with pass-the-phone turns — no login required.",
    href: "/offline",
    cta: "Play Offline",
    Icon: WifiOff,
    tile: "W",
    tileVariant: "primary" as const,
    btnVariant: "outline" as const,
  },
];

export default function DashboardPage() {
  return (
    <AppShell>
      <PageHeader
        eyebrow="Game Dashboard"
        title="Ready to chain?"
        description="Choose a mode, jump into a room, or keep your streak warm."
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

      {/* Mode selection grid */}
      <section aria-label="Game modes" className="grid gap-4 md:grid-cols-3">
        {MODE_CARDS.map(({ title, description, href, cta, tile, tileVariant, btnVariant }) => (
          <Card key={title} variant="interactive" className="flex flex-col">
            <div className="mb-4 flex items-center justify-between">
              <LetterTile letter={tile} variant={tileVariant} size="md" />
              <Badge variant={title === "Play Online" ? "blue" : title === "Play With Bot" ? "yellow" : "neutral"}>
                {title === "Play Online" ? "Multiplayer" : title === "Play With Bot" ? "Practice" : "No internet"}
              </Badge>
            </div>
            <h2 className="font-heading text-xl font-extrabold text-[var(--text)]">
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
                className: "mt-5",
              })}
            >
              {cta}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Card>
        ))}
      </section>

      {/* Stats + quick room links */}
      <section className="mt-6 grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Recent Matches</CardTitle>
              <CardDescription>Track wins, words chained, and fastest turns.</CardDescription>
            </div>
            <Link
              href="/match/practice/results"
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              View sample results →
            </Link>
          </CardHeader>

          <EmptyState
            icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
            title="No recent games yet"
            description="Finish a match in any mode and your breakdown will appear right here."
          />
        </Card>

        <div className="space-y-5 lg:col-span-4">
          <Card padding="sm" className="rounded-[16px]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Quick Stats
              </span>
              <Flame className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-[12px] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Played</p>
                <p className="mt-0.5 font-heading text-2xl font-extrabold tabular-nums">0</p>
              </div>
              <div className="rounded-[12px] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Wins</p>
                <p className="mt-0.5 font-heading text-2xl font-extrabold tabular-nums">0</p>
              </div>
            </div>
          </Card>

          <Card padding="sm" className="rounded-[16px]">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text)]">Friends</span>
              <Link
                href="/friends"
                className="text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                Manage
              </Link>
            </div>
            <div className="flex items-center gap-3 rounded-[12px] border border-dashed border-[var(--border-strong)] p-3.5 text-xs text-[var(--text-muted)]">
              <Users className="h-4.5 w-4.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span>Sign in to see online friends and send instant challenges.</span>
            </div>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}
