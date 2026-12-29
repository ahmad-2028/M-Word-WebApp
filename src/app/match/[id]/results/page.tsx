"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Award,
  Home,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trophy,
} from "lucide-react";
import { REMOVED_WORD_LABEL } from "@/core/game-engine";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClassName } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { WordMeaningBn } from "@/components/game/word-meaning-bn";
import { cn } from "@/lib/cn";

interface OnlineResultData {
  id: string;
  roomCode: string;
  wordTarget: number;
  successfulWordCount: number;
  isDraw: boolean;
  winnerId: string | null;
  rankings: {
    userId: string;
    displayName: string;
    finalRank: number;
    score: number;
    validWords: number;
    invalidPenalties: number;
    offensivePenalties: number;
    timeouts: number;
    result: "win" | "loss" | "draw";
  }[];
  moves: {
    id: string;
    turnSeq: number;
    authorName: string;
    displayWord: string;
    isValid: boolean;
    isOffensive: boolean;
    scoreDelta: number;
  }[];
}

function fmt(val: number): string {
  const r = Math.round(val * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function MatchResultsInner() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const { notify } = useToast();
  const { profile } = useAuth();

  const matchId = params?.id ?? "practice";
  const isOnline = matchId !== "practice" && search.get("mode") === "online";

  const [onlineData, setOnlineData] = useState<OnlineResultData | null>(null);
  const [loadingOnline, setLoadingOnline] = useState(isOnline);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    fetch(`/api/v1/matches/${matchId}`, {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const json = (await res.json()) as { match?: OnlineResultData };
        if (active && json.match) setOnlineData(json.match);
      })
      .finally(() => {
        if (active) setLoadingOnline(false);
      });
    return () => {
      active = false;
    };
  }, [isOnline, matchId]);

  const handleShare = async (summary: string) => {
    try {
      await navigator.clipboard.writeText(summary);
      notify({ title: "Match summary copied", description: summary, tone: "success" });
    } catch {
      notify({ title: "Could not copy summary", tone: "warning" });
    }
  };

  if (loadingOnline) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <div className="h-72 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </AppShell>
    );
  }

  if (isOnline && onlineData) {
    const myRank = onlineData.rankings.find((r) => r.userId === profile?.userId);
    const outcome = onlineData.isDraw ? "draw" : myRank?.result ?? "loss";

    return (
      <AppShell maxWidthClass="max-w-3xl">
        <Card padding="lg" className="mb-6 bg-tile-grid text-center">
          <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-[16px] bg-[var(--accent)] text-[var(--accent-ink)]">
            <Trophy className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="mb-2 flex justify-center">
            <Badge variant={outcome === "win" ? "green" : outcome === "draw" ? "yellow" : "red"}>
              {outcome === "win" ? "Victory" : outcome === "draw" ? "Draw" : "Finished"}
            </Badge>
          </div>
          <h1 className="font-heading text-3xl font-extrabold text-[var(--text)]">
            {onlineData.isDraw ? "It's a Draw!" : outcome === "win" ? "You won the chain!" : "Match Complete"}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
            Target reached: {onlineData.successfulWordCount}/{onlineData.wordTarget} accepted words.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link href="/rooms/join" className={buttonClassName({ variant: "primary", size: "lg" })}>
              <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
              Play Another Match
            </Link>
            <Button
              variant="outline"
              size="lg"
              onClick={() =>
                void handleShare(
                  `M-Word Room ${onlineData.roomCode} — ${onlineData.successfulWordCount} valid words chained.`
                )
              }
              leftIcon={<Share2 className="h-4.5 w-4.5" aria-hidden="true" />}
            >
              Share
            </Button>
            <Link href="/" className={buttonClassName({ variant: "ghost", size: "lg" })}>
              <Home className="h-4.5 w-4.5" aria-hidden="true" />
              Home
            </Link>
          </div>
        </Card>

        <Card className="mb-5">
          <CardHeader>
            <div>
              <CardTitle>Final Standings</CardTitle>
              <CardDescription>
                Ranked server-side by score → valid words → fewest offensive penalties → fewest mistakes.
              </CardDescription>
            </div>
          </CardHeader>
          <ul className="space-y-2.5">
            {onlineData.rankings.map((p) => (
              <li
                key={p.userId}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-[14px] border px-4 py-3.5",
                  p.finalRank === 1
                    ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/50"
                    : "border-[var(--border)] bg-[var(--bg)]"
                )}
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold tabular-nums">
                    #{p.finalRank}
                  </span>
                  <Avatar name={p.displayName} size="sm" />
                  <div>
                    <p className="text-sm font-bold text-[var(--text)]">
                      {p.displayName} {p.userId === profile?.userId ? "(You)" : ""}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {p.validWords} valid · {p.invalidPenalties} invalid · {p.timeouts} timeout
                      {p.offensivePenalties > 0 ? ` · ${p.offensivePenalties} offensive` : ""}
                    </p>
                  </div>
                </div>
                <span className={cn("font-heading text-2xl font-extrabold tabular-nums", p.score < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
                  {fmt(p.score)}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle className="mb-3 text-base">Move Log</CardTitle>
          <div className="flex flex-wrap gap-2">
            {onlineData.moves.map((mv) => (
              <span
                key={mv.id}
                className={cn(
                  "inline-flex flex-col rounded-[10px] border px-3 py-2 text-xs",
                  mv.isOffensive
                    ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
                    : mv.isValid
                      ? "border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                      : "border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 text-[var(--accent-strong)]"
                )}
              >
                <span className="inline-flex items-center gap-1.5 font-bold">
                  {mv.isOffensive && <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span className={mv.isValid ? "uppercase" : ""}>
                    {mv.isOffensive ? REMOVED_WORD_LABEL : mv.displayWord}
                  </span>
                  <span className="tabular-nums opacity-75">
                    {mv.scoreDelta > 0 ? `+${fmt(mv.scoreDelta)}` : fmt(mv.scoreDelta)}
                  </span>
                </span>
                {mv.isValid && !mv.isOffensive && (
                  <WordMeaningBn word={mv.displayWord} variant="inline" className="mt-0.5" />
                )}
              </span>
            ))}
          </div>
        </Card>
      </AppShell>
    );
  }

  // Offline / Practice results
  const mode = search.get("mode") ?? "bot";
  const you = Number(search.get("you") ?? "0");
  const opp = Number(search.get("opp") ?? "0");
  const oppName = search.get("oppName") ?? "M-Word Bot";
  const outcome = search.get("outcome") ?? (you > opp ? "win" : you < opp ? "loss" : "draw");
  const words = (search.get("words") ?? "").split(",").filter(Boolean);

  const standings = [
    { name: "You", score: you, isYou: true },
    { name: oppName, score: opp, isYou: false },
  ].sort((a, b) => b.score - a.score);

  return (
    <AppShell maxWidthClass="max-w-3xl">
      <Card padding="lg" className="mb-6 bg-tile-grid text-center">
        <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-[16px] bg-[var(--accent)] text-[var(--accent-ink)]">
          <Trophy className="h-8 w-8" aria-hidden="true" />
        </div>
        <div className="mb-2 flex justify-center">
          <Badge variant={outcome === "win" ? "green" : outcome === "loss" ? "red" : "yellow"}>
            {outcome === "win" ? "Victory" : outcome === "loss" ? "Good Game" : "Draw"}
          </Badge>
        </div>
        <h1 className="font-heading text-3xl font-extrabold text-[var(--text)]">
          {outcome === "win" ? "Great word chain!" : outcome === "loss" ? "Close match!" : "Evenly matched!"}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
          {words.length} accepted {words.length === 1 ? "word" : "words"} chained.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href={`/match/practice?mode=${mode}`} className={buttonClassName({ variant: "primary", size: "lg" })}>
            <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
            Play Again
          </Link>
          <Button
            variant="outline"
            size="lg"
            onClick={() => void handleShare(`M-Word · ${fmt(you)}–${fmt(opp)} (${words.length} words chained).`)}
            leftIcon={<Share2 className="h-4.5 w-4.5" aria-hidden="true" />}
          >
            Share
          </Button>
          <Link href="/" className={buttonClassName({ variant: "ghost", size: "lg" })}>
            <Home className="h-4.5 w-4.5" aria-hidden="true" />
            Home
          </Link>
        </div>
      </Card>

      <Card className="mb-5">
        <CardHeader>
          <CardTitle>Final Scoreboard</CardTitle>
        </CardHeader>
        <ul className="space-y-2.5">
          {standings.map((p, idx) => (
            <li key={p.name} className={cn("flex items-center justify-between rounded-[14px] border px-4 py-3.5", idx === 0 ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/50" : "border-[var(--border)] bg-[var(--bg)]")}>
              <div className="flex items-center gap-3">
                <Award className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <span className="text-sm font-bold text-[var(--text)]">{p.name}</span>
              </div>
              <span className={cn("font-heading text-2xl font-extrabold tabular-nums", p.score < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
                {fmt(p.score)}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {words.length > 0 && (
        <Card>
          <CardTitle className="mb-3 text-base">Accepted Words</CardTitle>
          <div className="flex flex-wrap gap-2">
            {words.map((w, idx) => (
              <span
                key={`${w}-${idx}`}
                className="inline-flex flex-col rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
              >
                <span className="font-heading text-xs font-bold uppercase text-[var(--text)]">
                  {idx + 1}. {w}
                </span>
                <WordMeaningBn word={w} variant="inline" className="mt-0.5" />
              </span>
            ))}
          </div>
        </Card>
      )}
    </AppShell>
  );
}

export default function MatchResultsPage() {
  return (
    <Suspense
      fallback={
        <AppShell maxWidthClass="max-w-3xl">
          <div className="h-72 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
        </AppShell>
      }
    >
      <MatchResultsInner />
    </Suspense>
  );
}
