import { useId } from "react";
import { cn } from "@/lib/cn";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className,
}: SwitchProps) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-center justify-between gap-4 select-none",
        disabled && "cursor-not-allowed opacity-60",
        className
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[var(--text)]">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-muted)]">
            {description}
          </span>
        )}
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          className={cn(
            "h-6 w-11 rounded-[10px] border transition-colors duration-150 ease-out",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--primary)]",
            checked
              ? "border-[var(--primary)] bg-[var(--primary)]"
              : "border-[var(--border-strong)] bg-[var(--surface-subtle)]"
          )}
        />
        <span
          className={cn(
            "pointer-events-none absolute left-0.5 h-5 w-5 rounded-[8px] bg-white shadow-sm transition-transform duration-150 ease-out",
            checked ? "translate-x-5" : "translate-x-0"
          )}
        />
      </span>
    </label>
  );
}
