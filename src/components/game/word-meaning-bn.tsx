"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getLocalBengaliInfo,
  lookupBengaliInfo,
  type BengaliWordInfo,
} from "@/lib/bn-glossary";
import { cn } from "@/lib/cn";

export interface WordMeaningBnProps {
  word: string;
  /**
   * - `stage`: Displayed beneath the hero/current chain word with labels (উচ্চারণ · অর্থ)
   * - `compact`: Displayed beneath words in Word Chain / Match History lists
   * - `inline`: Tiny subtitle beneath result chips or hero example words
   */
  variant?: "stage" | "compact" | "inline";
  /** Disable remote API enrichment (useful for static showcase words) */
  localOnly?: boolean;
  className?: string;
}

export function WordMeaningBn({
  word,
  variant = "compact",
  localOnly = false,
  className,
}: WordMeaningBnProps) {
  const normalized = word.trim().toLowerCase().replace(/[^a-z]/g, "");
  const localInfo = useMemo(() => getLocalBengaliInfo(normalized), [normalized]);
  const [remote, setRemote] = useState<{
    word: string;
    info: BengaliWordInfo;
  } | null>(null);

  useEffect(() => {
    if (localOnly || !normalized || normalized.length < 2) return;
    if (
      localInfo &&
      (localInfo.source === "local" || (localInfo.source === "cache" && localInfo.meaning))
    ) {
      return;
    }

    let active = true;
    void lookupBengaliInfo(normalized).then((resolved) => {
      if (active && resolved) {
        setRemote({ word: normalized, info: resolved });
      }
    });
    return () => {
      active = false;
    };
  }, [normalized, localOnly, localInfo]);

  const info =
    remote && remote.word === normalized ? remote.info : localInfo;

  if (!info || (!info.pronunciation && !info.meaning)) return null;

  if (variant === "stage") {
    return (
      <div
        lang="bn"
        className={cn(
          "font-bengali flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[13px] leading-snug text-[var(--text-body)]",
          className
        )}
      >
        {info.pronunciation && (
          <span>
            <span className="text-[var(--text-muted)]">উচ্চারণ:</span>{" "}
            <strong className="font-semibold text-[var(--text)]">
              {info.pronunciation}
            </strong>
          </span>
        )}
        {info.pronunciation && info.meaning && (
          <span className="text-[var(--border-strong)]" aria-hidden="true">
            ·
          </span>
        )}
        {info.meaning && (
          <span>
            <span className="text-[var(--text-muted)]">অর্থ:</span>{" "}
            <strong className="font-semibold text-[var(--accent-strong)]">
              {info.meaning}
            </strong>
          </span>
        )}
      </div>
    );
  }

  if (variant === "inline") {
    return (
      <span
        lang="bn"
        className={cn(
          "font-bengali block text-[11px] leading-snug text-[var(--text-muted)]",
          className
        )}
      >
        {info.pronunciation}
        {info.meaning ? ` · ${info.meaning}` : ""}
      </span>
    );
  }

  // compact (default for history lists)
  return (
    <p
      lang="bn"
      className={cn(
        "font-bengali mt-0.5 truncate text-[11px] leading-snug text-[var(--text-muted)]",
        className
      )}
    >
      <span className="font-medium text-[var(--text-body)]">
        {info.pronunciation}
      </span>
      {info.meaning ? (
        <>
          <span className="mx-1 opacity-55" aria-hidden="true">
            ·
          </span>
          <span>{info.meaning}</span>
        </>
      ) : null}
    </p>
  );
}
