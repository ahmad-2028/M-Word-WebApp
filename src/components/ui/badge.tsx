import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant =
  | "neutral"
  | "blue"
  | "yellow"
  | "green"
  | "red"
  | "outline";

const styles: Record<BadgeVariant, string> = {
  neutral:
    "bg-[var(--surface-subtle)] text-[var(--text-body)] border border-[var(--border)]",
  blue: "bg-[var(--primary-soft)] text-[var(--text)] border border-[var(--border-strong)]/60",
  yellow:
    "bg-[var(--accent-soft)] text-[var(--accent-strong)] border border-[var(--accent)]/35",
  green:
    "bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/25",
  red: "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/25",
  outline:
    "bg-transparent text-[var(--text-muted)] border border-[var(--border-strong)]",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({
  variant = "neutral",
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[11px] font-semibold tracking-[0.02em] leading-none whitespace-nowrap",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
