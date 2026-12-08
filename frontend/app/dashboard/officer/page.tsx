"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  IndianRupee,
  Leaf,
  MapPin,
  ShieldAlert,
  Sprout,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader } from "@/components/ds/page-header";
import { StatTile } from "@/components/ds/stat-tile";
import { Badge } from "@/components/ds/badge";
import { ButtonLink } from "@/components/ds/button";
import { EmptyState } from "@/components/ds/empty-state";
import { Skeleton } from "@/components/ds/skeleton";
import { cn } from "@/lib/utils";
import type { OfficerFarmShape } from "@/components/officer/OfficerFarmMap";

const OfficerFarmMap = dynamic(() => import("@/components/officer/OfficerFarmMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[380px] w-full rounded-lg" />,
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

const PENDING = ["submitted", "under_review", "field_visit_required", "pending_evidence"];

function claimTypePlain(type?: string): string {
  const t = (type || "").toLowerCase();
  if (t.includes("drought") || t.includes("dry")) return "Drought";
  if (t.includes("flood") || t.includes("water")) return "Flood";
  if (t.includes("pest") || t.includes("insect")) return "Pests";
  if (t.includes("hail")) return "Hail";
  if (t.includes("disease")) return "Crop disease";
  if (!type) return "Crop damage";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function statusPlain(status: string) {
  switch (status) {
    case "submitted":
      return "Waiting for review";
    case "under_review":
      return "Under review";
    case "field_visit_required":
      return "Field visit needed";
    case "pending_evidence":
      return "Waiting for photos";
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

function damagePercent(score?: number | null): string | null {
  if (score === null || score === undefined) return null;
  return `${Math.round(score <= 1 ? score * 100 : score)}%`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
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
      setError("We could not load the officer overview. Check the connection and try again.");
    }

    // Farm shapes + live NDVI for the map, only for farms that appear in claims.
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

  const pendingClaims = useMemo(
    () =>
      claims
        .filter((c) => PENDING.includes(c.status))
        .sort((a, b) => {
          const urgency = (status: string) =>
            status === "field_visit_required" ? 0 : status === "under_review" ? 1 : status === "submitted" ? 2 : 3;
          const diff = urgency(a.status) - urgency(b.status);
          if (diff !== 0) return diff;
          return new Date(a.submitted_at || 0).getTime() - new Date(b.submitted_at || 0).getTime();
        })
        .slice(0, 6),
    [claims]
  );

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

  const pendingCount = analytics?.pending_review ?? claims.filter((c) => PENDING.includes(c.status)).length;
  const damageTypes = (analytics?.by_damage_type ?? []).slice().sort((a, b) => b.count - a.count);
  const maxType = Math.max(1, ...damageTypes.map((d) => d.count));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Farm health across your block, the claims waiting on you, and what has been paid this season."
        actions={
          <>
            <ButtonLink href="/dashboard/officer/claims" variant="secondary" size="sm">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              Claims queue
            </ButtonLink>
            <ButtonLink href="/dashboard/officer/farmers" variant="primary" size="sm">
              <Users className="h-4 w-4" aria-hidden="true" />
              Farmer register
            </ButtonLink>
          </>
        }
      />

      {error ? (
        <div className="flex items-start gap-3 rounded-xl border border-problem/25 bg-problem-soft p-4 text-sm text-problem">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-semibold">Overview unavailable</p>
            <p className="mt-0.5 text-problem/90">{error}</p>
          </div>
          <button onClick={load} className="font-semibold underline underline-offset-2">
            Retry
          </button>
        </div>
      ) : null}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="card p-4">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="mt-3 h-7 w-16" />
              <Skeleton className="mt-2 h-3 w-24" />
            </div>
          ))
        ) : (
          <>
            <StatTile
              label="Farmers on register"
              value={farmers.length}
              hint={`${farmers.filter((f) => f.is_active).length} active accounts`}
              icon={Users}
              tone="primary"
              href="/dashboard/officer/farmers"
            />
            <StatTile
              label="Active claims"
              value={claims.filter((c) => PENDING.includes(c.status)).length}
              hint={`${claims.length} filed in total`}
              icon={ClipboardList}
              tone="info"
              href="/dashboard/officer/claims"
            />
            <StatTile
              label="Pending review"
              value={pendingCount}
              hint="Waiting on an officer"
              icon={ClipboardCheck}
              tone="warning"
              href="/dashboard/officer/claims?filter=pending"
            />
            <StatTile
              label="Average crop greenness"
              value={avgNdvi === null ? "—" : avgNdvi.toFixed(2)}
              hint={avgNdvi === null ? "No NDVI readings yet" : `NDVI across ${ndviValues.length} farms`}
              icon={Leaf}
              tone={avgNdvi === null ? "default" : avgNdvi >= 0.35 ? "success" : avgNdvi >= 0.25 ? "warning" : "danger"}
            />
            <StatTile
              label="Payouts this season"
              value={totalPayout > 0 ? inr(totalPayout) : "—"}
              hint={paidPayout > 0 ? `${inr(paidPayout)} disbursed` : "No payouts yet"}
              icon={IndianRupee}
              tone="success"
            />
          </>
        )}
      </div>

      {/* Map + attention queue */}
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card overflow-hidden xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:px-6">
            <div>
              <h2 className="text-[16px] font-semibold text-text">Farm health map</h2>
              <p className="mt-0.5 text-[13px] text-muted">
                Fields with a satellite reading, coloured by crop greenness.
              </p>
            </div>
            <Link
              href="/dashboard/officer/farmers"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
            >
              All farms
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="p-4 sm:p-5">
            {loading ? (
              <Skeleton className="h-[380px] w-full rounded-lg" />
            ) : farms.filter((f) => f.boundary_geojson?.coordinates?.length).length > 0 ? (
              <OfficerFarmMap farms={farms} height={380} />
            ) : (
              <EmptyState
                icon={MapPin}
                title="No mapped farms yet"
                description="Farm boundaries appear here once farmers register a field and it has a satellite reading."
                action={
                  <ButtonLink href="/dashboard/officer/farmers" variant="secondary" size="sm">
                    Open farmer register
                  </ButtonLink>
                }
              />
            )}
          </div>
        </section>

        <section className="card flex flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line p-5">
            <div>
              <h2 className="text-[16px] font-semibold text-text">Needs attention</h2>
              <p className="mt-0.5 text-[13px] text-muted">Oldest urgent claims first.</p>
            </div>
            <Badge tone={pendingClaims.length > 0 ? "warning" : "success"} dot>
              {pendingClaims.length}
            </Badge>
          </div>

          {loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          ) : pendingClaims.length === 0 ? (
            <div className="p-4">
              <EmptyState
                compact
                icon={ClipboardCheck}
                title="Nothing waiting"
                description="Every filed claim has been reviewed. New claims will appear here."
              />
            </div>
          ) : (
            <ul className="flex-1 divide-y divide-line">
              {pendingClaims.map((claim) => (
                <li key={claim.id}>
                  <Link
                    href={`/dashboard/officer/claims/${claim.id}`}
                    className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/70 sm:px-5"
                  >
                    <span
                      className={cn(
                        "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
                        claim.status === "field_visit_required"
                          ? "bg-warning-soft text-warning"
                          : "bg-surface-2 text-muted"
                      )}
                    >
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-text group-hover:text-primary">
                        {claim.farmer_name || "Farmer not recorded"}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-muted">
                        {claimTypePlain(claim.claim_type)}
                        {claim.farm_name ? ` · ${claim.farm_name}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge tone={statusTone(claim.status)}>{statusPlain(claim.status)}</Badge>
                      <span className="text-[11px] text-muted">{formatDate(claim.submitted_at)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-line p-4">
            <ButtonLink href="/dashboard/officer/claims" variant="secondary" size="sm" className="w-full">
              Open the queue
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </ButtonLink>
          </div>
        </section>
      </div>

      {/* Breakdown + payout */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-text">Claims by damage type</h2>
              <p className="mt-0.5 text-[13px] text-muted">What farmers are reporting this season.</p>
            </div>
            <Link href="/dashboard/officer/claims" className="text-[13px] font-semibold text-primary hover:underline">
              View claims
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 rounded-md" />)
            ) : damageTypes.length === 0 ? (
              <EmptyState compact icon={ClipboardList} title="No claims yet" description="Damage types will show here once claims are filed." />
            ) : (
              damageTypes.map((item) => (
                <div key={item.type} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 truncate text-[13px] font-medium text-text sm:w-36">
                    {claimTypePlain(item.type)}
                  </span>
                  <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${Math.max(6, (item.count / maxType) * 100)}%` }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right text-[13px] font-semibold tabular-nums text-text">
                    {item.count}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="card flex flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-text">Season payouts</h2>
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-ok-soft text-ok">
              <IndianRupee className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
          </div>

          <p className="mt-3 text-[28px] font-bold tracking-tight tabular-nums text-text">
            {totalPayout > 0 ? inr(totalPayout) : "—"}
          </p>
          <p className="mt-0.5 text-[13px] text-muted">Parametric payouts across all grazing zones.</p>

          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Disbursed</dt>
              <dd className="font-semibold tabular-nums text-ok">{inr(paidPayout)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Awaiting payment</dt>
              <dd className="font-semibold tabular-nums text-text">{inr(Math.max(0, totalPayout - paidPayout))}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Fraud alerts</dt>
              <dd className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-text">
                {analytics?.fraud_alerts ?? 0}
                {(analytics?.fraud_alerts ?? 0) > 0 ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                ) : null}
              </dd>
            </div>
          </dl>

          <ButtonLink href="/dashboard/officer/claims?tab=afii" variant="ghost" size="sm" className="mt-4 w-full">
            Review animal zones
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </section>
      </div>

      <p className="flex items-center gap-2 text-[12px] text-muted">
        <Sprout className="h-4 w-4" aria-hidden="true" />
        Live data from your block. NDVI is read from Sentinel-2; weather from Open-Meteo.
      </p>
    </div>
  );
}
