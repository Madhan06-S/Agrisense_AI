"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, Sprout, TrendingUp } from "lucide-react";
import { FarmerShell } from "@/components/farmer/FarmerShell";
import { useLanguage } from "@/components/i18n-provider";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Farm {
  id: number;
  name: string;
  crop_type: string;
}

interface FeatureRow {
  id: number;
  farm_id: number;
  date: string;
  ndvi?: number | null;
  ndwi?: number | null;
  rainfall_anomaly?: number | null;
  temperature_stress?: number | null;
  is_valid?: boolean;
}

function ndviStatus(ndvi: number | null | undefined): { label: string; tone: "success" | "warning" | "danger" | "neutral" } {
  if (typeof ndvi !== "number" || !Number.isFinite(ndvi)) {
    return { label: "No reading", tone: "neutral" };
  }
  if (ndvi >= 0.35) return { label: "Healthy", tone: "success" };
  if (ndvi >= 0.25) return { label: "Watch", tone: "warning" };
  return { label: "Low", tone: "danger" };
}

function formatDate(value: string, locale: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

export default function FarmerTrackingPage() {
  const { lang } = useLanguage();
  const locale = lang === "hi" ? "hi-IN" : lang === "ta" ? "ta-IN" : "en-IN";

  const [farms, setFarms] = useState<Farm[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(null);
  const [rows, setRows] = useState<FeatureRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch("/farms");
        const json = await res.json();
        const list: Farm[] = Array.isArray(json) ? json : [];
        setFarms(list);
        if (list.length > 0) setSelectedFarmId(list[0].id);
      } catch {
        setError("Could not load your farms.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedFarmId) return;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await apiFetch(`/satellite/${selectedFarmId}/features`);
        const json = await res.json();
        const list: FeatureRow[] = Array.isArray(json) ? json : [];
        // Most recent first, capped to last 14 days of readings.
        const sorted = [...list].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 14);
        setRows(sorted);
      } catch {
        setError("Could not load tracking data.");
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedFarmId]);

  const latest = rows[0] ?? null;
  const latestStatus = ndviStatus(latest?.ndvi);

  return (
    <FarmerShell>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/farmer"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-gold/50 hover:text-gold"
            aria-label="Back to overview"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="serif text-[28px] leading-tight text-cream sm:text-[34px]">Daily crop tracking</h1>
            <p className="mt-1 text-[13.5px] text-muted">
              Day-by-day greenness of your crop from satellite readings.
            </p>
          </div>
        </div>

        {farms.length > 1 ? (
          <div className="flex items-center gap-2">
            <Sprout className="h-4 w-4 text-muted" aria-hidden="true" />
            <select
              value={selectedFarmId ?? farms[0]?.id}
              onChange={(e) => setSelectedFarmId(Number(e.target.value))}
              aria-label="Choose farm"
              className="cursor-pointer rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-[13px] font-medium text-cream focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {farms.map((farm) => (
                <option key={farm.id} value={farm.id} className="bg-surface text-text">
                  {farm.name} · {farm.crop_type}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {loading ? (
          <div className="farmer-surface p-6 text-center text-muted">Loading tracking…</div>
        ) : error ? (
          <div className="rounded-2xl border border-problem/30 bg-problem-soft p-4 text-sm text-problem">{error}</div>
        ) : farms.length === 0 ? (
          <div className="farmer-surface p-6 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
            <p className="mt-3 text-[14px] text-cream">No farms registered yet</p>
            <p className="mt-1 text-[12.5px] text-muted">Register a farm to start daily tracking.</p>
            <Link
              href="/dashboard/farmer/farms"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gold px-4 py-2 text-xs font-medium text-bg transition-colors hover:bg-cream"
            >
              Register a farm
            </Link>
          </div>
        ) : rows.length === 0 ? (
          <div className="farmer-surface p-6 text-center">
            <TrendingUp className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
            <p className="mt-3 text-[14px] text-cream">No daily readings yet</p>
            <p className="mt-1 text-[12.5px] text-muted">
              Satellite readings will appear here as they are collected.
            </p>
          </div>
        ) : (
          <>
            {/* Today / latest summary */}
            <section className="farmer-surface relative overflow-hidden p-5 sm:p-6">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent" />
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[12px] text-muted">Latest reading</p>
                  <p className={cn("serif mt-1 text-[40px] leading-none", latestStatus.tone === "success" ? "text-ok" : latestStatus.tone === "warning" ? "text-warning" : latestStatus.tone === "danger" ? "text-problem" : "text-cream")}>
                    {typeof latest?.ndvi === "number" ? latest.ndvi.toFixed(2) : "—"}
                  </p>
                  <p className="mt-2 text-[12.5px] text-muted">
                    {latest ? formatDate(latest.date, locale) : "—"} · NDVI greenness
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[12px] font-medium",
                    latestStatus.tone === "success"
                      ? "border-ok/30 bg-ok/10 text-ok"
                      : latestStatus.tone === "warning"
                      ? "border-warning/30 bg-warning-soft text-warning"
                      : latestStatus.tone === "danger"
                      ? "border-problem/30 bg-problem-soft text-problem"
                      : "border-white/10 bg-white/5 text-muted"
                  )}
                >
                  {latestStatus.label}
                </span>
              </div>
            </section>

            {/* Daily list */}
            <section className="farmer-surface overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 p-4">
                <h2 className="serif text-[19px] text-cream">Recent days</h2>
                <span className="text-[12px] text-muted">{rows.length} readings</span>
              </div>
              <ul className="divide-y divide-white/10">
                {rows.map((row) => {
                  const st = ndviStatus(row.ndvi);
                  const pct = typeof row.ndvi === "number" ? Math.max(0, Math.min(1, row.ndvi)) * 100 : 0;
                  return (
                    <li key={`${row.id}-${row.date}`} className="flex items-center gap-3 px-4 py-3">
                      <div className="w-16 shrink-0">
                        <p className="text-[13px] font-medium text-cream">{formatDate(row.date, locale)}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="h-2 overflow-hidden rounded-full bg-white/10">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              st.tone === "success" ? "bg-ok" : st.tone === "warning" ? "bg-warning" : st.tone === "danger" ? "bg-problem" : "bg-muted"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[12.5px] text-cream">
                          {typeof row.ndvi === "number" ? row.ndvi.toFixed(2) : "—"}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.06em]",
                            st.tone === "success"
                              ? "border-ok/30 bg-ok/10 text-ok"
                              : st.tone === "warning"
                              ? "border-warning/30 bg-warning-soft text-warning"
                              : st.tone === "danger"
                              ? "border-problem/30 bg-problem-soft text-problem"
                              : "border-white/10 bg-white/5 text-muted"
                          )}
                        >
                          {st.label}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </div>
    </FarmerShell>
  );
}
