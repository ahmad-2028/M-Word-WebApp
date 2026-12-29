import { cn } from "@/lib/cn";

export interface CountdownRingProps {
  remaining: number;
  total: number;
  size?: number;
  className?: string;
}

export function CountdownRing({
  remaining,
  total,
  size = 64,
  className,
}: CountdownRingProps) {
  const safeTotal = total > 0 ? total : 1;
  const clamped = Math.max(0, Math.min(safeTotal, remaining));
  const strokeWidth = size >= 64 ? 5 : 4;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / safeTotal);

  const isCritical = clamped <= 5;
  const isWarning = !isCritical && clamped <= 10;

  const strokeColor = isCritical
    ? "var(--danger)"
    : isWarning
      ? "var(--accent)"
      : "var(--primary)";

  const textColor = isCritical
    ? "text-[var(--danger)]"
    : isWarning
      ? "text-[#B57B05] dark:text-[var(--accent)]"
      : "text-[var(--text)]";

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        className
      )}
      style={{ width: size, height: size }}
      aria-label={`${Math.ceil(clamped)} seconds remaining`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset,stroke] duration-200 ease-linear"
        />
      </svg>
      <span
        className={cn(
          "absolute font-heading text-lg font-extrabold tabular-nums leading-none",
          size < 56 && "text-sm",
          textColor
        )}
      >
        {Math.ceil(clamped)}
      </span>
    </div>
  );
}
