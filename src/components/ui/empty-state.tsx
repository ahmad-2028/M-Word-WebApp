import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)]/50 px-6 py-9 text-center",
        className
      )}
    >
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-[12px] bg-[var(--surface)] text-[var(--primary)] shadow-xs border border-[var(--border)]">
        {icon}
      </div>
      <h3 className="font-heading text-sm font-bold text-[var(--text)]">
        {title}
      </h3>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
