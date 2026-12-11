"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Download,
  Droplets,
  ExternalLink,
  Filter,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sprout,
  Thermometer,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { PageHeader } from "@/components/ds/page-header";
import { Button, IconButton } from "@/components/ds/button";
import { Badge } from "@/components/ds/badge";
import { EmptyState } from "@/components/ds/empty-state";
import { Skeleton } from "@/components/ds/skeleton";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ds/table";
import { Field, Input, Select, Textarea } from "@/components/ds/input";
import { DateRangeFilter } from "@/components/ds/date-range";
import { cn } from "@/lib/utils";

interface DamageAssessment {
  satellite_score?: number | null;
  image_score?: number | null;
  weather_score?: number | null;
  combined_score?: number | null;
  confidence?: number | null;
}

interface SignalDetail {
  name: string;
  signal_key?: string;
  value: number | null;
  unit: string;
  confidence: number;
  provenance: string;
  indicates_damage: boolean;
  agree: boolean;
  reason: string;
}

interface DecisionEvaluation {
  light: "green" | "yellow" | "red";
  score: number;
  confidence: number;
  message: string;
  p_no_damage?: number;
  p_moderate?: number;
  p_severe?: number;
  ai_evidence?: {
    verdict?: string;
    verdict_reason?: string;
    provenance_overall?: string;
    signals?: Record<string, SignalDetail>;
    fraud_checks?: {
      has_fraud_flag: boolean;
      flags: string[];
    };
  };
}

interface Claim {
  id: number;
  farm_id: number;
  farmer_id: number;
  farmer_name?: string;
  farm_name?: string;
  claim_type: string;
  description?: string | null;
  status: string;
  submitted_at?: string | null;
  ai_damage_score?: number | null;
  payout_amount?: number | null;
  officer_remarks?: string | null;
  damage_assessment?: DamageAssessment | null;
  images?: { id: number; image_url: string; verified?: boolean }[];
  fraud_flags?: { id: number; reason?: string }[];
}

interface AFIIPayout {
  id: number;
  policy_id: number;
  zone_id: number;
  zone_name: string;
  state: string;
  district: string;
  trigger_date: string;
  vci_at_trigger: number;
  payout_per_household: number;
  total_payout: number;
  households_covered: number;
  status: string;
  reference_id: string;
}

interface AFIIZone {
  id: number;
  name: string;
  state: string;
  district: string;
  num_households: number;
  livestock_count: number;
  area_hectares?: number;
  vci_score: number;
  dm_available_kg_ha?: number;
  dm_required_kg_ha?: number;
  vci_breach?: boolean;
  dm_shortfall_breach?: boolean;
  days_to_breach?: number | null;
  vci_status: "normal" | "watch" | "triggered" | string;
  active_payout?: AFIIPayout | null;
}

const PENDING = ["submitted", "under_review", "field_visit_required", "pending_evidence"];
const PAGE_SIZE = 10;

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

function statusTone(status: string): "success" | "warning" | "danger" | "neutral" | "info" {
  if (["approved", "payout_processed"].includes(status)) return "success";
  if (status === "rejected") return "danger";
  if (status === "field_visit_required" || status === "pending_evidence") return "warning";
  if (status === "under_review") return "info";
  return "neutral";
}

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

function scoreToPct(score?: number | null): number | null {
  if (score === null || score === undefined) return null;
  return Math.round(score <= 1 ? score * 100 : score);
}

function damagePercent(score?: number | null): string | null {
  const pct = scoreToPct(score);
  return pct === null ? null : `${pct}%`;
}

function trafficMetaFromLight(light?: "green" | "yellow" | "red" | null, score?: number | null) {
  const resolvedLight =
    light ||
    (score == null ? null : scoreToPct(score)! >= 80 ? "red" : scoreToPct(score)! >= 35 ? "yellow" : "green");
  if (resolvedLight === "red") {
    return {
      light: "red" as const,
      shortLabel: "Red",
      meaning: "Severe loss",
      title: "Red — Severe crop loss detected",
      actionHint: "Satellite and AI scores indicate heavy damage. Verify field photo before approving.",
      dotCls: "bg-problem",
      pillCls: "border-problem/30 bg-problem-soft text-problem",
    };
  }
  if (resolvedLight === "yellow") {
    return {
      light: "yellow" as const,
      shortLabel: "Yellow",
      meaning: "Manual check",
      title: "Yellow — Manual review required",
      actionHint: "Signals are mixed or moderate. Review field photos and weather records before deciding.",
      dotCls: "bg-warning",
      pillCls: "border-warning/30 bg-warning-soft text-warning",
    };
  }
  if (resolvedLight === "green") {
    return {
      light: "green" as const,
      shortLabel: "Green",
      meaning: "Normal crop",
      title: "Green — Normal crop condition",
      actionHint: "Recent satellite passes show healthy vegetation. Verify evidence carefully before payout.",
      dotCls: "bg-ok",
      pillCls: "border-ok/30 bg-ok-soft text-ok",
    };
  }
  return {
    light: null,
    shortLabel: "Pending",
    meaning: "Not assessed",
    title: "AI check not run yet",
    actionHint: "No AI damage score has been computed for this claim yet.",
    dotCls: "bg-muted/40",
    pillCls: "border-line bg-surface-2 text-muted",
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

type SortKey = "id" | "farmer" | "date" | "status" | "score";

export default function OfficerClaimsPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<"claims" | "afii">("claims");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const [panelClaim, setPanelClaim] = useState<Claim | null>(null);
  const [panelDetail, setPanelDetail] = useState<Claim | null>(null);
  const [panelDecision, setPanelDecision] = useState<DecisionEvaluation | null>(null);
  const [panelAssessment, setPanelAssessment] = useState<DamageAssessment | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);
  const [note, setNote] = useState("");
  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [requesting, setRequesting] = useState(false);

  const [afiiZones, setAfiiZones] = useState<AFIIZone[]>([]);
  const [afiiPayouts, setAfiiPayouts] = useState<AFIIPayout[]>([]);
  const [afiiLoading, setAfiiLoading] = useState(false);
  const [approvingPayoutId, setApprovingPayoutId] = useState<number | null>(null);
  const [disbursingPayoutId, setDisbursingPayoutId] = useState<number | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const filter = params.get("filter");
    const tabParam = params.get("tab");
    if (q) setQuery(q);
    if (filter) setStatusFilter(filter);
    if (tabParam === "afii") setTab("afii");
    fetchClaims();
    fetchAFII();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, typeFilter, dateFrom, dateTo]);

  useEffect(() => {
    if (!panelClaim) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPanelClaim(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelClaim]);

  async function fetchClaims() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/officer/claims?limit=100");
      if (!res.ok) throw new Error("Could not load claims");
      const data = await res.json();
      setClaims(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Claims fetch error:", e);
      setError("We could not load the claims queue. Check the connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function fetchAFII() {
    setAfiiLoading(true);
    try {
      const [zRes, pRes] = await Promise.all([apiFetch("/afii/zones"), apiFetch("/afii/payouts")]);
      if (zRes.ok) {
        const zonesData: AFIIZone[] = await zRes.json();
        zonesData.sort((a, b) => {
          const aTriggered = a.vci_status === "triggered" || a.vci_score < 35 || (a.dm_shortfall_breach ?? false);
          const bTriggered = b.vci_status === "triggered" || b.vci_score < 35 || (b.dm_shortfall_breach ?? false);
          if (aTriggered && !bTriggered) return -1;
          if (!aTriggered && bTriggered) return 1;
          const aWatch = a.vci_status === "watch";
          const bWatch = b.vci_status === "watch";
          if (aWatch && !bWatch) return -1;
          if (!aWatch && bWatch) return 1;
          return a.vci_score - b.vci_score;
        });
        setAfiiZones(zonesData);
      } else {
        setAfiiZones([]);
      }
      if (pRes.ok) {
        const payoutsData = await pRes.json();
        setAfiiPayouts(Array.isArray(payoutsData) ? payoutsData : []);
      }
    } catch (e) {
      console.warn("AFII fetch error:", e);
    } finally {
      setAfiiLoading(false);
    }
  }

  async function openPanel(claim: Claim) {
    setPanelClaim(claim);
    setPanelDetail(null);
    setPanelDecision(null);
    setPanelAssessment(null);
    setNote("");
    setPanelLoading(true);
    try {
      const [detailRes, decisionRes, mlRes] = await Promise.allSettled([
        apiFetch(`/officer/claims/${claim.id}`),
        apiFetch(`/decision/evaluate/${claim.id}`, { method: "POST" }),
        apiFetch(`/ml/analyze/${claim.id}/result`),
      ]);
      if (detailRes.status === "fulfilled" && detailRes.value.ok) {
        setPanelDetail(await detailRes.value.json());
      }
      if (decisionRes.status === "fulfilled" && decisionRes.value.ok) {
        setPanelDecision(await decisionRes.value.json());
      }
      if (mlRes.status === "fulfilled" && mlRes.value.ok) {
        setPanelAssessment(await mlRes.value.json());
      }
    } catch {
      /* fall back to the list row */
    } finally {
      setPanelLoading(false);
    }
  }

  async function submitDecision(action: "approve" | "reject" | "request_evidence") {
    if (!panelClaim) return;
    if (action === "request_evidence") setRequesting(true);
    else setActionLoading(true);

    const remarks =
      note.trim() ||
      (action === "approve"
        ? "Approved after satellite and evidence review."
        : action === "reject"
        ? "Rejected: the evidence does not support a payout."
        : "Requested fresh geotagged photos from the farmer.");

    try {
      const res = await apiFetch(`/officer/claims/${panelClaim.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ action, remarks }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "The action could not be completed.");
      }
      showToast(
        action === "approve"
          ? "Claim approved."
          : action === "reject"
          ? "Claim rejected."
          : "Fresh photos requested from the farmer.",
        "success"
      );
      setPanelClaim(null);
      setPendingAction(null);
      setNote("");
      await fetchClaims();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "The action could not be completed.", "error");
    } finally {
      setActionLoading(false);
      setRequesting(false);
    }
  }

  async function handleApproveAFIIPayout(payoutId: number) {
    setApprovingPayoutId(payoutId);
    try {
      const res = await apiFetch(`/afii/payouts/${payoutId}/approve`, { method: "POST" });
      if (res.ok) {
        showToast("Payout approved.", "success");
        await fetchAFII();
      } else {
        showToast("Could not approve this payout.", "error");
      }
    } catch {
      showToast("Could not approve this payout.", "error");
    } finally {
      setApprovingPayoutId(null);
    }
  }

  async function handleDisburseAFIIPayout(payoutId: number) {
    setDisbursingPayoutId(payoutId);
    try {
      const res = await apiFetch(`/afii/payouts/${payoutId}/disburse`, { method: "POST" });
      if (res.ok) {
        showToast("Payment sent to farmers.", "success");
        await fetchAFII();
      } else {
        showToast("Could not start the payment.", "error");
      }
    } catch {
      showToast("Could not start the payment.", "error");
    } finally {
      setDisbursingPayoutId(null);
    }
  }

  const types = useMemo(
    () => Array.from(new Set(claims.map((c) => c.claim_type).filter(Boolean))).sort(),
    [claims]
  );

  const filtered = useMemo(() => {
    let result = [...claims];

    if (statusFilter !== "all") {
      if (statusFilter === "pending") result = result.filter((c) => PENDING.includes(c.status));
      else if (statusFilter === "approved")
        result = result.filter((c) => ["approved", "payout_processed"].includes(c.status));
      else result = result.filter((c) => c.status === statusFilter);
    }

    if (typeFilter !== "all") result = result.filter((c) => c.claim_type === typeFilter);

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      result = result.filter(
        (c) =>
          c.farmer_name?.toLowerCase().includes(q) ||
          c.farm_name?.toLowerCase().includes(q) ||
          c.claim_type?.toLowerCase().includes(q) ||
          String(c.id).includes(q)
      );
    }

    if (dateFrom) {
      const from = new Date(`${dateFrom}T00:00:00`).getTime();
      result = result.filter((c) => c.submitted_at && new Date(c.submitted_at).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(`${dateTo}T23:59:59`).getTime();
      result = result.filter((c) => c.submitted_at && new Date(c.submitted_at).getTime() <= to);
    }

    const dir = sortDir === "asc" ? 1 : -1;
    result.sort((a, b) => {
      switch (sortKey) {
        case "id":
          return (a.id - b.id) * dir;
        case "farmer":
          return (a.farmer_name || "").localeCompare(b.farmer_name || "") * dir;
        case "date":
          return (
            (new Date(a.submitted_at || 0).getTime() - new Date(b.submitted_at || 0).getTime()) * dir
          );
        case "status":
          return (a.status || "").localeCompare(b.status || "") * dir;
        case "score": {
          const av = a.ai_damage_score ?? -1;
          const bv = b.ai_damage_score ?? -1;
          return (av - bv) * dir;
        }
        default:
          return 0;
      }
    });

    return result;
  }, [claims, statusFilter, typeFilter, query, dateFrom, dateTo, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const allVisibleSelected = pageRows.length > 0 && pageRows.every((c) => selected.has(c.id));

  const stats = {
    total: claims.length,
    pending: claims.filter((c) => PENDING.includes(c.status)).length,
    approved: claims.filter((c) => ["approved", "payout_processed"].includes(c.status)).length,
    triggeredAfii: afiiZones.filter((z) => z.vci_score < 35 || z.vci_status === "triggered").length,
  };

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "farmer" ? "asc" : "desc");
    }
  }

  function toggleSelect(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) pageRows.forEach((c) => next.delete(c.id));
      else pageRows.forEach((c) => next.add(c.id));
      return next;
    });
  }

  function exportCsv(rows: Claim[], filename: string) {
    const csvRows = [
      ["Claim ID", "Farmer", "Farm", "Damage type", "Status", "Damage score", "Submitted"],
      ...rows.map((c) => [
        c.id,
        c.farmer_name || "",
        c.farm_name || "",
        claimTypePlain(c.claim_type),
        statusPlain(c.status),
        damagePercent(c.ai_damage_score) ?? "",
        c.submitted_at || "",
      ]),
    ];
    const csv = csvRows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
    setTypeFilter("all");
    setDateFrom("");
    setDateTo("");
  }

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (typeFilter !== "all" ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (query ? 1 : 0);

  const panel = panelDetail ?? panelClaim;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Claims"
        description="Review evidence, check the satellite reading, and decide. The queue is ordered so the oldest urgent claim comes first."
        breadcrumbs={
          <span className="text-[13px] text-muted">
            Officer console <span aria-hidden="true">/</span> <span className="font-medium text-text">Claims</span>
          </span>
        }
        actions={
          <>
            <IconButton label="Refresh claims" onClick={fetchClaims}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </IconButton>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => exportCsv(filtered, `claims-${new Date().toISOString().slice(0, 10)}.csv`)}
              disabled={filtered.length === 0}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export
            </Button>
          </>
        }
      />

      {/* Summary hairline strip */}
      <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <SummaryStat label="All claims" value={stats.total} />
        <SummaryStat label="Needs action" value={stats.pending} tone="warning" />
        <SummaryStat label="Approved" value={stats.approved} tone="success" />
        <SummaryStat label="Zones triggered" value={stats.triggeredAfii} tone="danger" />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-line">
        <TabButton active={tab === "claims"} onClick={() => setTab("claims")}>
          Crop claims
          <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
            {claims.length}
          </span>
        </TabButton>
        <TabButton active={tab === "afii"} onClick={() => setTab("afii")}>
          Animal zones
          <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
            {afiiZones.length}
          </span>
        </TabButton>
      </div>

      {tab === "claims" ? (
        <>
          {/* Compact 1-row Filter Toolbar */}
          <section className="rounded-xl border border-line bg-surface p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12 lg:items-center">
              <div className="relative min-w-0 sm:col-span-2 lg:col-span-5">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search farmer, farm or claim number"
                  aria-label="Search claims"
                  className="has-icon h-10 min-h-10 text-[13.5px]"
                />
              </div>

              <div className="relative lg:col-span-2">
                <Filter
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="has-icon h-10 min-h-10 text-[13.5px]"
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Needs action</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </Select>
              </div>

              <div className="lg:col-span-2">
                <Select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Filter by damage type"
                  className="h-10 min-h-10 text-[13.5px]"
                >
                  <option value="all">All damage types</option>
                  {types.map((type) => (
                    <option key={type} value={type}>
                      {claimTypePlain(type)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                <DateRangeFilter
                  className="flex-1"
                  from={dateFrom}
                  to={dateTo}
                  onChange={({ from, to }) => {
                    setDateFrom(from);
                    setDateTo(to);
                  }}
                />
                {activeFilterCount > 0 ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>

            {activeFilterCount > 0 ? (
              <p className="mt-2.5 flex items-center gap-1.5 border-t border-line pt-2 text-[12px] text-muted">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                {filtered.length} of {claims.length} claims match your filters
              </p>
            ) : null}
          </section>

          {/* Bulk bar */}
          {selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary-soft px-4 py-3">
              <p className="text-[13px] font-semibold text-primary">{selected.size} selected</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  exportCsv(
                    claims.filter((c) => selected.has(c.id)),
                    `selected-claims-${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export selected
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Clear selection
              </Button>
            </div>
          ) : null}

          {/* Table inside double-bezel tray */}
          <div className="rounded-2xl border border-line/80 bg-[#E7EAE4]/70 p-1.5">
            <section className="overflow-hidden rounded-[13px] border border-line bg-surface">
            {error ? (
              <div className="flex items-start gap-3 border-b border-problem/20 bg-problem-soft p-4 text-sm text-problem">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="flex-1">{error}</p>
                <button onClick={fetchClaims} className="font-semibold underline underline-offset-2">
                  Retry
                </button>
              </div>
            ) : null}

            {loading ? (
              <div className="divide-y divide-line">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4 px-4 py-4">
                    <Skeleton className="h-4 w-4 rounded" />
                    <div className="flex-1">
                      <Skeleton className="h-3.5 w-44" />
                      <Skeleton className="mt-2 h-3 w-28" />
                    </div>
                    <Skeleton className="hidden h-3 w-24 sm:block" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={Sprout}
                  title="No claims match these filters"
                  description="Try clearing the search or widening the date range."
                  action={
                    <Button size="sm" variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                <div className="max-h-[calc(100vh-330px)] overflow-auto">
                  <Table>
                    <THead>
                      <tr>
                        <TH className="w-10 px-4">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAll}
                            aria-label="Select all claims on this page"
                            className="h-4 w-4 cursor-pointer rounded border-line-strong accent-[var(--primary)]"
                          />
                        </TH>
                        <SortableTH label="Claim" active={sortKey === "id"} dir={sortDir} onClick={() => toggleSort("id")} />
                        <SortableTH label="Farmer" active={sortKey === "farmer"} dir={sortDir} onClick={() => toggleSort("farmer")} />
                        <TH>Damage type</TH>
                        <SortableTH label="Filed" active={sortKey === "date"} dir={sortDir} onClick={() => toggleSort("date")} />
                        <SortableTH label="Status" active={sortKey === "status"} dir={sortDir} onClick={() => toggleSort("status")} />
                        <SortableTH label="AI Signal" active={sortKey === "score"} dir={sortDir} onClick={() => toggleSort("score")} align="right" />
                        <TH className="text-right">Action</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {pageRows.map((claim) => (
                        <TR
                          key={claim.id}
                          className={cn(selected.has(claim.id) && "bg-primary-soft/40")}
                        >
                          <TD className="px-4">
                            <input
                              type="checkbox"
                              checked={selected.has(claim.id)}
                              onChange={() => toggleSelect(claim.id)}
                              aria-label={`Select claim ${claim.id}`}
                              className="h-4 w-4 cursor-pointer rounded border-line-strong accent-[var(--primary)]"
                            />
                          </TD>
                          <TD>
                            <button
                              type="button"
                              onClick={() => openPanel(claim)}
                              className="text-left font-semibold text-text transition-colors hover:text-primary"
                            >
                              CLM-{String(claim.id).padStart(4, "0")}
                            </button>
                            <p className="mt-0.5 text-[12px] text-muted">
                              {claim.farm_name || "Farm not recorded"}
                            </p>
                          </TD>
                          <TD>
                            <p className="font-medium text-text">{claim.farmer_name || "—"}</p>
                            {claim.fraud_flags && claim.fraud_flags.length > 0 ? (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-warning">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {claim.fraud_flags.length} flag{claim.fraud_flags.length > 1 ? "s" : ""}
                              </span>
                            ) : null}
                          </TD>
                          <TD className="text-[13px] text-muted">{claimTypePlain(claim.claim_type)}</TD>
                          <TD className="whitespace-nowrap text-[13px] text-muted">{formatDate(claim.submitted_at)}</TD>
                          <TD>
                            <Badge tone={statusTone(claim.status)} dot>
                              {statusPlain(claim.status)}
                            </Badge>
                          </TD>
                          <TD className="text-right">
                            {(() => {
                              const pct = damagePercent(claim.ai_damage_score);
                              if (!pct) return <span className="text-[12px] text-muted">Not assessed</span>;
                              const meta = trafficMetaFromLight(null, claim.ai_damage_score);
                              return (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums",
                                    meta.pillCls
                                  )}
                                  title={`${meta.shortLabel} signal (${meta.meaning}) · AI damage score ${pct}`}
                                >
                                  <span className={cn("h-2 w-2 rounded-full", meta.dotCls)} aria-hidden="true" />
                                  {meta.shortLabel} · {pct}
                                </span>
                              );
                            })()}
                          </TD>
                          <TD className="text-right">
                            <Button
                              size="sm"
                              variant={PENDING.includes(claim.status) ? "primary" : "secondary"}
                              onClick={() => openPanel(claim)}
                              className="whitespace-nowrap"
                            >
                              {PENDING.includes(claim.status) ? "Review" : "View"}
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>

                <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[13px] text-muted">
                    Showing{" "}
                    <span className="font-medium text-text">
                      {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)}
                    </span>{" "}
                    of <span className="font-medium text-text">{filtered.length}</span>
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    {Array.from({ length: totalPages })
                      .slice(Math.max(0, safePage - 3), Math.max(0, safePage - 3) + 5)
                      .map((_, i) => {
                        const pageNumber = Math.max(0, safePage - 3) + i + 1;
                        return (
                          <button
                            key={pageNumber}
                            type="button"
                            onClick={() => setPage(pageNumber)}
                            aria-current={pageNumber === safePage ? "page" : undefined}
                            className={cn(
                              "grid h-9 min-w-9 place-items-center rounded-lg px-2 text-[13px] font-semibold transition-colors",
                              pageNumber === safePage
                                ? "bg-primary text-on-gold"
                                : "text-muted hover:bg-surface-2 hover:text-text"
                            )}
                          >
                            {pageNumber}
                          </button>
                        );
                      })}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      aria-label="Next page"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </>
            )}
            </section>
          </div>
        </>
      ) : (
        <AFIITable
          zones={afiiZones}
          payouts={afiiPayouts}
          loading={afiiLoading}
          approvingId={approvingPayoutId}
          disbursingId={disbursingPayoutId}
          onApprove={handleApproveAFIIPayout}
          onDisburse={handleDisburseAFIIPayout}
          onRefresh={fetchAFII}
          onOpenClaims={() => setTab("claims")}
        />
      )}

      {/* Slide-over review panel */}
      {panelClaim ? (
        <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
          <button
            aria-label="Close claim panel"
            className="absolute inset-0 bg-black/35"
            onClick={() => setPanelClaim(null)}
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="claim-panel-title"
            className="relative flex h-full w-full max-w-[600px] flex-col border-l border-line bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-[12px] font-medium text-muted">Claim review &amp; AI traffic analysis</p>
                <h2 id="claim-panel-title" className="mt-0.5 text-[19px] font-bold text-text">
                  CLM-{String(panelClaim.id).padStart(4, "0")}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/dashboard/officer/claims/${panelClaim.id}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 text-[12px] font-medium text-text transition-colors hover:border-line-strong hover:text-primary"
                >
                  Full file
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Badge tone={statusTone(panelClaim.status)} dot>
                  {statusPlain(panelClaim.status)}
                </Badge>
                <IconButton label="Close" onClick={() => setPanelClaim(null)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {panelLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-36 rounded-xl" />
                  <Skeleton className="h-32 rounded-xl" />
                  <Skeleton className="h-24 rounded-xl" />
                </div>
              ) : (
                <div className="space-y-5">
                  <OfficerTrafficAnalysis
                    claim={panel}
                    decision={panelDecision}
                    assessment={panelAssessment ?? panel?.damage_assessment ?? null}
                  />

                  <dl className="grid grid-cols-2 gap-3">
                    <PanelFact label="Farmer" value={panel?.farmer_name || "—"} />
                    <PanelFact label="Farm" value={panel?.farm_name || "—"} />
                    <PanelFact label="Damage type" value={claimTypePlain(panel?.claim_type)} />
                    <PanelFact label="Filed" value={formatDate(panel?.submitted_at)} />
                    <PanelFact
                      label="Damage score"
                      value={damagePercent(panel?.ai_damage_score) ?? "Not assessed"}
                    />
                    <PanelFact
                      label="Recommended payout"
                      value={panel?.payout_amount ? inr(panel.payout_amount) : "—"}
                    />
                  </dl>

                  {panel?.description ? (
                    <div>
                      <h3 className="text-[13px] font-semibold text-text">Farmer&apos;s description</h3>
                      <p className="mt-1 rounded-lg bg-surface-2 p-3 text-[13px] leading-relaxed text-muted">
                        {panel.description}
                      </p>
                    </div>
                  ) : null}

                  {panel?.fraud_flags && panel.fraud_flags.length > 0 ? (
                    <div className="rounded-lg border border-warning/25 bg-warning-soft p-3">
                      <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-warning">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        {panel.fraud_flags.length} fraud flag
                        {panel.fraud_flags.length > 1 ? "s" : ""}
                      </h3>
                      <ul className="mt-1.5 space-y-1 text-[12px] text-warning/90">
                        {panel.fraud_flags.slice(0, 3).map((flag) => (
                          <li key={flag.id}>• {flag.reason || "Flagged for manual review"}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {panel?.images && panel.images.length > 0 ? (
                    <div>
                      <h3 className="mb-2 text-[13px] font-semibold text-text">
                        Evidence photos ({panel.images.length})
                      </h3>
                      <div className="grid grid-cols-3 gap-2">
                        {panel.images.slice(0, 6).map((image) => (
                          <a
                            key={image.id}
                            href={image.image_url}
                            target="_blank"
                            rel="noreferrer"
                            className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-surface-2"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={image.image_url}
                              alt="Claim evidence"
                              className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                            />
                            {image.verified ? (
                              <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-ok text-bg">
                                <Check className="h-3 w-3" aria-hidden="true" />
                              </span>
                            ) : null}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-lg bg-surface-2 p-3 text-[13px] text-muted">
                      No evidence photos were attached to this claim.
                    </p>
                  )}

                  <Field
                    label="Officer notes"
                    htmlFor="officer-note"
                    hint="These notes are stored with the decision."
                  >
                    <Textarea
                      id="officer-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="What did you check, and why is this the right decision?"
                    />
                  </Field>
                </div>
              )}
            </div>

            <div className="border-t border-line p-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setPendingAction("approve")}
                  disabled={actionLoading || requesting || panelClaim.status === "approved"}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => submitDecision("request_evidence")}
                  disabled={actionLoading || requesting}
                >
                  {requesting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  )}
                  Request info
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setPendingAction("reject")}
                  disabled={actionLoading || requesting || panelClaim.status === "rejected"}
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Reject
                </Button>
              </div>
              <button
                type="button"
                onClick={() => router.push(`/dashboard/officer/claims/${panelClaim.id}`)}
                className="mt-2 w-full text-center text-[12px] font-medium text-muted transition-colors hover:text-text"
              >
                Open the full claim file
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Approve / reject confirmation */}
      {pendingAction && panelClaim ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "grid h-10 w-10 shrink-0 place-items-center rounded-full",
                  pendingAction === "approve" ? "bg-ok-soft text-ok" : "bg-problem-soft text-problem"
                )}
              >
                {pendingAction === "approve" ? (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div>
                <h2 id="confirm-title" className="text-[17px] font-bold text-text">
                  {pendingAction === "approve" ? "Approve this claim?" : "Reject this claim?"}
                </h2>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">
                  {pendingAction === "approve"
                    ? "The farmer will be told the claim is approved. You can process the payout next."
                    : "The farmer will be told the claim was not approved and can appeal with new evidence."}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setPendingAction(null)} disabled={actionLoading}>
                Cancel
              </Button>
              <Button
                variant={pendingAction === "approve" ? "primary" : "danger"}
                size="sm"
                onClick={() => submitDecision(pendingAction)}
                loading={actionLoading}
              >
                {pendingAction === "approve" ? "Yes, approve" : "Yes, reject"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "warning" | "success" | "danger";
}) {
  const color =
    tone === "warning"
      ? "text-warning"
      : tone === "success"
      ? "text-ok"
      : tone === "danger"
      ? "text-problem"
      : "text-text";
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className={cn("mt-0.5 text-[24px] font-semibold tracking-tight tabular-nums", color)}>{value}</p>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-px inline-flex items-center border-b-2 pb-3 text-[14px] font-medium transition-colors",
        active
          ? "border-primary text-text"
          : "border-transparent text-muted hover:border-line-strong hover:text-text"
      )}
    >
      {children}
    </button>
  );
}

function SortableTH({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <TH className={align === "right" ? "text-right" : undefined}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex items-center gap-1 rounded transition-colors hover:text-text",
          align === "right" && "flex-row-reverse",
          active && "text-text"
        )}
        aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      >
        {label}
        {active ? (
          dir === "asc" ? (
            <ArrowUp className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3 w-3" aria-hidden="true" />
          )
        ) : (
          <span className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
    </TH>
  );
}

function PanelFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-[13.5px] font-semibold text-text">{value}</dd>
    </div>
  );
}

const OFFICER_SIGNAL_INFO: Record<string, { label: string; unit: string; icon: React.ReactNode }> = {
  optical: { label: "Crop greenness", unit: "", icon: <Sprout className="h-3.5 w-3.5" aria-hidden="true" /> },
  flood_sar: { label: "Flood radar", unit: "", icon: <Radar className="h-3.5 w-3.5" aria-hidden="true" /> },
  thermal_lst: { label: "Ground heat", unit: " °C", icon: <Thermometer className="h-3.5 w-3.5" aria-hidden="true" /> },
  soil_moisture: { label: "Water in soil", unit: "%", icon: <Droplets className="h-3.5 w-3.5" aria-hidden="true" /> },
  weather: { label: "Rain and weather", unit: " mm", icon: <CloudRain className="h-3.5 w-3.5" aria-hidden="true" /> },
};

function OfficerTrafficAnalysis({
  claim,
  decision,
  assessment,
}: {
  claim: Claim | null;
  decision: DecisionEvaluation | null;
  assessment: DamageAssessment | null;
}) {
  const aiScore = decision?.score ?? scoreToPct(assessment?.combined_score ?? claim?.ai_damage_score);
  const confidencePct =
    decision?.confidence != null
      ? Math.round(decision.confidence * 100)
      : assessment?.confidence != null
      ? Math.round((assessment.confidence <= 1 ? assessment.confidence * 100 : assessment.confidence))
      : null;

  const meta = trafficMetaFromLight(decision?.light ?? null, aiScore);
  const signalsRaw = decision?.ai_evidence?.signals ? Object.entries(decision.ai_evidence.signals) : [];
  const signals = signalsRaw.filter(([key, sig]) => {
    const k = sig.signal_key || key;
    const noData = sig.value === null || sig.value === undefined || sig.provenance === "unavailable";
    return !(k === "ground_sensor" && noData);
  });
  const liveCount = signals.filter(([, s]) => s.provenance === "live").length;
  const damageVotes = signals.filter(
    ([, s]) => s.value !== null && s.value !== undefined && s.provenance !== "unavailable" && s.indicates_damage
  ).length;
  const measuredCount = signals.filter(
    ([, s]) => s.value !== null && s.value !== undefined && s.provenance !== "unavailable"
  ).length;

  const subScores = [
    { label: "Satellite crop & radar", value: scoreToPct(assessment?.satellite_score) },
    { label: "Weather & rainfall", value: scoreToPct(assessment?.weather_score) },
    { label: "Field photo check", value: scoreToPct(assessment?.image_score) },
    { label: "Combined AI score", value: aiScore },
  ];

  const lamps: { key: "red" | "yellow" | "green"; label: string; activeCls: string }[] = [
    { key: "red", label: "Red", activeCls: "bg-problem ring-2 ring-problem/25" },
    { key: "yellow", label: "Yellow", activeCls: "bg-warning ring-2 ring-warning/25" },
    { key: "green", label: "Green", activeCls: "bg-ok ring-2 ring-ok/25" },
  ];

  return (
    <div className="space-y-3">
      {/* 1. Traffic Light Decision Card */}
      <div className="rounded-xl border border-line bg-surface-2 p-4">
        <div className="flex items-start gap-3.5">
          <div
            className="flex shrink-0 flex-col items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-2.5"
            aria-label={`Traffic light: ${meta.shortLabel}`}
          >
            {lamps.map((lamp) => (
              <span
                key={lamp.key}
                title={lamp.label}
                className={cn(
                  "h-3.5 w-3.5 rounded-full transition-all",
                  meta.light === lamp.key ? lamp.activeCls : "bg-line-strong/60"
                )}
              />
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Traffic light analysis
              </span>
              {decision?.ai_evidence?.provenance_overall ? (
                <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10.5px] font-semibold text-text">
                  {decision.ai_evidence.provenance_overall === "live"
                    ? "All live readings"
                    : "Includes latest archive"}
                </span>
              ) : null}
            </div>

            <h3 className="mt-1 text-[15px] font-bold leading-snug text-text">{meta.title}</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              {decision?.message || decision?.ai_evidence?.verdict_reason || meta.actionHint}
            </p>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-line bg-surface px-2.5 py-2">
                <span className="block text-[10.5px] text-muted">AI damage score</span>
                <span className="mt-0.5 block text-[15px] font-bold tabular-nums text-text">
                  {aiScore != null ? `${aiScore} / 100` : "Not scored"}
                </span>
              </div>
              <div className="rounded-lg border border-line bg-surface px-2.5 py-2">
                <span className="block text-[10.5px] text-muted">AI confidence</span>
                <span className="mt-0.5 block text-[15px] font-bold tabular-nums text-text">
                  {confidencePct != null ? `${confidencePct}%` : "—"}
                </span>
              </div>
              <div className="rounded-lg border border-line bg-surface px-2.5 py-2">
                <span className="block text-[10.5px] text-muted">Signals flagged</span>
                <span className="mt-0.5 block text-[15px] font-bold tabular-nums text-text">
                  {measuredCount > 0 ? `${damageVotes} of ${measuredCount}` : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {decision?.p_no_damage != null && decision?.p_moderate != null && decision?.p_severe != null ? (
          <div className="mt-3 border-t border-line pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
              <span>Loss likelihood breakdown</span>
              <span className="tabular-nums">
                No loss {Math.round(decision.p_no_damage * 100)}% · Moderate{" "}
                {Math.round(decision.p_moderate * 100)}% · Severe {Math.round(decision.p_severe * 100)}%
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface">
              <div
                className="bg-ok"
                style={{ width: `${Math.max(0, Math.round(decision.p_no_damage * 100))}%` }}
                title={`No damage: ${Math.round(decision.p_no_damage * 100)}%`}
              />
              <div
                className="bg-warning"
                style={{ width: `${Math.max(0, Math.round(decision.p_moderate * 100))}%` }}
                title={`Moderate loss: ${Math.round(decision.p_moderate * 100)}%`}
              />
              <div
                className="bg-problem"
                style={{ width: `${Math.max(0, Math.round(decision.p_severe * 100))}%` }}
                title={`Severe loss: ${Math.round(decision.p_severe * 100)}%`}
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* 2. Sub-score breakdown */}
      <div className="rounded-xl border border-line bg-surface-2 p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold text-text">How the AI score was built</h3>
          <span className="text-[11px] text-muted">0 (healthy) to 100 (severe)</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {subScores.map((item) => (
            <div key={item.label} className="rounded-lg border border-line bg-surface px-3 py-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted">{item.label}</span>
                <span className="font-bold tabular-nums text-text">
                  {item.value != null ? `${item.value}%` : "Not scored"}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                {item.value != null ? (
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      item.value >= 75 ? "bg-problem" : item.value >= 35 ? "bg-warning" : "bg-ok"
                    )}
                    style={{ width: `${Math.min(100, Math.max(0, item.value))}%` }}
                  />
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Measured satellite & weather signals */}
      {signals.length > 0 ? (
        <div className="rounded-xl border border-line bg-surface-2 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-text">Readings checked for this plot</h3>
            <span className="text-[11px] text-muted">
              {liveCount} of {signals.length} live today
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {signals.map(([key, sig]) => {
              const k = sig.signal_key || key;
              const info = OFFICER_SIGNAL_INFO[k] || {
                label: sig.name,
                unit: "",
                icon: <Sprout className="h-3.5 w-3.5" aria-hidden="true" />,
              };
              const noReading =
                sig.value === null || sig.value === undefined || sig.provenance === "unavailable";
              return (
                <div key={key} className="rounded-lg border border-line bg-surface p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-text">
                      <span className="text-muted">{info.icon}</span>
                      {info.label}
                    </span>
                    <span className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
                      {sig.provenance === "live" ? "Live" : sig.provenance === "archive" ? "Archive" : "No data"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-[16px] font-bold tabular-nums text-text">
                      {noReading ? "—" : `${sig.value}${info.unit}`}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                        noReading
                          ? "bg-surface-2 text-muted"
                          : sig.indicates_damage
                          ? "bg-warning-soft text-warning"
                          : "bg-ok-soft text-ok"
                      )}
                    >
                      {noReading ? "No reading" : sig.indicates_damage ? "Damage signal" : "Normal"}
                    </span>
                  </div>
                  {sig.reason ? (
                    <p className="mt-1 text-[11.5px] leading-snug text-muted">{sig.reason}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AFIITable({
  zones,
  payouts,
  loading,
  approvingId,
  disbursingId,
  onApprove,
  onDisburse,
  onRefresh,
  onOpenClaims,
}: {
  zones: AFIIZone[];
  payouts: AFIIPayout[];
  loading: boolean;
  approvingId: number | null;
  disbursingId: number | null;
  onApprove: (id: number) => void;
  onDisburse: (id: number) => void;
  onRefresh: () => void;
  onOpenClaims: () => void;
}) {
  const totalPayout = payouts.reduce((sum, p) => sum + (Number(p.total_payout) || 0), 0);

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-text">Animal insurance (AFII)</h2>
            <p className="mt-0.5 max-w-[65ch] text-[13px] text-muted">
              Parametric cover for grazing zones. When vegetation or dry matter falls below the trigger,
              payment is released automatically.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-surface-2 px-3 py-2 text-right">
              <p className="text-[11px] text-muted">Season payouts</p>
              <p className="text-[15px] font-bold tabular-nums text-text">{inr(totalPayout)}</p>
            </div>
            <IconButton label="Refresh animal zones" onClick={onRefresh}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </IconButton>
          </div>
        </div>
      </section>

      <section className="card overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : zones.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Sprout}
              title="No grazing zones yet"
              description="Zones appear once animal policies are registered for your block."
              action={
                <Button size="sm" variant="secondary" onClick={onOpenClaims}>
                  Back to crop claims
                </Button>
              }
            />
          </div>
        ) : (
          <div className="max-h-[calc(100vh-330px)] overflow-auto">
            <Table>
              <THead>
                <tr>
                  <TH>Grazing zone</TH>
                  <TH>District / State</TH>
                  <TH>VCI score</TH>
                  <TH>Dry matter</TH>
                  <TH>Days to trigger</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Action</TH>
                </tr>
              </THead>
              <TBody>
                {zones.map((zone) => {
                  const isVciBreached = zone.vci_score < 35 || (zone.vci_breach ?? false);
                  const isDmBreached =
                    (zone.dm_shortfall_breach ?? false) ||
                    (zone.dm_available_kg_ha ?? 9999) < (zone.dm_required_kg_ha ?? 0);
                  const isTriggered = isVciBreached || isDmBreached || zone.vci_status === "triggered";
                  const isWatch = zone.vci_status === "watch";
                  const payout = zone.active_payout;
                  const payoutStatus = payout
                    ? payout.status
                    : isTriggered
                    ? "triggered"
                    : isWatch
                    ? "watch"
                    : "normal";

                  return (
                    <TR key={zone.id}>
                      <TD>
                        <p className="font-medium text-text">{zone.name}</p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {zone.num_households} households · {zone.livestock_count} animals ·{" "}
                          {zone.area_hectares ?? 100} ha
                        </p>
                      </TD>
                      <TD className="text-[13px] text-muted">
                        {zone.district}, {zone.state}
                      </TD>
                      <TD>
                        <span
                          className={cn(
                            "text-[13px] font-semibold tabular-nums",
                            isVciBreached ? "text-problem" : "text-text"
                          )}
                        >
                          {zone.vci_score.toFixed(1)}%
                        </span>
                        <span className="ml-1 text-[11px] text-muted">/ 35%</span>
                      </TD>
                      <TD>
                        <span
                          className={cn(
                            "text-[13px] font-semibold tabular-nums",
                            isDmBreached ? "text-problem" : "text-text"
                          )}
                        >
                          {(zone.dm_available_kg_ha ?? 0).toFixed(0)}
                        </span>
                        <span className="ml-1 text-[11px] text-muted">
                          kg/ha · need {(zone.dm_required_kg_ha ?? 0).toFixed(0)}
                        </span>
                      </TD>
                      <TD className="text-[13px]">
                        {isTriggered ? (
                          <Badge tone="danger">Breached</Badge>
                        ) : zone.days_to_breach !== null && zone.days_to_breach !== undefined ? (
                          <span
                            className={cn(
                              "font-semibold tabular-nums",
                              zone.days_to_breach <= 30 ? "text-warning" : "text-text"
                            )}
                          >
                            {zone.days_to_breach.toFixed(0)} days
                          </span>
                        ) : (
                          <span className="text-muted">Stable</span>
                        )}
                      </TD>
                      <TD>
                        {payoutStatus === "paid" ? (
                          <Badge tone="success">Paid</Badge>
                        ) : payoutStatus === "approved" ? (
                          <Badge tone="info">Approved</Badge>
                        ) : payoutStatus === "triggered" ? (
                          <Badge tone="danger" dot>
                            Payment due
                          </Badge>
                        ) : isWatch ? (
                          <Badge tone="warning" dot>
                            Watch
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Normal</Badge>
                        )}
                      </TD>
                      <TD className="text-right">
                        {payout && payout.status === "triggered" ? (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => onApprove(payout.id)}
                            loading={approvingId === payout.id}
                            className="whitespace-nowrap"
                          >
                            Approve payment
                          </Button>
                        ) : payout && payout.status === "approved" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onDisburse(payout.id)}
                            loading={disbursingId === payout.id}
                            className="whitespace-nowrap"
                          >
                            Pay farmers
                          </Button>
                        ) : (
                          <span className="text-[12px] text-muted">No action</span>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
