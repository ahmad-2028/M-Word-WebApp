"use client";

import { EyeOff, MessageSquareText } from "lucide-react";
import { cn } from "@/lib/cn";

interface HistoryModeFieldProps {
  value: boolean;
  onChange: (showHistory: boolean) => void;
  compact?: boolean;
  legend?: string;
}

export function HistoryModeField({
  value,
  onChange,
  compact = false,
  legend = "Word history",
}: HistoryModeFieldProps) {
  const options = [
    {
      show: true,
      title: "Show history",
      desc: "Display earlier words like a chat feed during the match.",
      Icon: MessageSquareText,
    },
    {
      show: false,
      title: "Hide history",
      desc: "Keep earlier words hidden — only show the current word.",
      Icon: EyeOff,
    },
  ] as const;

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-[var(--text)]">{legend}</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {options.map(({ show, title, desc, Icon }) => {
          const active = value === show;
          return (
            <button
              key={String(show)}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(show)}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-[12px] border text-left transition-colors",
                compact ? "p-2.5" : "p-3.5",
                active
                  ? "border-[var(--primary)] bg-[var(--primary-soft)]/70"
                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex shrink-0 items-center justify-center rounded-[10px]",
                  compact ? "h-7 w-7" : "h-8 w-8",
                  active
                    ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                    : "bg-[var(--surface-subtle)] text-[var(--text-body)]"
                )}
              >
                <Icon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-[var(--text)]">{title}</span>
                {!compact && (
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                    {desc}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
