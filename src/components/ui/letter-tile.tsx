import { cn } from "@/lib/cn";

export interface LetterTileProps {
  letter: string;
  variant?: "hero" | "primary" | "accent" | "neutral" | "success" | "danger";
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const variantClasses = {
  hero: "bg-[var(--primary)] text-[var(--primary-ink)] shadow-[var(--shadow-tile)] border border-[var(--accent)]/40",
  primary:
    "bg-[var(--primary-soft)] text-[var(--text)] border border-[var(--border-strong)]",
  accent:
    "bg-[var(--accent)] text-[var(--accent-ink)] shadow-[0_2px_0_rgba(92,66,18,0.22)] border border-black/5",
  neutral:
    "bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] shadow-[0_2px_0_rgba(30,36,40,0.08)]",
  success:
    "bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30",
  danger:
    "bg-[var(--danger-soft)] text-[var(--danger)] border border-[var(--danger)]/30",
};

const sizeClasses = {
  sm: "h-8 w-8 rounded-[8px] text-sm",
  md: "h-11 w-11 rounded-[10px] text-lg",
  lg: "h-16 w-16 rounded-[12px] text-3xl",
  xl: "h-22 w-22 sm:h-24 sm:w-24 rounded-[16px] text-5xl sm:text-6xl",
};

export function LetterTile({
  letter,
  variant = "neutral",
  size = "md",
  className,
}: LetterTileProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-heading font-bold uppercase select-none leading-none",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
    >
      {letter.slice(0, 1)}
    </span>
  );
}
