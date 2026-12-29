"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bot,
  CheckCircle2,
  Download,
  History,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Trophy,
  WifiOff,
} from "lucide-react";
import type { BotDifficulty } from "@/core/game-engine";
import {
  WORD_TARGET_MAX,
  WORD_TARGET_MIN,
  WORD_TARGET_PRESETS,
} from "@/lib/room-types";
import {
  clearActiveOfflineMatch,
  clearLocalMatchHistory,
  getActiveOfflineMatch,
  getCachedDictionary,
  getLocalMatchHistory,
  LOCAL_AVATAR_COLORS,
  saveActiveOfflineMatch,
  saveLocalProfile,
  type ActiveOfflineMatch,
  type LocalMatchHistoryRecord,
} from "@/lib/offline-db";
import { loadOfflineDictionaryWithIndex } from "@/lib/dictionary-client";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { HistoryModeField } from "@/components/game/history-mode-field";
import { cn } from "@/lib/cn";

const STARTER_WORDS = [
  "APPLE",
  "BRIDGE",
  "CANDLE",
  "DRAGON",
  "FOREST",
  "GARDEN",
  "HARBOR",
  "ISLAND",
  "LANTERN",
  "MEADOW",
  "PLANET",
  "SILVER",
  "TEMPLE",
  "VALLEY",
  "WINDOW",
];

interface PlayerDraft {
  id: string;
  displayName: string;
  avatarColor: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function fmtScore(val: number): string {
  const r = Math.round(val * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function OfflineHubInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { notify } = useToast();

  const initialTab = search.get("tab") === "bot" ? "bot" : "local";
  const [tab, setTab] = useState<"local" | "bot">(initialTab);

  // Offline dictionary cache status
  const [dictReady, setDictReady] = useState(false);
  const [dictCount, setDictCount] = useState(0);
  const [dictBusy, setDictBusy] = useState(false);

  // Interrupted match & local history
  const [resumeMatch, setResumeMatch] = useState<ActiveOfflineMatch | null>(null);
  const [history, setHistory] = useState<LocalMatchHistoryRecord[]>([]);

  // Local multiplayer config
  const [players, setPlayers] = useState<PlayerDraft[]>([
    { id: "p1", displayName: "Player 1", avatarColor: LOCAL_AVATAR_COLORS[0] },
    { id: "p2", displayName: "Player 2", avatarColor: LOCAL_AVATAR_COLORS[1] },
  ]);
  const [passThePhone, setPassThePhone] = useState(true);

  // Bot mode config
  const [humanName, setHumanName] = useState("You");
  const [humanColor, setHumanColor] = useState<string>(LOCAL_AVATAR_COLORS[0]);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");

  // Shared match settings
  const [wordTarget, setWordTarget] = useState<number>(25);
  const [useCustomTarget, setUseCustomTarget] = useState(false);
  const [customTarget, setCustomTarget] = useState("40");
  const [timer, setTimer] = useState<0 | 15 | 20 | 30>(20);
  const [minWordLength, setMinWordLength] = useState(2);
  const [showHistory, setShowHistory] = useState(true);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getCachedDictionary(),
      getActiveOfflineMatch(),
      getLocalMatchHistory(),
    ]).then(([cached, pendingMatch, pastMatches]) => {
      if (!active) return;
      if (cached && cached.wordCount > 1000) {
        setDictReady(true);
        setDictCount(cached.wordCount);
      }
      if (pendingMatch) setResumeMatch(pendingMatch);
      setHistory(pastMatches);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadDict = async () => {
    setDictBusy(true);
    try {
      const { dictionary } = await loadOfflineDictionaryWithIndex();
      setDictReady(true);
      setDictCount(dictionary.size);
      notify({
        title: "Offline dictionary ready",
        description: `${dictionary.size.toLocaleString()} English words cached locally with SHA-256 verification.`,
        tone: "success",
      });
    } catch {
      notify({
        title: "Could not download dictionary",
        description: "Check your connection once to cache the word list for offline play.",
        tone: "danger",
      });
    } finally {
      setDictBusy(false);
    }
  };

  const addPlayer = () => {
    if (players.length >= 6) return;
    const idx = players.length;
    setPlayers((prev) => [
      ...prev,
      {
        id: `p${Date.now()}-${idx}`,
        displayName: `Player ${idx + 1}`,
        avatarColor: LOCAL_AVATAR_COLORS[idx % LOCAL_AVATAR_COLORS.length],
      },
    ]);
  };

  const removePlayer = (id: string) => {
    if (players.length <= 2) return;
    setPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  const updatePlayer = (id: string, patch: Partial<PlayerDraft>) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const effectiveTarget = useCustomTarget ? Number(customTarget) : wordTarget;

  const handleStart = async () => {
    setError("");
    if (
      !Number.isInteger(effectiveTarget) ||
      effectiveTarget < WORD_TARGET_MIN ||
      effectiveTarget > WORD_TARGET_MAX
    ) {
      setError(`Word target must be between ${WORD_TARGET_MIN} and ${WORD_TARGET_MAX}.`);
      return;
    }

    setStarting(true);
    try {
      // Ensure dictionary is cached locally before entering match
      const { dictionary } = await loadOfflineDictionaryWithIndex();
      setDictReady(true);
      setDictCount(dictionary.size);

      const startingWord =
        STARTER_WORDS[Math.floor(Math.random() * STARTER_WORDS.length)];
      const requiredLetter = startingWord[startingWord.length - 1];

      let matchPlayers: ActiveOfflineMatch["players"];
      if (tab === "bot") {
        const cleanHuman = humanName.trim() || "You";
        await saveLocalProfile({
          id: "local-human",
          displayName: cleanHuman,
          avatarColor: humanColor,
          createdAt: new Date().toISOString(),
        }).catch(() => {});

        const botLabel =
          difficulty === "easy"
            ? "M-Word Bot (Easy)"
            : difficulty === "medium"
              ? "M-Word Bot (Medium)"
              : "M-Word Bot (Hard)";
        matchPlayers = [
          {
            id: "human-1",
            displayName: cleanHuman,
            avatarColor: humanColor,
            isBot: false,
            score: 0,
            validWords: 0,
            invalidPenalties: 0,
            offensivePenalties: 0,
            timeouts: 0,
            streak: 0,
          },
          {
            id: "bot-1",
            displayName: botLabel,
            avatarColor: "#D88B1C",
            isBot: true,
            difficulty,
            score: 0,
            validWords: 0,
            invalidPenalties: 0,
            offensivePenalties: 0,
            timeouts: 0,
            streak: 0,
          },
        ];
      } else {
        matchPlayers = players.map((p, idx) => ({
          id: p.id,
          displayName: p.displayName.trim() || `Player ${idx + 1}`,
          avatarColor: p.avatarColor,
          isBot: false,
          score: 0,
          validWords: 0,
          invalidPenalties: 0,
          offensivePenalties: 0,
          timeouts: 0,
          streak: 0,
        }));
        for (const p of matchPlayers) {
          await saveLocalProfile({
            id: p.id,
            displayName: p.displayName,
            avatarColor: p.avatarColor,
            createdAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      const activeMatch: ActiveOfflineMatch = {
        id: `offline-${Date.now()}`,
        mode: tab === "bot" ? "bot" : "local_multiplayer",
        botDifficulty: tab === "bot" ? difficulty : undefined,
        wordTarget: effectiveTarget,
        turnTimerSeconds: timer,
        minWordLength,
        passThePhone: tab === "local" ? passThePhone : false,
        showHistory,
        startingWord,
        currentWord: startingWord,
        requiredLetter,
        successfulWordCount: 0,
        turnSeq: 1,
        activePlayerIndex: 0,
        players: matchPlayers,
        moves: [],
        updatedAt: new Date().toISOString(),
      };

      await saveActiveOfflineMatch(activeMatch);
      router.push("/offline/play");
    } catch {
      setError("Could not initialize offline dictionary. Connect once to cache it locally.");
    } finally {
      setStarting(false);
    }
  };

  const handleDiscardResume = async () => {
    await clearActiveOfflineMatch();
    setResumeMatch(null);
    notify({ title: "Discarded saved local match", tone: "info" });
  };

  const handleClearHistory = async () => {
    await clearLocalMatchHistory();
    setHistory([]);
    notify({ title: "Local match history cleared", tone: "info" });
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow="Offline Mode"
        title="Play Offline"
        description="No Google login or internet connection required. All profiles and match history stay strictly on this device."
        actions={
          dictReady ? (
            <Badge variant="green">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {dictCount.toLocaleString()} words cached
            </Badge>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              loading={dictBusy}
              leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleDownloadDict()}
            >
              Cache Dictionary
            </Button>
          )
        }
      />

      {/* Interrupted match recovery banner */}
      {resumeMatch && (
        <Card className="mb-6 border-[var(--primary)]/40 bg-[var(--primary-soft)]/50">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
                <RotateCcw className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                Resume interrupted local match?
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-body)]">
                {resumeMatch.mode === "bot"
                  ? `Bot Match (${resumeMatch.botDifficulty})`
                  : `${resumeMatch.players.length}-player Local Match`}
                {" · "}
                {resumeMatch.successfulWordCount}/{resumeMatch.wordTarget} words accepted · Next letter:{" "}
                <strong>{resumeMatch.requiredLetter}</strong>
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" onClick={() => void handleDiscardResume()}>
                Discard
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => router.push("/offline/play")}
              >
                Resume Match
              </Button>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Mode setup */}
        <div className="space-y-5 lg:col-span-8">
          <div
            role="tablist"
            aria-label="Offline game mode"
            className="grid grid-cols-2 gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "local"}
              onClick={() => setTab("local")}
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] py-2.5 text-sm font-semibold transition-colors",
                tab === "local"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                  : "text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Local Multiplayer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "bot"}
              onClick={() => setTab("bot")}
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] py-2.5 text-sm font-semibold transition-colors",
                tab === "bot"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                  : "text-[var(--text-body)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              <Bot className="h-4 w-4" aria-hidden="true" />
              Play With Bot
            </button>
          </div>

          <Card className="space-y-6">
            {tab === "local" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-[var(--text)]">
                      Local Players ({players.length}/6)
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Two or more people taking turns on the same device.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={players.length >= 6}
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    onClick={addPlayer}
                  >
                    Add Player
                  </Button>
                </div>

                <ul className="space-y-3">
                  {players.map((p, idx) => (
                    <li
                      key={p.id}
                      className="flex flex-col gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--bg)] p-3.5 sm:flex-row sm:items-center"
                    >
                      <span
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-heading text-sm font-extrabold text-white"
                        style={{ backgroundColor: p.avatarColor }}
                      >
                        {getInitials(p.displayName || `P${idx + 1}`)}
                      </span>
                      <div className="flex-1">
                        <Input
                          value={p.displayName}
                          onChange={(e) => updatePlayer(p.id, { displayName: e.target.value })}
                          maxLength={24}
                          aria-label={`Player ${idx + 1} display name`}
                          placeholder={`Player ${idx + 1}`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 sm:justify-end">
                        <div className="flex gap-1.5">
                          {LOCAL_AVATAR_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Choose color ${hex}`}
                              aria-pressed={p.avatarColor === hex}
                              onClick={() => updatePlayer(p.id, { avatarColor: hex })}
                              className={cn(
                                "h-6 w-6 cursor-pointer rounded-full border-2 transition-transform",
                                p.avatarColor === hex
                                  ? "scale-110 border-[var(--text)]"
                                  : "border-transparent hover:scale-105"
                              )}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        {players.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removePlayer(p.id)}
                            aria-label={`Remove ${p.displayName}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)]/50 p-3.5">
                  <Switch
                    label="Pass-the-phone screen between turns"
                    description="Shows a quick handoff screen before each player's timer begins."
                    checked={passThePhone}
                    onChange={setPassThePhone}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--bg)] p-3.5 sm:flex-row sm:items-center">
                  <span
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-heading text-sm font-extrabold text-white"
                    style={{ backgroundColor: humanColor }}
                  >
                    {getInitials(humanName || "You")}
                  </span>
                  <div className="flex-1">
                    <Input
                      value={humanName}
                      onChange={(e) => setHumanName(e.target.value)}
                      maxLength={24}
                      label="Your local name"
                    />
                  </div>
                  <div className="flex gap-1.5 pt-1 sm:pt-5">
                    {LOCAL_AVATAR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Choose color ${hex}`}
                        onClick={() => setHumanColor(hex)}
                        className={cn(
                          "h-6 w-6 cursor-pointer rounded-full border-2",
                          humanColor === hex ? "scale-110 border-[var(--text)]" : "border-transparent"
                        )}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <fieldset className="space-y-2.5">
                  <legend className="text-sm font-semibold text-[var(--text)]">
                    Bot Difficulty (100% local deterministic engine)
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: "easy" as const,
                          title: "Easy",
                          desc: "Short, common English words with no complex strategy.",
                        },
                        {
                          id: "medium" as const,
                          title: "Medium",
                          desc: "Varied vocabulary that avoids repeating endings.",
                        },
                        {
                          id: "hard" as const,
                          title: "Hard",
                          desc: "Broad vocabulary choosing tricky endings strategically.",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = difficulty === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDifficulty(opt.id)}
                          className={cn(
                            "cursor-pointer rounded-[12px] border p-3.5 text-left transition-colors",
                            active
                              ? "border-[var(--primary)] bg-[var(--primary-soft)]/70"
                              : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                          )}
                        >
                          <p className="font-heading text-sm font-extrabold text-[var(--text)]">
                            {opt.title}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            )}

            {/* Shared word target & timer */}
            <div className="space-y-4 border-t border-[var(--border)] pt-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-[var(--text)]">
                  Word target
                </legend>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {WORD_TARGET_PRESETS.map((n) => {
                    const active = !useCustomTarget && wordTarget === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setUseCustomTarget(false);
                          setWordTarget(n);
                        }}
                        className={cn(
                          "cursor-pointer rounded-[11px] border py-2 text-sm font-semibold tabular-nums",
                          active
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                            : "border-[var(--border)] text-[var(--text-body)]"
                        )}
                      >
                        {n}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={useCustomTarget}
                    onClick={() => setUseCustomTarget(true)}
                    className={cn(
                      "cursor-pointer rounded-[11px] border py-2 text-sm font-semibold",
                      useCustomTarget
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] text-[var(--text-body)]"
                    )}
                  >
                    Custom
                  </button>
                </div>
                {useCustomTarget && (
                  <div className="pt-2 sm:max-w-xs">
                    <Input
                      type="number"
                      min={WORD_TARGET_MIN}
                      max={WORD_TARGET_MAX}
                      value={customTarget}
                      onChange={(e) => setCustomTarget(e.target.value)}
                      label={`Target (${WORD_TARGET_MIN}–${WORD_TARGET_MAX})`}
                    />
                  </div>
                )}
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-[var(--text)]">
                    Turn timer
                  </legend>
                  <div className="grid grid-cols-4 gap-2">
                    {([15, 20, 30, 0] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={timer === sec}
                        onClick={() => setTimer(sec)}
                        className={cn(
                          "cursor-pointer rounded-[11px] border py-2 text-xs font-semibold",
                          timer === sec
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                            : "border-[var(--border)] text-[var(--text-body)]"
                        )}
                      >
                        {sec === 0 ? "Off" : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-[var(--text)]">
                    Min word length
                  </legend>
                  <div className="grid grid-cols-4 gap-2">
                    {[2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={minWordLength === n}
                        onClick={() => setMinWordLength(n)}
                        className={cn(
                          "cursor-pointer rounded-[11px] border py-2 text-xs font-semibold tabular-nums",
                          minWordLength === n
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                            : "border-[var(--border)] text-[var(--text-body)]"
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>

              <HistoryModeField value={showHistory} onChange={setShowHistory} />
            </div>

            {error && (
              <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Stored locally only — never sent online
              </span>
              <Button
                variant="primary"
                size="lg"
                loading={starting}
                leftIcon={<Play className="h-4.5 w-4.5" aria-hidden="true" />}
                onClick={() => void handleStart()}
              >
                Start Offline Match
              </Button>
            </div>
          </Card>
        </div>

        {/* Right: Local match history */}
        <div className="lg:col-span-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Local Match History
                </CardTitle>
                <CardDescription>Saved on this device in IndexedDB.</CardDescription>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="cursor-pointer text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  Clear
                </button>
              )}
            </CardHeader>

            {history.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
                title="No offline matches yet"
                description="Completed local multiplayer and bot matches appear here."
              />
            ) : (
              <ul className="space-y-2.5">
                {history.slice(0, 10).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={item.mode === "bot" ? "yellow" : "blue"}>
                        {item.mode === "bot" ? `Bot · ${item.botDifficulty}` : "Local"}
                      </Badge>
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.successfulWordCount}/{item.wordTarget} words
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-[var(--text)]">
                      {item.isDraw ? "Draw" : `Winner: ${item.winnerName}`}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                      {item.players.map((p) => (
                        <span key={p.displayName} className="tabular-nums">
                          {p.displayName}: <strong>{fmtScore(p.score)}</strong>
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

export default function OfflinePage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="h-72 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
        </AppShell>
      }
    >
      <OfflineHubInner />
    </Suspense>
  );
}
