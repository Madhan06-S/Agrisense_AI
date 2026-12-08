"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

function toIso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toIso(d);
}

function pretty(value: string) {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function DateRangeFilter({
  from,
  to,
  onChange,
  className,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = from && to ? `${pretty(from)} – ${pretty(to)}` : from ? `From ${pretty(from)}` : to ? `Until ${pretty(to)}` : "Any date";
  const active = Boolean(from || to);

  const presets = [
    { label: "Last 7 days", from: shiftDays(7), to: toIso(new Date()) },
    { label: "Last 30 days", from: shiftDays(30), to: toIso(new Date()) },
    { label: "This season", from: `${new Date().getFullYear()}-06-01`, to: toIso(new Date()) },
  ];

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "flex h-11 w-full items-center gap-2 rounded-xl border px-3 text-left text-[14px] transition-colors duration-200",
          active
            ? "border-primary/45 bg-primary-soft text-cream"
            : "border-white/15 bg-black/25 text-cream hover:border-white/25",
          "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
        )}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <span className="shrink-0 text-muted">Date</span>
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Filter by date range"
          className="glass-deep absolute right-0 top-[52px] z-40 w-[300px] p-3 shadow-xl shadow-black/50"
        >
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => {
              const selected = preset.from === from && preset.to === to;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange({ from: preset.from, to: preset.to })}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors",
                    selected
                      ? "border-primary/45 bg-primary-soft text-primary"
                      : "border-white/12 text-muted hover:border-white/25 hover:text-cream"
                  )}
                >
                  {selected ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-muted">
              From
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => onChange({ from: e.target.value, to })}
                className="ds-input mt-1 h-10 min-h-10 px-2 text-[13px] [color-scheme:dark]"
              />
            </label>
            <label className="block text-[11px] text-muted">
              To
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => onChange({ from, to: e.target.value })}
                className="ds-input mt-1 h-10 min-h-10 px-2 text-[13px] [color-scheme:dark]"
              />
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
            <button
              type="button"
              onClick={() => onChange({ from: "", to: "" })}
              className="text-[12px] text-muted transition-colors hover:text-cream"
            >
              Clear dates
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full bg-primary px-3.5 py-1.5 text-[12px] font-medium text-on-gold transition-colors hover:bg-cream hover:text-bg"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
