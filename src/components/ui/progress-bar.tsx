import { cn } from "@/lib/cn";

export interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: "primary" | "accent" | "success" | "danger";
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

const toneBg = {
  primary: "bg-[var(--primary)]",
  accent: "bg-[var(--accent)]",
  success: "bg-[var(--success)]",
  danger: "bg-[var(--danger)]",
};

export function ProgressBar({
  value,
  max = 100,
  tone = "primary",
  label,
  size = "sm",
  className,
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={label}
      className={cn(
        "w-full overflow-hidden rounded-[8px] bg-[var(--surface-subtle)]",
        size === "sm" ? "h-2" : "h-3",
        className
      )}
    >
      <div
        className={cn(
          "h-full rounded-[8px] transition-[width,background-color] duration-200 ease-out",
          toneBg[tone]
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
