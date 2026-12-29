import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "subtle" | "bordered" | "interactive";
  padding?: "none" | "sm" | "md" | "lg";
}

const variantMap = {
  default:
    "bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-card)]",
  subtle: "bg-[var(--surface-subtle)] border border-[var(--border)]",
  bordered: "bg-[var(--surface)] border border-[var(--border-strong)]",
  interactive:
    "bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-card)] transition-[border-color,transform,box-shadow] duration-180 ease-out hover:border-[var(--border-strong)] hover:-translate-y-[1px]",
};

const paddingMap = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-7",
};

export function Card({
  variant = "default",
  padding = "md",
  className,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[16px]",
        variantMap[variant],
        paddingMap[padding],
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-start justify-between gap-3 mb-4", className)}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "font-heading text-lg font-bold leading-snug text-[var(--text)]",
        className
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]", className)}
      {...props}
    />
  );
}
