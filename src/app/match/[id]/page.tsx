"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  CornerDownLeft,
  Flag,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import {
  applyScoreDelta,
  rankPlayers,
  REMOVED_WORD_LABEL,
  SCORE_RULES,
  validateMove,
  type WordDictionary,
} from "@/core/game-engine";
import { loadClientDictionary, pickClientBotWord } from "@/lib/dictionary-client";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { LetterTile } from "@/components/ui/letter-tile";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Modal } from "@/components/ui/modal";
import { CountdownRing } from "@/components/game/countdown-ring";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/cn";

type FeedbackTone = "idle" | "correct" | "wrong" | "offensive" | "penalty";

interface FeedbackState {
  tone: FeedbackTone;
  title: string;
  detail: string;
}

interface LocalChainEntry {
  id: number;
  word: string;
  by: "you" | "opponent" | "starter";
  authorName: string;
  delta: number;
  isValid: boolean;
  isOffensive: boolean;
  isTimeout: boolean;
}

interface OnlineMatchPlayer {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  turnOrder: number;
  score: number;
  validWords: number;
  invalidPenalties: number;
  offensivePenalties: number;
  timeouts: number;
  streak: number;
  finalRank: number | null;
  result: "pending" | "win" | "loss" | "draw";
}

interface OnlineMove {
  id: string;
  turnSeq: number;
  userId: string;
  authorName: string;
  displayWord: string;
  isValid: boolean;
  isOffensive: boolean;
  isTimeout: boolean;
  resultCode: string;
  scoreDelta: number;
  createdAt: string;
}

interface OnlineMatchSnapshot {
  id: string;
  roomId: string;
  roomCode: string;
  status: "active" | "completed" | "cancelled";
  wordTarget: number;
  successfulWordCount: number;
  turnTimerSeconds: number;
  minWordLength: number;
  startingWord: string;
  currentWord: string;
  requiredLetter: string;
  currentTurnUserId: string;
  turnSeq: number;
  version: number;
  turnDeadlineAt: string | null;
  turnRemainingMs: number;
  winnerId: string | null;
  isDraw: boolean;
  endedReason: string | null;
  dictionaryVersion: string;
  players: OnlineMatchPlayer[];
  moves: OnlineMove[];
  isMyTurn: boolean;
}

function formatScore(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDelta(val: number): string {
  if (val > 0) return `+${formatScore(val)}`;
  return formatScore(val);
}

function HighlightedWord({
  word,
  size = "lg",
}: {
  word: string;
  size?: "sm" | "lg";
}) {
  const upper = word.toUpperCase();
  if (!upper) return null;
  const first = upper[0];
  const last = upper.length > 1 ? upper[upper.length - 1] : "";
  const middle = upper.length > 2 ? upper.slice(1, -1) : "";

  return (
    <span
      className={cn(
        "inline-flex items-center font-heading font-extrabold uppercase tracking-[0.07em]",
        size === "lg" ? "text-2xl sm:text-4xl" : "text-sm sm:text-[15px]"
      )}
    >
      <span className="text-[var(--text-body)]">{first}</span>
      <span className="text-[var(--text)]">{middle}</span>
      {last && (
        <span
          className={cn(
            "ml-0.5 inline-flex items-center justify-center rounded-[7px] bg-[var(--accent)] px-1.5 text-[var(--accent-ink)]",
            size === "lg" ? "min-w-[1.25em] py-0.5" : "px-1 py-0 text-[13px]"
          )}
        >
          {last}
        </span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* ONLINE SERVER-AUTHORITATIVE MATCH (connected to MySQL + SSE + Game Engine) */
/* -------------------------------------------------------------------------- */
function OnlineMatchView({ matchId }: { matchId: string }) {
  const router = useRouter();
  const { profile } = useAuth();

  const [match, setMatch] = useState<OnlineMatchSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackState>({
    tone: "idle",
    title: "Loading live match...",
    detail: "Connecting to M-Word server validator.",
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const lastSeqSeen = useRef<number>(0);

  const applySnapshot = useCallback(
    (snap: OnlineMatchSnapshot) => {
      setMatch(snap);
      if (snap.status === "completed") {
        router.replace(`/match/${snap.id}/results?mode=online`);
        return;
      }
      if (snap.turnSeq !== lastSeqSeen.current) {
        const latestMove = snap.moves[snap.moves.length - 1];
        if (lastSeqSeen.current > 0 && latestMove) {
          if (latestMove.isOffensive) {
            setFeedback({
              tone: "offensive",
              title: `Inappropriate word (${formatDelta(latestMove.scoreDelta)})`,
              detail: `${latestMove.authorName}'s word was hidden (${REMOVED_WORD_LABEL}). Next letter: "${snap.requiredLetter}".`,
            });
          } else if (latestMove.isTimeout) {
            setFeedback({
              tone: "penalty",
              title: `Time expired (${formatDelta(latestMove.scoreDelta)})`,
              detail: `${latestMove.authorName} ran out of time. Next letter: "${snap.requiredLetter}".`,
            });
          } else if (latestMove.isValid) {
            setFeedback({
              tone: "correct",
              title: `${latestMove.displayWord} accepted (${formatDelta(latestMove.scoreDelta)})`,
              detail: `Played by ${latestMove.authorName} · Next word starts with "${snap.requiredLetter}".`,
            });
          } else {
            setFeedback({
              tone: "wrong",
              title: `Invalid move (${formatDelta(latestMove.scoreDelta)})`,
              detail: `${latestMove.authorName} played "${latestMove.displayWord}" · Next letter: "${snap.requiredLetter}".`,
            });
          }
        } else {
          setFeedback({
            tone: "idle",
            title: snap.isMyTurn
              ? `Your turn — start with "${snap.requiredLetter}"`
              : `Waiting for active player...`,
            detail: `Valid: +1 · Invalid/Timeout: -0.5 · Offensive: -2`,
          });
        }
        lastSeqSeen.current = snap.turnSeq;
      }
    },
    [router]
  );

  // Initial fetch + SSE live sync
  useEffect(() => {
    let active = true;
    const source = new EventSource(`/api/v1/matches/${matchId}/stream`, {
      withCredentials: true,
    });

    source.addEventListener("match", (event) => {
      if (!active) return;
      try {
        const snap = JSON.parse((event as MessageEvent).data) as OnlineMatchSnapshot;
        applySnapshot(snap);
        setLoadError(null);
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener("match_completed", () => {
      if (!active) return;
      router.replace(`/match/${matchId}/results?mode=online`);
    });

    source.addEventListener("error", () => {
      if (!active) return;
      fetch(`/api/v1/matches/${matchId}`, {
        cache: "no-store",
        credentials: "same-origin",
      })
        .then(async (res) => {
          if (!active) return;
          if (!res.ok) {
            const j = (await res.json().catch(() => ({}))) as {
              error?: { message?: string };
            };
            setLoadError(j.error?.message || "Match not found or access denied.");
            return;
          }
          const data = (await res.json()) as { match: OnlineMatchSnapshot };
          applySnapshot(data.match);
        })
        .catch(() => {
          if (active) setLoadError("Lost connection to match server.");
        });
    });

    return () => {
      active = false;
      source.close();
    };
  }, [matchId, applySnapshot, router]);

  // Smooth local countdown clock anchored to server turnDeadlineAt
  useEffect(() => {
    if (!match || match.status !== "active" || match.turnTimerSeconds <= 0 || !match.turnDeadlineAt) {
      return;
    }
    const deadlineMs = new Date(match.turnDeadlineAt).getTime();
    let timeoutTriggered = false;

    const tick = () => {
      const remaining = Math.max(0, (deadlineMs - Date.now()) / 1000);
      setTimeLeft(remaining);
      if (remaining <= 0 && !timeoutTriggered) {
        timeoutTriggered = true;
        void fetch(`/api/v1/matches/${match.id}/timeout`, {
          method: "POST",
          credentials: "same-origin",
        }).catch(() => {});
      }
    };

    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [match]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!match || !match.isMyTurn || submitting) return;

    const raw = input.trim();
    if (!raw) {
      setShakeKey((k) => k + 1);
      setFeedback({
        tone: "wrong",
        title: "Type a word first",
        detail: `Submit a word starting with "${match.requiredLetter}".`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/matches/${match.id}/moves`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          word: raw,
          expectedSeq: match.turnSeq,
        }),
      });
      const json = (await res.json()) as {
        outcome?: {
          isValid: boolean;
          isOffensive: boolean;
          scoreDelta: number;
          title: string;
          detail: string;
        };
        match?: OnlineMatchSnapshot;
        error?: { code?: string; message?: string };
      };

      setInput("");

      if (!res.ok) {
        setShakeKey((k) => k + 1);
        setFeedback({
          tone: json.error?.code === "TIME_EXPIRED" ? "penalty" : "wrong",
          title: json.error?.code === "TIME_EXPIRED" ? "Time expired" : "Move rejected",
          detail: json.error?.message || "Could not submit word.",
        });
        if (json.match) applySnapshot(json.match);
        return;
      }

      if (json.outcome) {
        if (!json.outcome.isValid) setShakeKey((k) => k + 1);
        setFeedback({
          tone: json.outcome.isOffensive
            ? "offensive"
            : json.outcome.isValid
              ? "correct"
              : "wrong",
          title: `${json.outcome.title} (${formatDelta(json.outcome.scoreDelta)})`,
          detail: json.outcome.detail,
        });
      }
      if (json.match) applySnapshot(json.match);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <Card className="w-full max-w-md text-center">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[var(--danger)]" aria-hidden="true" />
          <h1 className="font-heading text-xl font-extrabold text-[var(--text)]">
            Match unavailable
          </h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">{loadError}</p>
          <Link
            href="/rooms/join"
            className={buttonClassName({ variant: "primary", size: "md", className: "mt-5" })}
          >
            Back to Rooms
          </Link>
        </Card>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="h-72 w-full max-w-3xl animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </div>
    );
  }

  const activePlayer = match.players.find((p) => p.userId === match.currentTurnUserId);
  const firstCharMatches =
    input.trim().length > 0 && input.trim()[0].toUpperCase() === match.requiredLetter;
  const firstCharWrong =
    input.trim().length > 0 && input.trim()[0].toUpperCase() !== match.requiredLetter;

  const feedbackStyles: Record<FeedbackTone, string> = {
    idle: "border-[var(--border)] bg-[var(--surface-subtle)]/70 text-[var(--text-body)]",
    correct: "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]",
    wrong: "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)]",
    offensive: "border-[var(--danger)]/60 bg-[var(--danger-soft)] text-[var(--danger)]",
    penalty: "border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent-ink)] dark:text-[var(--accent)]",
  };

  const FeedbackIcon =
    feedback.tone === "correct"
      ? CheckCircle2
      : feedback.tone === "offensive"
        ? ShieldAlert
        : feedback.tone === "wrong"
          ? XCircle
          : feedback.tone === "penalty"
            ? AlertTriangle
            : CornerDownLeft;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setLeaveOpen(true)}
              aria-label="Leave match"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <BrandLogo size="sm" />
            </div>
            <Badge variant="blue">Room {match.roomCode}</Badge>
          </div>

          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              Accepted {match.successfulWordCount}/{match.wordTarget}
            </span>
            <ProgressBar
              value={match.successfulWordCount}
              max={match.wordTarget}
              tone="primary"
              label="Match word target progress"
              className="w-36"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              aria-label={soundOn ? "Mute sounds" : "Enable sounds"}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              {soundOn ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-4 pb-32 sm:px-6 sm:py-6 md:pb-8 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6"
      >
        {/* Mobile score cards */}
        <section aria-label="Player scores" className="grid grid-cols-2 gap-2.5 lg:hidden">
          {match.players.map((p) => {
            const active = p.userId === match.currentTurnUserId;
            return (
              <div
                key={p.userId}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-[14px] border bg-[var(--surface)] px-3 py-2.5",
                  active
                    ? "border-[var(--primary)] shadow-[0_0_0_2px_var(--primary-soft)]"
                    : "border-[var(--border)]"
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[var(--text)]">
                    {p.displayName} {p.userId === profile?.userId ? "(You)" : ""}
                  </p>
                  <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                    {p.validWords} valid
                  </p>
                </div>
                <span
                  className={cn(
                    "font-heading text-xl font-extrabold tabular-nums",
                    p.score < 0 ? "text-[var(--danger)]" : "text-[var(--text)]"
                  )}
                >
                  {formatScore(p.score)}
                </span>
              </div>
            );
          })}
        </section>

        {/* Main stage */}
        <section className="flex flex-col gap-4 lg:col-span-8">
          <Card padding="none" className="overflow-hidden border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)]/55 px-4 py-3 sm:px-6 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "inline-flex h-2.5 w-2.5 shrink-0 rounded-full",
                    match.isMyTurn ? "bg-[var(--success)]" : "bg-[var(--accent)]"
                  )}
                  aria-hidden="true"
                />
                <span className="truncate font-heading text-sm font-extrabold uppercase tracking-[0.04em] text-[var(--text)] sm:text-[15px]">
                  {match.isMyTurn ? "Your Turn" : `${activePlayer?.displayName ?? "Opponent"}'s Turn`}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-muted)] md:hidden">
                  {match.successfulWordCount}/{match.wordTarget}
                </span>
                {match.turnTimerSeconds === 0 ? (
                  <Badge variant="neutral">Timer off</Badge>
                ) : (
                  <CountdownRing
                    remaining={timeLeft}
                    total={match.turnTimerSeconds}
                    size={54}
                  />
                )}
              </div>
            </div>

            <div className="px-4 pt-3 md:hidden">
              <ProgressBar
                value={match.successfulWordCount}
                max={match.wordTarget}
                tone="primary"
                label="Word target progress"
              />
            </div>

            <div className="bg-tile-grid flex flex-col items-center justify-center px-4 py-7 text-center sm:px-8 sm:py-10">
              <div className="mb-4 flex flex-col items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Current chain word
                </span>
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 shadow-xs">
                  <HighlightedWord word={match.currentWord} size="lg" />
                </div>
              </div>

              <div className="my-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[var(--primary)]">
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
                <span>Start your word with</span>
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
              </div>

              <div key={`${match.requiredLetter}-${match.turnSeq}`} className="animate-letter-swap mt-2">
                <LetterTile letter={match.requiredLetter} variant="hero" size="xl" />
              </div>

              <p className="mt-4 text-xs font-medium text-[var(--text-muted)]">
                Valid: <strong className="text-[var(--success)]">+1</strong> · Invalid/Timeout:{" "}
                <strong className="text-[var(--danger)]">-0.5</strong> · Offensive:{" "}
                <strong className="text-[var(--danger)]">-2</strong>
              </p>
            </div>

            <div className="px-4 pb-4 sm:px-6">
              <div
                role="status"
                aria-live="polite"
                key={`${feedback.tone}-${feedback.title}-${shakeKey}`}
                className={cn(
                  "flex items-center gap-3 rounded-[12px] border px-3.5 py-2.5 text-left transition-colors duration-150",
                  feedbackStyles[feedback.tone],
                  (feedback.tone === "wrong" || feedback.tone === "offensive" || feedback.tone === "penalty") &&
                    "animate-shake"
                )}
              >
                <FeedbackIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold leading-snug">{feedback.title}</p>
                  <p className="text-xs leading-relaxed opacity-85">{feedback.detail}</p>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="hidden border-t border-[var(--border)] bg-[var(--surface)] px-6 py-4 md:block"
            >
              <div className="flex items-stretch gap-3">
                <div className="relative flex-1">
                  <label htmlFor="online-word-input-desktop" className="sr-only">
                    Enter a word starting with {match.requiredLetter}
                  </label>
                  <input
                    ref={inputRef}
                    id="online-word-input-desktop"
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={!match.isMyTurn || submitting}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={
                      match.isMyTurn
                        ? `Type a word starting with "${match.requiredLetter}"...`
                        : `Waiting for ${activePlayer?.displayName ?? "opponent"}...`
                    }
                    className={cn(
                      "h-14 w-full rounded-[12px] border-2 bg-[var(--bg)] px-4 pr-28 font-heading text-lg font-bold tracking-[0.04em] uppercase text-[var(--text)] placeholder:font-sans placeholder:text-sm placeholder:font-medium placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-60",
                      firstCharMatches
                        ? "border-[var(--success)]"
                        : firstCharWrong
                          ? "border-[var(--danger)]"
                          : "border-[var(--border-strong)] focus:border-[var(--primary)]"
                    )}
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="xl"
                  loading={submitting}
                  disabled={!match.isMyTurn}
                  className="h-14 min-w-[144px]"
                  rightIcon={<Send className="h-4.5 w-4.5" aria-hidden="true" />}
                >
                  Submit
                </Button>
              </div>
            </form>
          </Card>
        </section>

        {/* Desktop right rail */}
        <aside className="hidden space-y-4 lg:col-span-4 lg:block" aria-label="Scoreboard and word history">
          <Card padding="sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-sm font-bold text-[var(--text)]">Scoreboard</h2>
              <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                {match.successfulWordCount}/{match.wordTarget} accepted
              </span>
            </div>
            <div className="space-y-2.5">
              {match.players.map((p) => {
                const active = p.userId === match.currentTurnUserId;
                return (
                  <div
                    key={p.userId}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-[14px] border p-3",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/50"
                        : "border-[var(--border)] bg-[var(--bg)]"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={p.displayName} avatarUrl={p.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[var(--text)]">
                          {p.displayName} {p.userId === profile?.userId ? "(You)" : ""}
                        </p>
                        <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                          {p.validWords} valid · {p.invalidPenalties + p.timeouts} penalties
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "font-heading text-2xl font-extrabold tabular-nums",
                        p.score < 0 ? "text-[var(--danger)]" : "text-[var(--text)]"
                      )}
                    >
                      {formatScore(p.score)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card padding="sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-sm font-bold text-[var(--text)]">Match History</h2>
              <Badge variant="neutral">{match.moves.length} turns</Badge>
            </div>
            <ul className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {[...match.moves].reverse().map((mv) => (
                <li
                  key={mv.id}
                  className={cn(
                    "flex items-center justify-between rounded-[11px] border px-3 py-2.5",
                    mv.isOffensive
                      ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]/60"
                      : mv.isValid
                        ? "border-[var(--border)] bg-[var(--bg)]"
                        : "border-[var(--accent)]/40 bg-[var(--accent-soft)]/40"
                  )}
                >
                  <div className="min-w-0">
                    {mv.isValid ? (
                      <HighlightedWord word={mv.displayWord} size="sm" />
                    ) : (
                      <span className="text-xs font-bold text-[var(--danger)]">
                        {mv.isOffensive ? REMOVED_WORD_LABEL : mv.displayWord}
                      </span>
                    )}
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      #{mv.turnSeq} · {mv.authorName}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "text-xs font-bold tabular-nums",
                      mv.scoreDelta > 0 ? "text-[var(--success)]" : "text-[var(--danger)]"
                    )}
                  >
                    {formatDelta(mv.scoreDelta)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </main>

      {/* Mobile sticky thumb-zone input */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/97 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!match.isMyTurn || submitting}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={match.isMyTurn ? `Start with "${match.requiredLetter}"...` : "Waiting..."}
            className="h-13 min-w-0 flex-1 rounded-[12px] border-2 border-[var(--border-strong)] bg-[var(--bg)] px-3.5 font-heading text-base font-bold uppercase tracking-[0.04em] text-[var(--text)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
          />
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            disabled={!match.isMyTurn}
            className="h-13 px-5 text-[15px]"
          >
            Submit
          </Button>
        </div>
      </form>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave active match?"
        description="The match continues for the remaining players. You can rejoin from the room code."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)} autoFocus>
              Keep playing
            </Button>
            <Link href="/dashboard" className={buttonClassName({ variant: "danger", size: "md" })}>
              Leave Match
            </Link>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          Accepted words so far: <strong>{match.successfulWordCount}/{match.wordTarget}</strong>.
        </p>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* OFFLINE / BOT PRACTICE (uses exact same pure game engine & 274k dictionary) */
/* -------------------------------------------------------------------------- */
function PracticeMatchView() {
  const search = useSearchParams();
  const router = useRouter();

  const mode = search.get("mode") ?? "bot";
  const isBotMode = mode === "bot";
  const opponentLabel = mode === "offline" ? "Player 2" : "M-Word Bot";
  const targetWords = Math.max(5, Number(search.get("target") ?? "25") || 25);
  const timerTotal = Number(search.get("timer") ?? "20") || 20;
  const isUntimed = search.get("timer") === "0";
  const minLength = Math.max(2, Number(search.get("len") ?? "2") || 2);

  const [dictionary, setDictionary] = useState<WordDictionary | null>(null);
  const [dictError, setDictError] = useState<string | null>(null);

  const [chain, setChain] = useState<LocalChainEntry[]>([
    { id: 0, word: "APPLE", by: "starter", authorName: "Starter", delta: 0, isValid: true, isOffensive: false, isTimeout: false },
  ]);
  const [currentWord, setCurrentWord] = useState("APPLE");
  const [requiredLetter, setRequiredLetter] = useState("E");
  const [turn, setTurn] = useState<"you" | "opponent">("you");
  const [acceptedCount, setAcceptedCount] = useState(0);
  const [input, setInput] = useState("");
  const [timeLeft, setTimeLeft] = useState(timerTotal);
  const [paused, setPaused] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const [yourScore, setYourScore] = useState(0);
  const [oppScore, setOppScore] = useState(0);
  const [yourValid, setYourValid] = useState(0);
  const [oppValid, setOppValid] = useState(0);
  const [yourInvalid, setYourInvalid] = useState(0);
  const [yourOffensive, setYourOffensive] = useState(0);
  const [yourTimeouts, setYourTimeouts] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackState>({
    tone: "idle",
    title: "Your turn — start with E",
    detail: "Valid: +1 · Invalid/Timeout: -0.5 · Offensive: -2",
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  const usedWords = useMemo(() => {
    const s = new Set<string>(["apple"]);
    for (const c of chain) {
      if (c.isValid && !c.isOffensive) s.add(c.word.toLowerCase());
    }
    return s;
  }, [chain]);

  // Load the real 274k word English dictionary once
  useEffect(() => {
    let active = true;
    loadClientDictionary()
      .then((d) => {
        if (active) setDictionary(d);
      })
      .catch(() => {
        if (active) setDictError("Could not load English dictionary bundle.");
      });
    return () => {
      active = false;
    };
  }, []);

  const goToResults = useCallback(
    (finalYou: number, finalOpp: number, finalYourValid: number, finalOppValid: number, finalChain: LocalChainEntry[]) => {
      const summary = rankPlayers([
        {
          userId: "you",
          displayName: "You",
          turnOrder: 1,
          score: finalYou,
          validWords: finalYourValid,
          invalidPenalties: yourInvalid,
          offensivePenalties: yourOffensive,
          timeouts: yourTimeouts,
        },
        {
          userId: "opp",
          displayName: opponentLabel,
          turnOrder: 2,
          score: finalOpp,
          validWords: finalOppValid,
          invalidPenalties: 0,
          offensivePenalties: 0,
          timeouts: 0,
        },
      ]);
      const outcome = summary.isDraw
        ? "draw"
        : summary.winnerUserId === "you"
          ? "win"
          : "loss";
      const words = finalChain
        .slice(1)
        .filter((c) => c.isValid && !c.isOffensive)
        .map((c) => c.word)
        .join(",");

      const qs = new URLSearchParams({
        mode,
        you: formatScore(finalYou),
        opp: formatScore(finalOpp),
        oppName: opponentLabel,
        outcome,
        streak: String(bestStreak),
        words,
      });
      router.push(`/match/practice/results?${qs.toString()}`);
    },
    [bestStreak, mode, opponentLabel, router, yourInvalid, yourOffensive, yourTimeouts]
  );

  const handlePenaltyTimeout = useCallback(() => {
    const newScore = applyScoreDelta(yourScore, SCORE_RULES.TIMEOUT);
    setYourScore(newScore);
    setYourTimeouts((t) => t + 1);
    setStreak(0);
    setShakeKey((k) => k + 1);
    setChain((prev) => [
      ...prev,
      {
        id: nextId.current++,
        word: "Time expired",
        by: "you",
        authorName: "You",
        delta: SCORE_RULES.TIMEOUT,
        isValid: false,
        isOffensive: false,
        isTimeout: true,
      },
    ]);
    setTurn("opponent");
    setTimeLeft(timerTotal);
    setFeedback({
      tone: "penalty",
      title: `Time expired (${formatDelta(SCORE_RULES.TIMEOUT)})`,
      detail: `Turn passed to ${opponentLabel}. Required letter remains "${requiredLetter}".`,
    });
  }, [opponentLabel, requiredLetter, timerTotal, yourScore]);

  const penaltyRef = useRef(handlePenaltyTimeout);
  useEffect(() => {
    penaltyRef.current = handlePenaltyTimeout;
  }, [handlePenaltyTimeout]);

  useEffect(() => {
    if (!dictionary || isUntimed || paused || turn !== "you") return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          window.setTimeout(() => penaltyRef.current(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [dictionary, isUntimed, paused, turn]);

  // Bot reply using the exact same 274k English dictionary
  useEffect(() => {
    if (turn !== "opponent" || !isBotMode || !dictionary || paused) return;
    const timer = window.setTimeout(() => {
      const picked = pickClientBotWord(requiredLetter, usedWords);
      if (!picked) {
        goToResults(yourScore, oppScore, yourValid, oppValid, chain);
        return;
      }
      const nextOppScore = applyScoreDelta(oppScore, SCORE_RULES.VALID_WORD);
      const nextLetter = picked[picked.length - 1];
      const nextAccepted = acceptedCount + 1;
      const entry: LocalChainEntry = {
        id: nextId.current++,
        word: picked,
        by: "opponent",
        authorName: opponentLabel,
        delta: SCORE_RULES.VALID_WORD,
        isValid: true,
        isOffensive: false,
        isTimeout: false,
      };
      const updatedChain = [...chain, entry];
      setChain(updatedChain);
      setCurrentWord(picked);
      setRequiredLetter(nextLetter);
      setOppScore(nextOppScore);
      setOppValid((v) => v + 1);
      setAcceptedCount(nextAccepted);
      setTurn("you");
      setTimeLeft(timerTotal);
      setFeedback({
        tone: "idle",
        title: `${opponentLabel} played ${picked} (+1)`,
        detail: `Your turn — start with "${nextLetter}".`,
      });
      if (nextAccepted >= targetWords) {
        window.setTimeout(
          () => goToResults(yourScore, nextOppScore, yourValid, oppValid + 1, updatedChain),
          500
        );
      } else {
        inputRef.current?.focus();
      }
    }, 750);
    return () => window.clearTimeout(timer);
  }, [
    acceptedCount,
    chain,
    dictionary,
    goToResults,
    isBotMode,
    oppScore,
    oppValid,
    opponentLabel,
    paused,
    requiredLetter,
    targetWords,
    timerTotal,
    turn,
    usedWords,
    yourScore,
    yourValid,
  ]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!dictionary) return;
    if (isBotMode && turn !== "you") return;

    const outcome = validateMove({
      rawWord: input,
      requiredLetter,
      usedWords,
      minWordLength: minLength,
      dictionary,
    });

    const isP2 = !isBotMode && turn === "opponent";
    const entry: LocalChainEntry = {
      id: nextId.current++,
      word: outcome.isOffensive ? REMOVED_WORD_LABEL : outcome.displayWord,
      by: isP2 ? "opponent" : "you",
      authorName: isP2 ? opponentLabel : "You",
      delta: outcome.scoreDelta,
      isValid: outcome.isValid,
      isOffensive: outcome.isOffensive,
      isTimeout: false,
    };

    const updatedChain = [...chain, entry];
    const nextAccepted = acceptedCount + (outcome.incrementsWordCount ? 1 : 0);

    let nextYouScore = yourScore;
    let nextOppScore = oppScore;
    let nextYouValid = yourValid;
    let nextOppValid = oppValid;

    if (isP2) {
      nextOppScore = applyScoreDelta(oppScore, outcome.scoreDelta);
      setOppScore(nextOppScore);
      if (outcome.isValid) {
        nextOppValid = oppValid + 1;
        setOppValid(nextOppValid);
      }
    } else {
      nextYouScore = applyScoreDelta(yourScore, outcome.scoreDelta);
      setYourScore(nextYouScore);
      if (outcome.isValid) {
        nextYouValid = yourValid + 1;
        setYourValid(nextYouValid);
        const s = streak + 1;
        setStreak(s);
        if (s > bestStreak) setBestStreak(s);
      } else {
        setStreak(0);
        if (outcome.isOffensive) setYourOffensive((c) => c + 1);
        else setYourInvalid((c) => c + 1);
      }
    }

    setChain(updatedChain);
    setAcceptedCount(nextAccepted);
    setInput("");
    setTimeLeft(timerTotal);

    if (outcome.isValid) {
      setCurrentWord(outcome.displayWord);
      setRequiredLetter(outcome.nextRequiredLetter);
    } else {
      setShakeKey((k) => k + 1);
    }

    setFeedback({
      tone: outcome.isOffensive
        ? "offensive"
        : outcome.isValid
          ? "correct"
          : "wrong",
      title: `${outcome.title} (${formatDelta(outcome.scoreDelta)})`,
      detail: outcome.detail,
    });

    if (nextAccepted >= targetWords) {
      window.setTimeout(
        () => goToResults(nextYouScore, nextOppScore, nextYouValid, nextOppValid, updatedChain),
        500
      );
      return;
    }

    // Both valid and invalid submissions advance the turn
    setTurn(isP2 ? "you" : "opponent");
  };

  const handleReset = () => {
    setChain([
      { id: 0, word: "APPLE", by: "starter", authorName: "Starter", delta: 0, isValid: true, isOffensive: false, isTimeout: false },
    ]);
    setCurrentWord("APPLE");
    setRequiredLetter("E");
    setTurn("you");
    setAcceptedCount(0);
    setInput("");
    setTimeLeft(timerTotal);
    setPaused(false);
    setYourScore(0);
    setOppScore(0);
    setYourValid(0);
    setOppValid(0);
    setYourInvalid(0);
    setYourOffensive(0);
    setYourTimeouts(0);
    setStreak(0);
    setFeedback({
      tone: "idle",
      title: "Fresh chain — start with E",
      detail: "Valid: +1 · Invalid/Timeout: -0.5 · Offensive: -2",
    });
    inputRef.current?.focus();
  };

  if (dictError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <Card className="w-full max-w-md text-center">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[var(--danger)]" />
          <p className="font-heading text-lg font-bold">{dictError}</p>
        </Card>
      </div>
    );
  }

  const firstCharMatches =
    input.trim().length > 0 && input.trim()[0].toUpperCase() === requiredLetter;
  const firstCharWrong =
    input.trim().length > 0 && input.trim()[0].toUpperCase() !== requiredLetter;
  const isYourTurn = turn === "you";

  const feedbackStyles: Record<FeedbackTone, string> = {
    idle: "border-[var(--border)] bg-[var(--surface-subtle)]/70 text-[var(--text-body)]",
    correct: "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]",
    wrong: "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)]",
    offensive: "border-[var(--danger)]/60 bg-[var(--danger-soft)] text-[var(--danger)]",
    penalty: "border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent-ink)] dark:text-[var(--accent)]",
  };

  const FeedbackIcon =
    feedback.tone === "correct"
      ? CheckCircle2
      : feedback.tone === "offensive"
        ? ShieldAlert
        : feedback.tone === "wrong"
          ? XCircle
          : feedback.tone === "penalty"
            ? AlertTriangle
            : CornerDownLeft;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setLeaveOpen(true)}
              aria-label="Leave match"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <BrandLogo size="sm" />
            </div>
            <Badge variant={mode === "offline" ? "neutral" : "blue"}>
              {mode === "offline" ? "Offline Pass & Play" : "Practice vs Bot"}
            </Badge>
          </div>

          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              Accepted {acceptedCount}/{targetWords}
            </span>
            <ProgressBar
              value={acceptedCount}
              max={targetWords}
              tone="primary"
              label="Match progress"
              className="w-32"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {!isUntimed && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Resume timer" : "Pause timer"}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
              >
                {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              aria-label={soundOn ? "Mute sounds" : "Enable sounds"}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              {soundOn ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Restart round"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-4 pb-32 sm:px-6 sm:py-6 md:pb-8 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6"
      >
        <section aria-label="Player scores" className="grid grid-cols-2 gap-2.5 lg:hidden">
          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-[14px] border bg-[var(--surface)] px-3 py-2.5",
              isYourTurn ? "border-[var(--primary)] shadow-[0_0_0_2px_var(--primary-soft)]" : "border-[var(--border)]"
            )}
          >
            <p className="truncate text-xs font-bold text-[var(--text)]">You</p>
            <span className={cn("font-heading text-xl font-extrabold tabular-nums", yourScore < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
              {formatScore(yourScore)}
            </span>
          </div>
          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-[14px] border bg-[var(--surface)] px-3 py-2.5",
              !isYourTurn ? "border-[var(--primary)] shadow-[0_0_0_2px_var(--primary-soft)]" : "border-[var(--border)]"
            )}
          >
            <p className="truncate text-xs font-bold text-[var(--text)]">{opponentLabel}</p>
            <span className={cn("font-heading text-xl font-extrabold tabular-nums", oppScore < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
              {formatScore(oppScore)}
            </span>
          </div>
        </section>

        <section className="flex flex-col gap-4 lg:col-span-8">
          <Card padding="none" className="overflow-hidden border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)]/55 px-4 py-3 sm:px-6 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={cn("inline-flex h-2.5 w-2.5 shrink-0 rounded-full", isYourTurn ? "bg-[var(--success)]" : "bg-[var(--accent)]")} aria-hidden="true" />
                <span className="truncate font-heading text-sm font-extrabold uppercase tracking-[0.04em] text-[var(--text)] sm:text-[15px]">
                  {isYourTurn ? "Your Turn" : `${opponentLabel}'s Turn`}
                </span>
                {streak >= 2 && (
                  <Badge variant="yellow" className="hidden sm:inline-flex">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    {streak} streak
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-muted)] md:hidden">
                  {acceptedCount}/{targetWords}
                </span>
                {isUntimed ? (
                  <Badge variant="neutral">Timer off</Badge>
                ) : (
                  <CountdownRing remaining={timeLeft} total={timerTotal} size={54} />
                )}
              </div>
            </div>

            <div className="px-4 pt-3 md:hidden">
              <ProgressBar value={acceptedCount} max={targetWords} tone="primary" label="Match progress" />
            </div>

            <div className="bg-tile-grid flex flex-col items-center justify-center px-4 py-7 text-center sm:px-8 sm:py-10">
              <div className="mb-4 flex flex-col items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Previous accepted word
                </span>
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 shadow-xs">
                  <HighlightedWord word={currentWord} size="lg" />
                </div>
              </div>

              <div className="my-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[var(--primary)]">
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
                <span>Start your word with</span>
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
              </div>

              <div key={`${requiredLetter}-${currentWord}`} className="animate-letter-swap mt-2">
                <LetterTile letter={requiredLetter} variant="hero" size="xl" />
              </div>

              <p className="mt-4 text-xs font-medium text-[var(--text-muted)]">
                {dictionary
                  ? `${dictionary.size.toLocaleString()} English words loaded locally · +1 / -0.5 / -2`
                  : "Loading local English dictionary..."}
              </p>
            </div>

            <div className="px-4 pb-4 sm:px-6">
              <div
                role="status"
                aria-live="polite"
                key={`${feedback.tone}-${feedback.title}-${shakeKey}`}
                className={cn(
                  "flex items-center gap-3 rounded-[12px] border px-3.5 py-2.5 text-left transition-colors duration-150",
                  feedbackStyles[feedback.tone],
                  (feedback.tone === "wrong" || feedback.tone === "offensive" || feedback.tone === "penalty") && "animate-shake"
                )}
              >
                <FeedbackIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold leading-snug">{feedback.title}</p>
                  <p className="text-xs leading-relaxed opacity-85">{feedback.detail}</p>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="hidden border-t border-[var(--border)] bg-[var(--surface)] px-6 py-4 md:block"
            >
              <div className="flex items-stretch gap-3">
                <div className="relative flex-1">
                  <label htmlFor="word-input-desktop" className="sr-only">
                    Enter a word starting with {requiredLetter}
                  </label>
                  <input
                    ref={inputRef}
                    id="word-input-desktop"
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={!dictionary || (isBotMode && !isYourTurn)}
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={`Type a word starting with "${requiredLetter}"...`}
                    className={cn(
                      "h-14 w-full rounded-[12px] border-2 bg-[var(--bg)] px-4 pr-28 font-heading text-lg font-bold tracking-[0.04em] uppercase text-[var(--text)] placeholder:font-sans placeholder:text-sm placeholder:font-medium placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-60",
                      firstCharMatches
                        ? "border-[var(--success)]"
                        : firstCharWrong
                          ? "border-[var(--danger)]"
                          : "border-[var(--border-strong)] focus:border-[var(--primary)]"
                    )}
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="xl"
                  disabled={!dictionary || (isBotMode && !isYourTurn)}
                  className="h-14 min-w-[144px]"
                  rightIcon={<Send className="h-4.5 w-4.5" aria-hidden="true" />}
                >
                  Submit
                </Button>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Press Enter to submit</span>
                <button
                  type="button"
                  onClick={() => goToResults(yourScore, oppScore, yourValid, oppValid, chain)}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--text-body)] hover:text-[var(--primary)]"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Finish &amp; see results
                </button>
              </div>
            </form>
          </Card>
        </section>

        <aside className="hidden space-y-4 lg:col-span-4 lg:block" aria-label="Scoreboard and word history">
          <Card padding="sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-sm font-bold text-[var(--text)]">Players</h2>
              <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                {acceptedCount}/{targetWords} valid
              </span>
            </div>
            <div className="space-y-2.5">
              <div className={cn("flex items-center justify-between gap-3 rounded-[14px] border p-3", isYourTurn ? "border-[var(--primary)] bg-[var(--primary-soft)]/50" : "border-[var(--border)] bg-[var(--bg)]")}>
                <div className="flex items-center gap-2.5">
                  <Avatar name="You" size="sm" status={isYourTurn ? "online" : "offline"} />
                  <div>
                    <p className="text-sm font-bold text-[var(--text)]">You</p>
                    <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      {yourValid} valid · {yourInvalid + yourTimeouts} pen.
                    </p>
                  </div>
                </div>
                <span className={cn("font-heading text-2xl font-extrabold tabular-nums", yourScore < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
                  {formatScore(yourScore)}
                </span>
              </div>

              <div className={cn("flex items-center justify-between gap-3 rounded-[14px] border p-3", !isYourTurn ? "border-[var(--primary)] bg-[var(--primary-soft)]/50" : "border-[var(--border)] bg-[var(--bg)]")}>
                <div className="flex items-center gap-2.5">
                  {mode === "bot" ? (
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                      <Bot className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                  ) : (
                    <Avatar name={opponentLabel} size="sm" />
                  )}
                  <div>
                    <p className="text-sm font-bold text-[var(--text)]">{opponentLabel}</p>
                    <p className="text-[11px] tabular-nums text-[var(--text-muted)]">{oppValid} valid</p>
                  </div>
                </div>
                <span className={cn("font-heading text-2xl font-extrabold tabular-nums", oppScore < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
                  {formatScore(oppScore)}
                </span>
              </div>
            </div>
          </Card>

          <Card padding="sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-sm font-bold text-[var(--text)]">Word Chain</h2>
              <Badge variant="neutral">
                {chain.length} {chain.length === 1 ? "word" : "words"}
              </Badge>
            </div>
            <ul className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
              {[...chain].reverse().map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    "flex items-center justify-between rounded-[11px] border px-3 py-2.5",
                    item.isOffensive
                      ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]/60"
                      : item.isValid
                        ? "border-[var(--border)] bg-[var(--bg)]"
                        : "border-[var(--accent)]/40 bg-[var(--accent-soft)]/40"
                  )}
                >
                  <div className="min-w-0">
                    {item.by === "starter" || item.isValid ? (
                      <HighlightedWord word={item.word} size="sm" />
                    ) : (
                      <span className="text-xs font-bold text-[var(--danger)]">
                        {item.isOffensive ? REMOVED_WORD_LABEL : item.word}
                      </span>
                    )}
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{item.authorName}</p>
                  </div>
                  {item.by === "starter" ? (
                    <Badge variant="outline">Start</Badge>
                  ) : (
                    <span className={cn("text-xs font-bold tabular-nums", item.delta > 0 ? "text-[var(--success)]" : "text-[var(--danger)]")}>
                      {formatDelta(item.delta)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </main>

      <form
        onSubmit={handleSubmit}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/97 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!dictionary || (isBotMode && !isYourTurn)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={`Start with "${requiredLetter}"...`}
            className="h-13 min-w-0 flex-1 rounded-[12px] border-2 border-[var(--border-strong)] bg-[var(--bg)] px-3.5 font-heading text-base font-bold uppercase tracking-[0.04em] text-[var(--text)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
          />
          <Button type="submit" variant="primary" disabled={!dictionary || (isBotMode && !isYourTurn)} className="h-13 px-5 text-[15px]">
            Submit
          </Button>
        </div>
      </form>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave match?"
        description="Your current local round progress will be lost."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)} autoFocus>
              Keep playing
            </Button>
            <Link href="/dashboard" className={buttonClassName({ variant: "danger", size: "md" })}>
              Exit match
            </Link>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          Accepted words: <strong>{acceptedCount}/{targetWords}</strong> · Score:{" "}
          <strong>{formatScore(yourScore)}</strong>.
        </p>
      </Modal>
    </div>
  );
}

function MatchRouterInner() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const id = params?.id ?? "practice";
  const mode = search.get("mode") ?? "";

  if (id !== "practice" && mode === "online") {
    return <OnlineMatchView matchId={id} />;
  }
  return <PracticeMatchView />;
}

export default function ActiveMatchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
          <div className="h-72 w-full max-w-3xl animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
        </div>
      }
    >
      <MatchRouterInner />
    </Suspense>
  );
}
