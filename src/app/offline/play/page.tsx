"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  CornerDownLeft,
  EyeOff,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Smartphone,
  Trophy,
  XCircle,
} from "lucide-react";
import {
  applyScoreDelta,
  nextTurnIndex,
  pickBotWord,
  rankPlayers,
  REMOVED_WORD_LABEL,
  SCORE_RULES,
  validateMove,
  type BotIndex,
  type RankedPlayer,
  type WordDictionary,
} from "@/core/game-engine";
import { loadOfflineDictionaryWithIndex } from "@/lib/dictionary-client";
import {
  clearActiveOfflineMatch,
  getActiveOfflineMatch,
  saveActiveOfflineMatch,
  saveLocalMatchHistory,
  type ActiveOfflineMatch,
  type OfflineMoveEntry,
} from "@/lib/offline-db";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { LetterTile } from "@/components/ui/letter-tile";
import { ProgressBar } from "@/components/ui/progress-bar";
import { CountdownRing } from "@/components/game/countdown-ring";
import { WordMeaningBn } from "@/components/game/word-meaning-bn";
import { WordHistoryChat } from "@/components/game/word-history-chat";
import { cn } from "@/lib/cn";

type FeedbackTone = "idle" | "correct" | "wrong" | "offensive" | "penalty";

function fmt(val: number): string {
  const r = Math.round(val * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function fmtDelta(val: number): string {
  return val > 0 ? `+${fmt(val)}` : fmt(val);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function OfflinePlayPage() {
  const [match, setMatch] = useState<ActiveOfflineMatch | null>(null);
  const [dictionary, setDictionary] = useState<WordDictionary | null>(null);
  const [botIndex, setBotIndex] = useState<BotIndex | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [input, setInput] = useState("");
  const [timeLeft, setTimeLeft] = useState(20);
  const [paused, setPaused] = useState(false);
  const [handoffReady, setHandoffReady] = useState(true);
  const [finishedRankings, setFinishedRankings] = useState<{
    isDraw: boolean;
    rankings: RankedPlayer[];
  } | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [feedback, setFeedback] = useState<{
    tone: FeedbackTone;
    title: string;
    detail: string;
  }>({
    tone: "idle",
    title: "Ready to chain",
    detail: "Valid: +1 · Invalid/Timeout: -0.5 · Offensive: -2",
  });

  const inputRef = useRef<HTMLInputElement>(null);

  // Hydrate match checkpoint & IndexedDB dictionary (zero online API calls!)
  useEffect(() => {
    let active = true;
    Promise.all([getActiveOfflineMatch(), loadOfflineDictionaryWithIndex()])
      .then(([saved, { dictionary: dict, botIndex: idx }]) => {
        if (!active) return;
        if (!saved) {
          setLoadError("No active offline match found. Set up a new game on the Offline Hub.");
          return;
        }
        setMatch(saved);
        setDictionary(dict);
        setBotIndex(idx);
        setTimeLeft(saved.turnTimerSeconds || 20);
        setFeedback({
          tone: "idle",
          title: `${saved.players[saved.activePlayerIndex]?.displayName ?? "Player"}'s turn — start with "${saved.requiredLetter}"`,
          detail: "Valid: +1 · Invalid/Timeout: -0.5 · Offensive: -2",
        });
      })
      .catch(() => {
        if (active) setLoadError("Could not load offline dictionary cache.");
      });
    return () => {
      active = false;
    };
  }, []);

  const usedWords = useMemo(() => {
    const s = new Set<string>();
    if (!match) return s;
    s.add(match.startingWord.toLowerCase());
    for (const m of match.moves) {
      if (m.isValid && !m.isOffensive) {
        s.add(m.displayWord.toLowerCase());
      }
    }
    return s;
  }, [match]);

  const recentEndings = useMemo(() => {
    if (!match) return [];
    return match.moves
      .filter((m) => m.isValid && m.displayWord.length >= 2)
      .slice(-4)
      .map((m) => m.displayWord[m.displayWord.length - 1].toLowerCase());
  }, [match]);

  const finalizeOfflineMatch = useCallback(async (finalMatch: ActiveOfflineMatch) => {
    const summary = rankPlayers(
      finalMatch.players.map((p, idx) => ({
        userId: p.id,
        displayName: p.displayName,
        turnOrder: idx + 1,
        score: p.score,
        validWords: p.validWords,
        invalidPenalties: p.invalidPenalties,
        offensivePenalties: p.offensivePenalties,
        timeouts: p.timeouts,
      }))
    );

    const winner = summary.isDraw
      ? null
      : summary.players.find((r) => r.userId === summary.winnerUserId)?.displayName ?? null;

    await saveLocalMatchHistory({
      id: finalMatch.id,
      mode: finalMatch.mode,
      botDifficulty: finalMatch.botDifficulty,
      wordTarget: finalMatch.wordTarget,
      successfulWordCount: finalMatch.successfulWordCount,
      winnerName: winner,
      isDraw: summary.isDraw,
      players: summary.players.map((r) => {
        const orig = finalMatch.players.find((p) => p.id === r.userId);
        return {
          displayName: r.displayName,
          avatarColor: orig?.avatarColor ?? "#1E2428",
          isBot: Boolean(orig?.isBot),
          score: r.score,
          validWords: r.validWords,
          finalRank: r.finalRank,
        };
      }),
      completedAt: new Date().toISOString(),
    });

    await clearActiveOfflineMatch();
    setFinishedRankings({ isDraw: summary.isDraw, rankings: summary.players });
  }, []);

  const commitTurn = useCallback(
    (rawWord: string, isTimeout: boolean) => {
      if (!match || !dictionary || finishedRankings) return;

      const activePlayer = match.players[match.activePlayerIndex];
      const nextIdx = nextTurnIndex(match.activePlayerIndex, match.players.length);
      const nextPlayer = match.players[nextIdx];

      let moveEntry: OfflineMoveEntry;
      let delta: number;
      let isValid = false;
      let isOffensive = false;
      let nextWord = match.currentWord;
      let nextLetter = match.requiredLetter;
      let nextAccepted = match.successfulWordCount;

      if (isTimeout) {
        delta = SCORE_RULES.TIMEOUT;
        moveEntry = {
          id: match.turnSeq,
          turnSeq: match.turnSeq,
          playerId: activePlayer.id,
          authorName: activePlayer.displayName,
          displayWord: "Time expired",
          isValid: false,
          isOffensive: false,
          isTimeout: true,
          resultCode: "TIMEOUT",
          scoreDelta: delta,
        };
        setShakeKey((k) => k + 1);
        setFeedback({
          tone: "penalty",
          title: `Time expired (${fmtDelta(delta)})`,
          detail: `${activePlayer.displayName} ran out of time. Next letter: "${match.requiredLetter}".`,
        });
      } else {
        // Exact same game-engine validation for humans AND bots
        const outcome = validateMove({
          rawWord,
          requiredLetter: match.requiredLetter,
          usedWords,
          minWordLength: match.minWordLength,
          dictionary,
        });
        delta = outcome.scoreDelta;
        isValid = outcome.isValid;
        isOffensive = outcome.isOffensive;
        if (isValid) {
          nextWord = outcome.displayWord;
          nextLetter = outcome.nextRequiredLetter;
          nextAccepted += 1;
        } else {
          setShakeKey((k) => k + 1);
        }
        moveEntry = {
          id: match.turnSeq,
          turnSeq: match.turnSeq,
          playerId: activePlayer.id,
          authorName: activePlayer.displayName,
          displayWord: isOffensive ? REMOVED_WORD_LABEL : outcome.displayWord,
          isValid,
          isOffensive,
          isTimeout: false,
          resultCode: outcome.code,
          scoreDelta: delta,
        };
        setFeedback({
          tone: isOffensive ? "offensive" : isValid ? "correct" : "wrong",
          title: `${outcome.title} (${fmtDelta(delta)})`,
          detail: outcome.detail,
        });
      }

      const updatedPlayers = match.players.map((p, idx) => {
        if (idx !== match.activePlayerIndex) return p;
        return {
          ...p,
          score: applyScoreDelta(p.score, delta),
          streak: isValid ? p.streak + 1 : 0,
          validWords: p.validWords + (isValid ? 1 : 0),
          invalidPenalties: p.invalidPenalties + (!isValid && !isOffensive && !isTimeout ? 1 : 0),
          offensivePenalties: p.offensivePenalties + (isOffensive ? 1 : 0),
          timeouts: p.timeouts + (isTimeout ? 1 : 0),
        };
      });

      const updatedMatch: ActiveOfflineMatch = {
        ...match,
        players: updatedPlayers,
        moves: [...match.moves, moveEntry],
        currentWord: nextWord,
        requiredLetter: nextLetter,
        successfulWordCount: nextAccepted,
        turnSeq: match.turnSeq + 1,
        activePlayerIndex: nextIdx,
        updatedAt: new Date().toISOString(),
      };

      setMatch(updatedMatch);
      setInput("");
      setTimeLeft(updatedMatch.turnTimerSeconds || 20);

      if (updatedMatch.successfulWordCount >= updatedMatch.wordTarget) {
        void finalizeOfflineMatch(updatedMatch);
        return;
      }

      void saveActiveOfflineMatch(updatedMatch);
      if (updatedMatch.passThePhone && !nextPlayer.isBot) {
        setHandoffReady(false);
      } else {
        inputRef.current?.focus();
      }
    },
    [dictionary, finalizeOfflineMatch, finishedRankings, match, usedWords]
  );

  // Turn countdown (pauses during pass-the-phone screen, bot thinking, or pause)
  const activePlayer = match?.players[match.activePlayerIndex];
  const timerEnabled = Boolean(match && match.turnTimerSeconds > 0);
  const commitRef = useRef(commitTurn);
  useEffect(() => {
    commitRef.current = commitTurn;
  }, [commitTurn]);

  useEffect(() => {
    if (
      !match ||
      !dictionary ||
      !timerEnabled ||
      paused ||
      !handoffReady ||
      activePlayer?.isBot ||
      finishedRankings
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          window.setTimeout(() => commitRef.current("", true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activePlayer?.isBot, dictionary, finishedRankings, handoffReady, match, paused, timerEnabled]);

  // Deterministic local Bot turn (Easy / Medium / Hard)
  useEffect(() => {
    if (
      !match ||
      !dictionary ||
      !botIndex ||
      !activePlayer?.isBot ||
      paused ||
      finishedRankings
    ) {
      return;
    }

    const delayMs = activePlayer.difficulty === "hard" ? 650 : 800;
    const t = window.setTimeout(() => {
      const picked = pickBotWord({
        requiredLetter: match.requiredLetter,
        usedWords,
        difficulty: activePlayer.difficulty ?? "medium",
        dictionary,
        index: botIndex,
        minWordLength: match.minWordLength,
        recentEndings,
      });

      if (!picked) {
        void finalizeOfflineMatch(match);
        return;
      }
      commitRef.current(picked, false);
    }, delayMs);

    return () => window.clearTimeout(t);
  }, [
    activePlayer,
    botIndex,
    dictionary,
    finalizeOfflineMatch,
    finishedRankings,
    match,
    paused,
    recentEndings,
    usedWords,
  ]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activePlayer || activePlayer.isBot || !handoffReady) return;
    commitTurn(input, false);
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <Card className="w-full max-w-md text-center">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[var(--danger)]" />
          <h1 className="font-heading text-xl font-extrabold text-[var(--text)]">
            No active offline match
          </h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">{loadError}</p>
          <Link
            href="/offline"
            className={buttonClassName({ variant: "primary", size: "md", className: "mt-5" })}
          >
            Go to Offline Hub
          </Link>
        </Card>
      </div>
    );
  }

  if (!match || !dictionary) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="h-72 w-full max-w-3xl animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </div>
    );
  }

  // Local Match Completed Screen
  if (finishedRankings) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-10">
        <div className="mx-auto max-w-2xl space-y-5">
          <Card padding="lg" className="bg-tile-grid text-center">
            <div className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-[16px] bg-[var(--accent)] text-[var(--accent-ink)]">
              <Trophy className="h-8 w-8" aria-hidden="true" />
            </div>
            <Badge variant={finishedRankings.isDraw ? "yellow" : "green"}>
              {finishedRankings.isDraw ? "Draw" : "Match Complete"}
            </Badge>
            <h1 className="mt-2 font-heading text-3xl font-extrabold text-[var(--text)]">
              {finishedRankings.isDraw
                ? "It's a tie!"
                : `${finishedRankings.rankings[0].displayName} wins!`}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              {match.successfulWordCount}/{match.wordTarget} valid words · Saved locally to this device only.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Link href="/offline" className={buttonClassName({ variant: "primary", size: "lg" })}>
                <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" />
                Play Again
              </Link>
              <Link href="/" className={buttonClassName({ variant: "outline", size: "lg" })}>
                Home
              </Link>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-heading text-base font-bold text-[var(--text)]">
              Final Standings
            </h2>
            <ul className="space-y-2.5">
              {finishedRankings.rankings.map((p) => {
                const orig = match.players.find((mp) => mp.id === p.userId);
                return (
                  <li
                    key={p.userId}
                    className={cn(
                      "flex items-center justify-between rounded-[14px] border px-4 py-3",
                      p.finalRank === 1
                        ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/50"
                        : "border-[var(--border)] bg-[var(--bg)]"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold tabular-nums">
                        #{p.finalRank}
                      </span>
                      <span
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full font-heading text-xs font-extrabold text-white"
                        style={{ backgroundColor: orig?.avatarColor ?? "#1E2428" }}
                      >
                        {orig?.isBot ? <Bot className="h-4 w-4" /> : getInitials(p.displayName)}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--text)]">{p.displayName}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {p.validWords} valid · {p.invalidPenalties + p.timeouts} penalties
                        </p>
                      </div>
                    </div>
                    <span className={cn("font-heading text-2xl font-extrabold tabular-nums", p.score < 0 ? "text-[var(--danger)]" : "text-[var(--text)]")}>
                      {fmt(p.score)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    );
  }

  // Pass-the-phone handoff screen
  if (!handoffReady && activePlayer) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] bg-tile-grid p-6">
        <Card padding="lg" className="w-full max-w-sm text-center">
          <span
            className="mx-auto mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full font-heading text-xl font-extrabold text-white shadow-lg"
            style={{ backgroundColor: activePlayer.avatarColor }}
          >
            {getInitials(activePlayer.displayName)}
          </span>
          <Badge variant="blue">
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Pass the phone
          </Badge>
          <h1 className="mt-3 font-heading text-2xl font-extrabold text-[var(--text)]">
            {activePlayer.displayName}&apos;s turn
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Previous word: <strong className="uppercase">{match.currentWord}</strong> · Start with{" "}
            <strong className="text-[var(--accent-strong)]">{match.requiredLetter}</strong>
          </p>
          <WordMeaningBn word={match.currentWord} variant="stage" className="mt-2" />
          <Button
            variant="primary"
            size="lg"
            fullWidth
            className="mt-6"
            onClick={() => {
              setHandoffReady(true);
              window.setTimeout(() => inputRef.current?.focus(), 60);
            }}
          >
            I&apos;m Ready
          </Button>
        </Card>
      </div>
    );
  }

  const showHistory = match.showHistory !== false;
  const historyMessages = match.moves.map((mv) => {
    const player = match.players.find((p) => p.id === mv.playerId);
    const isSingleHuman = match.mode === "bot" && !player?.isBot;
    return {
      id: mv.id,
      turnSeq: mv.turnSeq,
      word: mv.displayWord,
      authorName: mv.authorName,
      isOwn: isSingleHuman,
      isBot: Boolean(player?.isBot),
      isValid: mv.isValid,
      isOffensive: mv.isOffensive,
      isTimeout: mv.isTimeout,
      scoreDelta: mv.scoreDelta,
    };
  });

  const feedbackStyles: Record<FeedbackTone, string> = {
    idle: "border-[var(--border)] bg-[var(--surface-subtle)]/70 text-[var(--text-body)]",
    correct: "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]",
    wrong: "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)]",
    offensive: "border-[var(--danger)]/60 bg-[var(--danger-soft)] text-[var(--danger)]",
    penalty: "border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)]",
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
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              href="/offline"
              aria-label="Back to offline hub"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </Link>
            <div className="hidden sm:block">
              <BrandLogo size="sm" />
            </div>
            <Badge
              variant={match.mode === "bot" ? "yellow" : "neutral"}
              className="max-w-[140px] truncate sm:max-w-none"
            >
              {match.mode === "bot" ? `Bot · ${match.botDifficulty}` : "Local Match"}
            </Badge>
          </div>

          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              Accepted {match.successfulWordCount}/{match.wordTarget}
            </span>
            <ProgressBar
              value={match.successfulWordCount}
              max={match.wordTarget}
              tone="primary"
              className="w-32"
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {timerEnabled && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Resume timer" : "Pause timer"}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] text-[var(--text-body)]"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="px-2.5 sm:px-3.5"
              leftIcon={<Flag className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void finalizeOfflineMatch(match)}
            >
              <span className="hidden sm:inline">Finish</span>
              <span className="sm:hidden">End</span>
            </Button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-4 pb-32 sm:px-6 sm:py-6 md:pb-8 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6"
      >
        <section className="grid grid-cols-2 gap-2.5 lg:hidden">
          {match.players.map((p, idx) => (
            <div
              key={p.id}
              className={cn(
                "flex items-center justify-between gap-2 rounded-[14px] border bg-[var(--surface)] px-3 py-2.5",
                idx === match.activePlayerIndex
                  ? "border-[var(--primary)] shadow-[0_0_0_2px_var(--primary-soft)]"
                  : "border-[var(--border)]"
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                  style={{ backgroundColor: p.avatarColor }}
                >
                  {p.isBot ? <Bot className="h-3.5 w-3.5" /> : getInitials(p.displayName)}
                </span>
                <span className="truncate text-xs font-bold">{p.displayName}</span>
              </div>
              <span className={cn("font-heading text-lg font-extrabold tabular-nums", p.score < 0 && "text-[var(--danger)]")}>
                {fmt(p.score)}
              </span>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-4 lg:col-span-8">
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)]/55 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="inline-flex h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: activePlayer?.avatarColor }}
                />
                <span className="truncate font-heading text-sm font-extrabold uppercase tracking-[0.04em]">
                  {activePlayer?.displayName}&apos;s Turn
                </span>
                {!showHistory && (
                  <Badge variant="outline" className="shrink-0">
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    History hidden
                  </Badge>
                )}
              </div>
              {timerEnabled ? (
                <CountdownRing remaining={timeLeft} total={match.turnTimerSeconds} size={52} />
              ) : (
                <Badge variant="neutral">Timer off</Badge>
              )}
            </div>

            <div className="bg-tile-grid flex flex-col items-center px-4 py-7 text-center sm:py-10">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Previous word
              </span>
              <p className="mt-1.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-heading text-2xl font-bold uppercase tracking-[0.08em] sm:text-4xl">
                {match.currentWord}
              </p>
              <WordMeaningBn
                word={match.currentWord}
                variant="stage"
                className="mt-2.5 max-w-md rounded-[8px] border border-[var(--border)] bg-[var(--surface)]/85 px-3 py-1.5"
              />
              <div className="my-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[var(--primary)]">
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
                <span>Start with</span>
                <ArrowRight className="h-4 w-4 rotate-90" aria-hidden="true" />
              </div>
              <div key={`${match.requiredLetter}-${match.turnSeq}`} className="animate-letter-swap">
                <LetterTile letter={match.requiredLetter} variant="hero" size="xl" />
              </div>
            </div>

            <div className="px-4 pb-4 sm:px-6">
              <div
                role="status"
                aria-live="polite"
                key={`${feedback.tone}-${feedback.title}-${shakeKey}`}
                className={cn(
                  "flex items-center gap-3 rounded-[12px] border px-3.5 py-2.5",
                  feedbackStyles[feedback.tone],
                  (feedback.tone === "wrong" || feedback.tone === "offensive" || feedback.tone === "penalty") && "animate-shake"
                )}
              >
                <FeedbackIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold leading-snug">{feedback.title}</p>
                  <p className="text-xs opacity-85">{feedback.detail}</p>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="hidden border-t border-[var(--border)] px-6 py-4 md:block"
            >
              <div className="flex gap-3">
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={activePlayer?.isBot}
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={
                    activePlayer?.isBot
                      ? `${activePlayer.displayName} is thinking...`
                      : `Type a word starting with "${match.requiredLetter}"...`
                  }
                  className="h-14 flex-1 rounded-[12px] border-2 border-[var(--border-strong)] bg-[var(--bg)] px-4 font-heading text-lg font-bold uppercase tracking-[0.04em] focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="xl"
                  disabled={activePlayer?.isBot}
                  className="h-14 min-w-[144px]"
                  rightIcon={<Send className="h-4.5 w-4.5" aria-hidden="true" />}
                >
                  Submit
                </Button>
              </div>
            </form>
          </Card>

          {showHistory && (
            <WordHistoryChat
              messages={historyMessages}
              startingWord={match.startingWord}
              maxHeightClass="max-h-[260px]"
              className="lg:hidden"
            />
          )}
        </section>

        <aside className="hidden space-y-4 lg:col-span-4 lg:block">
          <Card padding="sm">
            <h2 className="mb-3 font-heading text-sm font-bold">Scoreboard</h2>
            <div className="space-y-2.5">
              {match.players.map((p, idx) => (
                <div
                  key={p.id}
                  className={cn(
                    "flex items-center justify-between rounded-[14px] border p-3",
                    idx === match.activePlayerIndex
                      ? "border-[var(--primary)] bg-[var(--primary-soft)]/50"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-white"
                      style={{ backgroundColor: p.avatarColor }}
                    >
                      {p.isBot ? <Bot className="h-4 w-4" /> : getInitials(p.displayName)}
                    </span>
                    <div>
                      <p className="text-sm font-bold">{p.displayName}</p>
                      <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {p.validWords} valid · {p.invalidPenalties + p.timeouts} pen.
                      </p>
                    </div>
                  </div>
                  <span className={cn("font-heading text-2xl font-extrabold tabular-nums", p.score < 0 && "text-[var(--danger)]")}>
                    {fmt(p.score)}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          {showHistory && (
            <WordHistoryChat
              messages={historyMessages}
              startingWord={match.startingWord}
              maxHeightClass="max-h-[360px]"
            />
          )}
        </aside>
      </main>

      <form
        onSubmit={handleSubmit}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/97 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-xl gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={activePlayer?.isBot}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={`Start with "${match.requiredLetter}"...`}
            className="h-13 min-w-0 flex-1 rounded-[12px] border-2 border-[var(--border-strong)] bg-[var(--bg)] px-3.5 font-heading text-base font-bold uppercase focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
          />
          <Button type="submit" variant="primary" disabled={activePlayer?.isBot} className="h-13 px-5">
            Submit
          </Button>
        </div>
      </form>
    </div>
  );
}
