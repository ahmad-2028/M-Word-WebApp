import { Info } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

export interface PreviewBannerProps {
  message: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}

/**
 * Keeps Phase 1 honest: marks UI surfaces whose live database/auth wiring
 * connects in Phases 2–5 without cluttering the tactile game aesthetic.
 */
export function PreviewBanner({
  message,
  actionHref,
  actionLabel,
  className,
}: PreviewBannerProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)]/75 px-3.5 py-2.5 text-xs text-[var(--text-body)]",
        className
      )}
    >
      <span className="inline-flex items-center gap-2">
        <Info className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {actionHref && actionLabel && (
        <Link
          href={actionHref}
          className="font-semibold text-[var(--primary)] underline-offset-2 hover:underline"
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
