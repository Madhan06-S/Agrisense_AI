import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone = "default" | "primary" | "success" | "warning" | "danger" | "info";

const toneText: Record<StatTone, string> = {
  default: "text-text",
  primary: "text-primary",
  success: "text-ok",
  warning: "text-warning",
  danger: "text-problem",
  info: "text-info",
};

const toneIcon: Record<StatTone, string> = {
  default: "bg-surface-2 text-muted",
  primary: "bg-primary-soft text-primary",
  success: "bg-ok-soft text-ok",
  warning: "bg-warning-soft text-warning",
  danger: "bg-problem-soft text-problem",
  info: "bg-info-soft text-info",
};

interface StatTileProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  href?: string;
  className?: string;
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  href,
  className,
}: StatTileProps) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted">{label}</span>
        {Icon ? (
          <span className={cn("grid h-8 w-8 place-items-center rounded-lg", toneIcon[tone])}>
            <Icon className="h-[17px] w-[17px]" strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className={cn("serif mt-3 text-[32px] leading-none tabular-nums", toneText[tone])}>
        {value}
      </div>
      {hint ? <div className="mt-2 text-[12.5px] leading-snug text-muted">{hint}</div> : null}
    </>
  );

  const base = cn(
    "block min-w-0 rounded-2xl border border-line bg-surface p-4 transition-all duration-200",
    href ? "hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md" : "",
    className
  );

  if (href) {
    return (
      <Link href={href} className={base}>
        {body}
      </Link>
    );
  }

  return <div className={base}>{body}</div>;
}
