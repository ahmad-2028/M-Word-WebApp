import { cn } from "@/lib/cn";

interface BrandLogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({
  showTagline = false,
  size = "md",
  className,
}: BrandLogoProps) {
  const iconBox =
    size === "sm" ? "h-8 w-8" : size === "lg" ? "h-12 w-12" : "h-9 w-9";
  const textSize =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary)] text-white shadow-[0_2px_0_rgba(29,39,53,0.14)]",
          iconBox
        )}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="h-[68%] w-[68%]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M5 24V8.5C5 7.67157 5.67157 7 6.5 7H8.8C9.42 7 9.98 7.38 10.2 7.96L16 21L21.8 7.96C22.02 7.38 22.58 7 23.2 7H25.5C26.3284 7 27 7.67157 27 8.5V24"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="24.5" cy="23.5" r="3" fill="#F2BD52" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-heading font-extrabold whitespace-nowrap tracking-[-0.03em] text-[var(--text)]",
            textSize
          )}
        >
          M<span className="text-[var(--primary)]">-</span>Word
        </span>
        {showTagline && (
          <span className="mt-1 text-[11px] font-medium tracking-[0.01em] text-[var(--text-muted)]">
            One word leads to another.
          </span>
        )}
      </span>
    </span>
  );
}
