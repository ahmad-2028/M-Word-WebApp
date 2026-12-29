import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
  inputSize?: "md" | "lg";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      leftSlot,
      rightSlot,
      inputSize = "md",
      className,
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const messageId = `${inputId}-msg`;
    const hasMessage = Boolean(error || helperText);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-[var(--text)]"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftSlot && (
            <span className="pointer-events-none absolute left-3.5 inline-flex items-center text-[var(--text-muted)]">
              {leftSlot}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={hasMessage ? messageId : undefined}
            className={cn(
              "w-full rounded-[12px] border bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)]",
              "transition-[border-color,box-shadow,background-color] duration-150 ease-out",
              "focus:outline-none focus-visible:border-[var(--primary)] focus-visible:ring-3 focus-visible:ring-[var(--primary-soft)]",
              "disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:opacity-65",
              error
                ? "border-[var(--danger)] focus-visible:border-[var(--danger)] focus-visible:ring-[var(--danger-soft)]"
                : "border-[var(--border)] hover:border-[var(--border-strong)]",
              inputSize === "lg" ? "h-13 px-4 text-base" : "h-11 px-3.5 text-sm",
              Boolean(leftSlot) && (inputSize === "lg" ? "pl-11" : "pl-10"),
              Boolean(rightSlot) && (inputSize === "lg" ? "pr-11" : "pr-10"),
              className
            )}
            {...props}
          />
          {rightSlot && (
            <span className="absolute right-3 inline-flex items-center">
              {rightSlot}
            </span>
          )}
        </div>
        {error ? (
          <p
            id={messageId}
            className="text-xs font-medium text-[var(--danger)]"
            role="alert"
          >
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-[var(--text-muted)]">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = "Input";
