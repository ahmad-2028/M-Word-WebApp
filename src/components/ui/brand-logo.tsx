import { cn } from "@/lib/cn";

interface BrandLogoProps {
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "wordmark" | "mark";
  className?: string;
}

export function BrandLogo({
  showTagline = false,
  size = "md",
  variant = "wordmark",
  className,
}: BrandLogoProps) {
  const heightClass =
    variant === "mark"
      ? size === "sm"
        ? "h-8 w-8"
        : size === "lg"
          ? "h-12 w-12"
          : "h-9 w-9"
      : size === "sm"
        ? "h-7 w-auto"
        : size === "lg"
          ? "h-12 w-auto"
          : "h-8.5 w-auto";

  const lightSrc =
    variant === "mark"
      ? "/images/logo-mark-light.png"
      : "/images/logo-wordmark-light.png";
  const darkSrc =
    variant === "mark"
      ? "/images/logo-mark-dark.png"
      : "/images/logo-wordmark-dark.png";

  const dimensions =
    variant === "mark" ? { width: 256, height: 256 } : { width: 529, height: 160 };

  return (
    <span className={cn("inline-flex flex-col items-start select-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={lightSrc}
        alt="M-Word"
        width={dimensions.width}
        height={dimensions.height}
        className={cn("logo-img-light object-contain", heightClass)}
        decoding="async"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={darkSrc}
        alt="M-Word"
        width={dimensions.width}
        height={dimensions.height}
        className={cn("logo-img-dark object-contain", heightClass)}
        decoding="async"
      />
      {showTagline && (
        <span className="mt-1.5 text-[11px] font-medium tracking-[0.04em] text-[var(--text-muted)]">
          One word leads to another.
        </span>
      )}
    </span>
  );
}
