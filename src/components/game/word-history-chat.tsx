"use client";

import { useEffect, useRef } from "react";
import { Bot, MessageSquareText } from "lucide-react";
import { REMOVED_WORD_LABEL } from "@/core/game-engine";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { WordMeaningBn } from "@/components/game/word-meaning-bn";
import { cn } from "@/lib/cn";

export interface WordHistoryMessage {
  id: string | number;
  turnSeq?: number;
  word: string;
  authorName: string;
  isOwn?: boolean;
  isBot?: boolean;
  isValid: boolean;
  isOffensive: boolean;
  isTimeout?: boolean;
  scoreDelta: number;
}

interface WordHistoryChatProps {
  messages: WordHistoryMessage[];
  startingWord?: string;
  title?: string;
  maxHeightClass?: string;
  className?: string;
}

function formatScore(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDelta(val: number): string {
  return val > 0 ? `+${formatScore(val)}` : formatScore(val);
}

function ChainWord({ word }: { word: string }) {
  const upper = word.toUpperCase();
  if (!upper) return null;
  const body = upper.length > 1 ? upper.slice(0, -1) : upper;
  const last = upper.length > 1 ? upper[upper.length - 1] : "";

  return (
    <span className="inline-flex items-center font-heading text-sm font-extrabold uppercase tracking-[0.06em] sm:text-[15px]">
      <span className="text-[var(--text)]">{body}</span>
      {last && (
        <span className="ml-0.5 inline-flex items-center justify-center rounded-[5px] bg-[var(--accent)] px-1 py-0 text-[12px] text-[var(--accent-ink)]">
          {last}
        </span>
      )}
    </span>
  );
}

export function WordHistoryChat({
  messages,
  startingWord,
  title = "Word History",
  maxHeightClass = "max-h-[360px]",
  className,
}: WordHistoryChatProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  const countLabel = `${messages.length} ${messages.length === 1 ? "word" : "words"}`;

  return (
    <Card padding="sm" className={cn("flex flex-col", className)}>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          <h2 className="font-heading text-sm font-bold text-[var(--text)]">{title}</h2>
        </div>
        <Badge variant="neutral">{countLabel}</Badge>
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Played words chat history"
        className={cn(
          "flex flex-col gap-2.5 overflow-y-auto pr-1 scroll-smooth",
          maxHeightClass
        )}
      >
        {startingWord && (
          <div className="flex justify-center py-0.5">
            <div className="inline-flex flex-col items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-1 text-center">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Started with{" "}
                <strong className="font-heading font-extrabold uppercase tracking-[0.06em] text-[var(--text)]">
                  {startingWord}
                </strong>
              </span>
            </div>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg)]/60 px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Words played in this match will appear here like a chat.
          </div>
        ) : (
          messages.map((mv) => {
            const isOwn = Boolean(mv.isOwn);
            const bubbleTone = mv.isOffensive
              ? "border-[var(--danger)]/45 bg-[var(--danger-soft)]/70"
              : mv.isValid
                ? isOwn
                  ? "border-[var(--primary)]/30 bg-[var(--primary-soft)]/65"
                  : "border-[var(--border)] bg-[var(--bg)]"
                : "border-[var(--accent)]/45 bg-[var(--accent-soft)]/45";

            return (
              <div
                key={mv.id}
                className={cn(
                  "flex flex-col",
                  isOwn ? "items-end" : "items-start"
                )}
              >
                <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  {!isOwn && mv.isBot && (
                    <Bot className="h-3 w-3 text-[var(--accent-strong)]" aria-hidden="true" />
                  )}
                  <span className="max-w-[160px] truncate">
                    {isOwn ? "You" : mv.authorName}
                  </span>
                  {mv.turnSeq !== undefined && (
                    <span className="tabular-nums opacity-70">#{mv.turnSeq}</span>
                  )}
                </div>

                <div
                  className={cn(
                    "max-w-[88%] rounded-[14px] border px-3 py-2 shadow-2xs transition-colors",
                    isOwn ? "rounded-br-[4px]" : "rounded-bl-[4px]",
                    bubbleTone
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      {mv.isValid && !mv.isOffensive ? (
                        <ChainWord word={mv.word} />
                      ) : (
                        <span className="text-xs font-bold text-[var(--danger)]">
                          {mv.isOffensive ? REMOVED_WORD_LABEL : mv.word}
                        </span>
                      )}
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                        mv.scoreDelta > 0
                          ? "bg-[var(--success-soft)] text-[var(--success)]"
                          : "bg-[var(--danger-soft)] text-[var(--danger)]"
                      )}
                    >
                      {formatDelta(mv.scoreDelta)}
                    </span>
                  </div>

                  {mv.isValid && !mv.isOffensive && (
                    <WordMeaningBn
                      word={mv.word}
                      variant="compact"
                      className="mt-1"
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
