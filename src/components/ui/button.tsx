import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "accent"
  | "danger"
  | "success";

export type ButtonSize = "sm" | "md" | "lg" | "xl" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--primary)] text-[var(--primary-ink)] border border-transparent shadow-[0_1px_0_rgba(255,255,255,0.1)_inset,0_2px_0_rgba(0,0,0,0.2)] hover:bg-[var(--primary-hover)] active:translate-y-[1px] active:shadow-none",
  secondary:
    "bg-[var(--primary-soft)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] active:translate-y-[1px]",
  outline:
    "bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:border-[var(--text)]/40 active:translate-y-[1px]",
  ghost:
    "bg-transparent text-[var(--text-body)] border border-transparent hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] active:translate-y-[1px]",
  accent:
    "bg-[var(--accent)] text-[var(--accent-ink)] border border-transparent shadow-[0_2px_0_rgba(92,66,18,0.22)] hover:brightness-97 active:translate-y-[1px] active:shadow-none",
  danger:
    "bg-[var(--danger)] text-white border border-transparent shadow-[0_2px_0_rgba(110,24,26,0.22)] hover:brightness-95 active:translate-y-[1px] active:shadow-none",
  success:
    "bg-[var(--success)] text-white border border-transparent shadow-[0_2px_0_rgba(15,72,50,0.22)] hover:brightness-95 active:translate-y-[1px] active:shadow-none",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3.5 py-1.5 text-sm gap-1.5",
  md: "min-h-10.5 px-4.5 py-2 text-sm gap-2",
  lg: "min-h-12 px-5.5 py-2.5 text-[15px] gap-2",
  xl: "min-h-13.5 px-7 py-3 text-base gap-2.5",
  icon: "h-10 w-10 p-0",
};

export const buttonClassName = ({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}) =>
  cn(
    "inline-flex shrink-0 items-center justify-center rounded-[10px] font-semibold whitespace-nowrap select-none cursor-pointer",
    "transition-[background-color,border-color,color,transform,filter,box-shadow] duration-150 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-strong)]",
    "disabled:pointer-events-none disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    fullWidth && "w-full",
    className
  );

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      className,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClassName({ variant, size, fullWidth, className })}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  )
);
Button.displayName = "Button";
