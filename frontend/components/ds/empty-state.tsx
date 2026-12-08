import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] px-6 text-center",
        compact ? "py-8" : "py-12 sm:py-16",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      />
      {Icon ? (
        <span className="relative mb-4 grid h-12 w-12 place-items-center rounded-full border border-primary/30 bg-primary/10 text-primary">
          <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </span>
      ) : null}
      <p className="serif relative text-[19px] text-text">{title}</p>
      {description ? (
        <p className="relative mt-2 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="relative mt-5">{action}</div> : null}
    </div>
  );
}
