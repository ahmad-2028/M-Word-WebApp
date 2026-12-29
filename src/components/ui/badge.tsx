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
  blue: "bg-[var(--primary-soft)] text-[var(--primary)] border border-transparent",
  yellow:
    "bg-[var(--accent-soft)] text-[var(--accent-ink)] dark:text-[var(--accent)] border border-transparent",
  green:
    "bg-[var(--success-soft)] text-[var(--success)] border border-transparent",
  red: "bg-[var(--danger-soft)] text-[var(--danger)] border border-transparent",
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
        "inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold leading-none whitespace-nowrap",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
