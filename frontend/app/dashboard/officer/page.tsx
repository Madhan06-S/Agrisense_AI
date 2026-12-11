"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  ClipboardList,
  MapPin,
  ShieldAlert,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge } from "@/components/ds/badge";
import { EmptyState } from "@/components/ds/empty-state";
import { Skeleton } from "@/components/ds/skeleton";
import { cn } from "@/lib/utils";
import type { OfficerFarmShape } from "@/components/officer/OfficerFarmMap";

const OfficerFarmMap = dynamic(() => import("@/components/officer/OfficerFarmMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[290px] w-full rounded-lg" />,
});

interface Analytics {
  total_claims: number;
  pending_review: number;
  approved: number;
  rejected: number;
  fraud_alerts: number;
  by_damage_type: { type: string; count: number }[];
}

interface Claim {
  id: number;
  farm_id: number;
  farmer_id: number;
  farmer_name?: string;
  farm_name?: string;
  claim_type: string;
  status: string;
  submitted_at?: string | null;
  ai_damage_score?: number | null;
}

interface Farmer {
  id: number;
  full_name: string;
  phone: string;
  village?: string | null;
  district?: string | null;
  is_active: boolean;
}

interface Payout {
  id: number;
  total_payout: number;
  status: string;
  zone_name: string;
  trigger_date: string;
}

type SignalFilter = "all" | "red" | "yellow" | "green";

const PENDING = ["submitted", "under_review", "field_visit_required", "pending_evidence"];

function claimTypePlain(type?: string): string {
  const t = (type || "").toLowerCase();
  if (t.includes("drought") || t.includes("dry")) return "Drought";
  if (t.includes("flood") || t.includes("water")) return "Flood";
  if (t.includes("pest") || t.includes("insect")) return "Pest / Disease";
  if (t.includes("hail")) return "Hailstorm";
  if (t.includes("disease")) return "Crop Disease";
  if (!type) return "Crop Loss";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function statusPlain(status: string) {
  switch (status) {
    case "submitted":
      return "Submitted";
    case "under_review":
      return "Under Review";
    case "field_visit_required":
      return "Field Visit";
    case "pending_evidence":
      return "Awaiting Photos";
    case "approved":
      return "Approved";
    case "payout_processed":
      return "Paid";
    case "rejected":
      return "Rejected";
    default:
      return status.replace(/_/g, " ");
  }
}

function statusTone(status: string): "success" | "danger" | "warning" | "neutral" {
  if (["approved", "payout_processed"].includes(status)) return "success";
  if (status === "rejected") return "danger";
  if (status === "field_visit_required" || status === "pending_evidence") return "warning";
  return "neutral";
}

function scorePct(score?: number | null): number | null {
  if (score === null || score === undefined) return null;
  return Math.round(score <= 1 ? score * 100 : score);
}

function signalLevel(score?: number | null): "red" | "yellow" | "green" | null {
  const pct = scorePct(score);
  if (pct === null) return null;
  if (pct >= 80) return "red";
  if (pct >= 35) return "yellow";
  return "green";
}

function trafficBadgeMeta(score?: number | null) {
  const pct = scorePct(score);
  const level = signalLevel(score);
  if (pct === null || level === null) return null;
  if (level === "red") {
    return {
      label: `Red · ${pct}%`,
      dot: "bg-problem",
      cls: "border-problem/25 bg-problem-soft text-problem",
    };
  }
  if (level === "yellow") {
    return {
      label: `Yellow · ${pct}%`,
      dot: "bg-warning",
      cls: "border-warning/25 bg-warning-soft text-warning",
    };
  }
  return {
    label: `Green · ${pct}%`,
    dot: "bg-ok",
    cls: "border-ok/25 bg-ok-soft text-ok",
  };
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function inr(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function OfficerOverviewPage() {
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [farms, setFarms] = useState<OfficerFarmShape[]>([]);
  const [signalFilter, setSignalFilter] = useState<SignalFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    setError(null);

    const [aRes, cRes, fRes, pRes] = await Promise.allSettled([
      apiFetch("/officer/analytics").then((r) => (r.ok ? r.json() : null)),
      apiFetch("/officer/claims?limit=100").then((r) => (r.ok ? r.json() : [])),
      apiFetch("/officer/farmers?limit=200").then((r) => (r.ok ? r.json() : [])),
      apiFetch("/afii/payouts").then((r) => (r.ok ? r.json() : [])),
    ]);

    const analyticsData: Analytics | null = aRes.status === "fulfilled" ? aRes.value : null;
    const claimsData: Claim[] =
      cRes.status === "fulfilled" && Array.isArray(cRes.value) ? cRes.value : [];
    const farmersData: Farmer[] =
      fRes.status === "fulfilled" && Array.isArray(fRes.value) ? fRes.value : [];
    const payoutsData: Payout[] =
      pRes.status === "fulfilled" && Array.isArray(pRes.value) ? pRes.value : [];

    setAnalytics(analyticsData);
    setClaims(claimsData);
    setFarmers(farmersData);
    setPayouts(payoutsData);

    if (!analyticsData && claimsData.length === 0) {
      setError("Unable to load officer dashboard data. Check your connection and retry.");
    }

    const farmIds = Array.from(new Set(claimsData.map((c) => c.farm_id))).slice(0, 12);
    if (farmIds.length > 0) {
      const shapeResults = await Promise.allSettled(
        farmIds.map(async (id) => {
          const [farmRes, telemetryRes] = await Promise.all([
            apiFetch(`/farms/${id}`),
            apiFetch(`/farms/${id}/telemetry`),
          ]);
          if (!farmRes.ok) return null;
          const farm = await farmRes.json();
          let ndvi: number | null = null;
          if (telemetryRes.ok) {
            const telemetry = await telemetryRes.json();
            const value = telemetry?.satellite?.ndvi;
            if (typeof value === "number" && Number.isFinite(value)) ndvi = value;
          }
          return {
            id: farm.id,
            name: farm.name,
            crop_type: farm.crop_type,
            district: farm.district,
            boundary_geojson: farm.boundary_geojson,
            ndvi,
          } as OfficerFarmShape;
        })
      );
      setFarms(
        shapeResults
          .map((result) => (result.status === "fulfilled" ? result.value : null))
          .filter((farm): farm is OfficerFarmShape => Boolean(farm))
      );
    } else {
      setFarms([]);
    }

    setLoading(false);
  }

  const allPending = useMemo(
    () =>
      claims
        .filter((c) => PENDING.includes(c.status))
        .sort((a, b) => {
          const scoreA = scorePct(a.ai_damage_score) ?? -1;
          const scoreB = scorePct(b.ai_damage_score) ?? -1;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return new Date(a.submitted_at || 0).getTime() - new Date(b.submitted_at || 0).getTime();
        }),
    [claims]
  );

  const visiblePending = useMemo(() => {
    const filtered =
      signalFilter === "all"
        ? allPending
        : allPending.filter((c) => signalLevel(c.ai_damage_score) === signalFilter);
    return filtered.slice(0, 8);
  }, [allPending, signalFilter]);

  const redPendingCount = allPending.filter((c) => signalLevel(c.ai_damage_score) === "red").length;

  const ndviValues = farms
    .map((f) => f.ndvi)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const avgNdvi = ndviValues.length
    ? ndviValues.reduce((sum, v) => sum + v, 0) / ndviValues.length
    : null;

  const totalPayout = payouts.reduce((sum, p) => sum + (Number(p.total_payout) || 0), 0);
  const paidPayout = payouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + (Number(p.total_payout) || 0), 0);

  const pendingCount = analytics?.pending_review ?? allPending.length;
  const activeFarmers = farmers.filter((f) => f.is_active).length;
  const damageTypes = (analytics?.by_damage_type ?? []).slice().sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-6">
      {/* Page Title & Primary Actions */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-text">Claims Dashboard</h1>
          <p className="mt-1 text-[13.5px] text-muted">
            Regional claims review, farm NDVI monitoring, and season payouts.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard/officer/farmers"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-[13px] font-medium text-text transition-colors hover:bg-surface-2 active:scale-[0.985]"
          >
            <Users className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            Farmer Registry
          </Link>
          <Link
            href="/dashboard/officer/claims"
            className="group inline-flex h-9 items-center gap-2 rounded-lg bg-primary pl-3.5 pr-2 text-[13px] font-medium text-on-primary transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-primary-strong active:scale-[0.985]"
          >
            <span>Review Claims</span>
            <span className="grid h-5 w-5 place-items-center rounded bg-white/15 transition-transform duration-300 group-hover:translate-x-0.5">
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        </div>
      </motion.div>

      {error ? (
        <div className="flex items-start gap-3 rounded-xl border border-problem/25 bg-problem-soft px-4 py-3 text-[13.5px] text-problem">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-semibold">Failed to load data</p>
            <p className="mt-0.5 opacity-90">{error}</p>
          </div>
          <button onClick={load} className="font-semibold underline underline-offset-2">
            Retry
          </button>
        </div>
      ) : null}

      {/* Summary Bar */}
      <section aria-label="Key metrics" className="overflow-hidden rounded-xl border border-line bg-surface">
        {loading ? (
          <div className="grid grid-cols-2 divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 sm:p-5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-3 h-7 w-16" />
                <Skeleton className="mt-2 h-3 w-28" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <Link
              href="/dashboard/officer/claims?filter=pending"
              className="group p-4 transition-colors hover:bg-surface-2/60 sm:p-5"
            >
              <p className="text-[12.5px] font-medium text-muted">Pending Review</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[26px] font-semibold tracking-tight tabular-nums text-text group-hover:text-primary">
                  {pendingCount}
                </span>
                {redPendingCount > 0 ? (
                  <span className="text-[12px] font-medium text-problem">{redPendingCount} high severity</span>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] text-muted">{claims.length} total claims filed</p>
            </Link>

            <div className="p-4 sm:p-5">
              <p className="text-[12.5px] font-medium text-muted">Mean Plot NDVI</p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-[26px] font-semibold tracking-tight tabular-nums text-text">
                  {avgNdvi === null ? "—" : avgNdvi.toFixed(2)}
                </span>
                {avgNdvi !== null ? (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-medium",
                      avgNdvi >= 0.35
                        ? "bg-ok-soft text-ok"
                        : avgNdvi >= 0.25
                        ? "bg-warning-soft text-warning"
                        : "bg-problem-soft text-problem"
                    )}
                  >
                    {avgNdvi >= 0.35 ? "Normal" : avgNdvi >= 0.25 ? "Moderate" : "Low"}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] text-muted">
                {ndviValues.length > 0 ? `${ndviValues.length} farms monitored` : "No readings available"}
              </p>
            </div>

            <Link
              href="/dashboard/officer/farmers"
              className="group p-4 transition-colors hover:bg-surface-2/60 sm:p-5"
            >
              <p className="text-[12.5px] font-medium text-muted">Registered Farmers</p>
              <p className="mt-1.5 text-[26px] font-semibold tracking-tight tabular-nums text-text group-hover:text-primary">
                {farmers.length}
              </p>
              <p className="mt-1 text-[12px] text-muted">{activeFarmers} active accounts</p>
            </Link>

            <Link
              href="/dashboard/officer/claims?tab=afii"
              className="group p-4 transition-colors hover:bg-surface-2/60 sm:p-5"
            >
              <p className="text-[12.5px] font-medium text-muted">Season Payouts</p>
              <p className="mt-1.5 text-[26px] font-semibold tracking-tight tabular-nums text-text group-hover:text-primary">
                {totalPayout > 0 ? inr(totalPayout) : "₹0"}
              </p>
              <p className="mt-1 text-[12px] text-muted">
                {paidPayout > 0 ? `${inr(paidPayout)} disbursed` : "No payouts disbursed"}
              </p>
            </Link>
          </div>
        )}
      </section>

      {/* Main Operations Split */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left: Verification Queue inside Double-Bezel tray */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-2xl border border-line/80 bg-[#E7EAE4]/70 p-1.5 lg:col-span-7"
        >
          <section className="flex flex-col overflow-hidden rounded-[13px] border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <div>
              <h2 className="text-[15px] font-semibold text-text">Verification Queue</h2>
              <p className="text-[12px] text-muted">Pending claims ordered by AI damage score.</p>
            </div>

            <div className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "red", label: "Red" },
                  { id: "yellow", label: "Yellow" },
                  { id: "green", label: "Green" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSignalFilter(tab.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors",
                    signalFilter === tab.id
                      ? "bg-surface text-text shadow-xs"
                      : "text-muted hover:text-text"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="divide-y divide-line">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 px-5 py-3.5">
                  <div className="flex-1">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="mt-2 h-3 w-28" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              ))}
            </div>
          ) : visiblePending.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                compact
                icon={ClipboardList}
                title={signalFilter === "all" ? "No pending claims" : `No ${signalFilter}-signal claims`}
                description={
                  signalFilter === "all"
                    ? "All submitted claims have been processed."
                    : "Select another signal filter to view remaining claims."
                }
              />
            </div>
          ) : (
            <div className="flex-1 overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-surface-2/60 text-[11.5px] font-medium text-muted">
                    <th className="px-5 py-2.5">Claim</th>
                    <th className="px-3 py-2.5">Peril</th>
                    <th className="px-3 py-2.5">AI Signal</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visiblePending.map((claim) => {
                    const tm = trafficBadgeMeta(claim.ai_damage_score);
                    return (
                      <tr key={claim.id} className="transition-colors hover:bg-surface-2/50">
                        <td className="px-5 py-3">
                          <Link
                            href={`/dashboard/officer/claims/${claim.id}`}
                            className="font-semibold text-text hover:text-primary"
                          >
                            {claim.farmer_name || "Farmer"}
                          </Link>
                          <p className="mt-0.5 text-[11.5px] text-muted">
                            CLM-{String(claim.id).padStart(4, "0")}
                            {claim.farm_name ? ` · ${claim.farm_name}` : ""}
                            {claim.submitted_at ? ` · ${formatDate(claim.submitted_at)}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-muted">{claimTypePlain(claim.claim_type)}</td>
                        <td className="px-3 py-3">
                          {tm ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-semibold tabular-nums",
                                tm.cls
                              )}
                            >
                              <span className={cn("h-1.5 w-1.5 rounded-full", tm.dot)} aria-hidden="true" />
                              {tm.label}
                            </span>
                          ) : (
                            <span className="text-[12px] text-muted">Pending</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone={statusTone(claim.status)}>{statusPlain(claim.status)}</Badge>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Link
                            href={`/dashboard/officer/claims/${claim.id}`}
                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                          >
                            Review
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-line bg-surface-2/40 px-5 py-3 text-[12.5px]">
            <span className="text-muted">
              Showing {visiblePending.length} of {allPending.length} pending
            </span>
            <Link
              href="/dashboard/officer/claims"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Open full claims register
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          </section>
        </motion.div>

        {/* Right: Map & Portfolio Summary */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-5 lg:col-span-5"
        >
          <div className="rounded-2xl border border-line/80 bg-[#E7EAE4]/70 p-1.5">
            <section className="overflow-hidden rounded-[13px] border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div>
                <h2 className="text-[15px] font-semibold text-text">Monitored Plots</h2>
                <p className="text-[12px] text-muted">Boundary NDVI status from Sentinel-2</p>
              </div>
              <Link
                href="/dashboard/officer/farmers"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
              >
                All farms
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="p-4">
              {loading ? (
                <Skeleton className="h-[290px] w-full rounded-lg" />
              ) : farms.filter((f) => f.boundary_geojson?.coordinates?.length).length > 0 ? (
                <OfficerFarmMap farms={farms} height={290} />
              ) : (
                <EmptyState
                  compact
                  icon={MapPin}
                  title="No mapped boundaries"
                  description="Farms appear here once plot boundaries are registered."
                />
              )}
            </div>
            </section>
          </div>

          <section className="rounded-xl border border-line bg-surface p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-text">Claims by Peril &amp; Payouts</h2>
                <Link
                  href="/dashboard/officer/claims?tab=afii"
                  className="text-[12px] font-medium text-primary hover:underline"
                >
                  AFII Triggers
                </Link>
              </div>

              {damageTypes.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {damageTypes.map((item) => (
                    <span
                      key={item.type}
                      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2/70 px-2.5 py-1 text-[12px] text-text"
                    >
                      <span>{claimTypePlain(item.type)}</span>
                      <span className="font-semibold tabular-nums text-primary">{item.count}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[12.5px] text-muted">No claims filed this season.</p>
              )}
            </div>

            <dl className="grid grid-cols-3 gap-3 border-t border-line pt-4 text-[12.5px]">
              <div>
                <dt className="text-muted">Disbursed</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ok">{inr(paidPayout)}</dd>
              </div>
              <div>
                <dt className="text-muted">Awaiting</dt>
                <dd className="mt-1 font-semibold tabular-nums text-text">
                  {inr(Math.max(0, totalPayout - paidPayout))}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Fraud Flags</dt>
                <dd className="mt-1 inline-flex items-center gap-1 font-semibold tabular-nums text-text">
                  {analytics?.fraud_alerts ?? 0}
                  {(analytics?.fraud_alerts ?? 0) > 0 ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                  ) : null}
                </dd>
              </div>
            </dl>
          </section>
        </motion.div>
      </div>
    </div>
  );
}
