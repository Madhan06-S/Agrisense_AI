import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

const tones: Record<BadgeTone, string> = {
  neutral: "ds-badge-neutral",
  primary: "ds-badge-gold",
  success: "ds-badge-ok",
  warning: "ds-badge-warn",
  danger: "ds-badge-danger",
  info: "ds-badge-info",
};

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

const dotTones: Record<BadgeTone, string> = {
  neutral: "bg-muted",
  primary: "bg-ok",
  success: "bg-ok",
  warning: "bg-warning",
  danger: "bg-problem",
  info: "bg-info",
};

export function Badge({ tone = "neutral", dot, className, children, ...props }: BadgeProps) {
  return (
    <span className={cn("ds-badge", tones[tone], className)} {...props}>
      {dot ? <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", dotTones[tone])} /> : null}
      {children}
    </span>
  );
}
