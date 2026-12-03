"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Loader2,
  Search,
  LogOut,
  RefreshCw,
  ChevronRight,
  Clock,
  CheckCircle2,
  FileText,
  PawPrint,
  Download,
  Users,
} from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import GovFooter from "@/components/GovFooter";

interface Claim {
  id: number;
  farmer_name?: string;
  farm_name?: string;
  claim_type: string;
  submitted_at: string;
  status: string;
  ai_score: number | null;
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

function queueStatusPlain(status: string) {
  switch (status) {
    case "submitted":
      return "Waiting for review";
    case "under_review":
      return "Officer checking";
    case "field_visit_required":
      return "Field visit needed";
    case "pending_evidence":
      return "Waiting for photos";
    case "approved":
      return "Approved";
    case "payout_processed":
      return "Paid to farmer";
    case "rejected":
      return "Rejected";
    default:
      return status.replace(/_/g, " ");
  }
}

/** Damage score may arrive as 0–1 or 0–100; show it as a whole percentage. */
function damagePercent(score: number | null | undefined): string | null {
  if (score === null || score === undefined) return null;
  return `${Math.round(score <= 1 ? score * 100 : score)}%`;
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

/** Colour + one-line instruction per status, so a card can be read at a glance. */
function statusStyle(status: string) {
  switch (status) {
    case "approved":
    case "payout_processed":
      return { bar: "border-l-emerald-500", pill: "bg-emerald-50 text-emerald-800 border-emerald-200" };
    case "rejected":
      return { bar: "border-l-slate-400", pill: "bg-slate-100 text-slate-600 border-slate-200" };
    default:
      return { bar: "border-l-amber-400", pill: "bg-amber-50 text-amber-900 border-amber-200" };
  }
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
  ndvi_current?: number;
  survival_baseline_vci?: number;
  dm_available_kg_ha?: number;
  dm_required_kg_ha?: number;
  vci_breach?: boolean;
  dm_shortfall_breach?: boolean;
  days_to_breach?: number | null;
  vci_status: "normal" | "watch" | "triggered" | string;
  status_reason?: string;
  active_payout?: AFIIPayout | null;
}

export default function OfficerClaimsQueue() {
  const router = useRouter();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [filtered, setFiltered] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"claims" | "afii">("claims");

  const [afiiZones, setAfiiZones] = useState<AFIIZone[]>([]);
  const [afiiPayouts, setAfiiPayouts] = useState<AFIIPayout[]>([]);
  const [approvingPayoutId, setApprovingPayoutId] = useState<number | null>(null);
  const [disbursingPayoutId, setDisbursingPayoutId] = useState<number | null>(null);

  function exportClaimsCsv() {
    const rows = [
      ["Claim ID", "Farmer", "Farm", "Type", "Status", "Submitted"],
      ...filtered.map((c) => [
        c.id,
        c.farmer_name || "",
        c.farm_name || "",
        c.claim_type || "",
        c.status || "",
        c.submitted_at || "",
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `claims-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    router.push("/");
  };

  useEffect(() => {
    fetchClaims();
    fetchAFIIData();
  }, []);

  async function fetchAFIIData() {
    try {
      const [zRes, pRes] = await Promise.all([apiFetch("/afii/zones"), apiFetch("/afii/payouts")]);
      const zonesData: AFIIZone[] = await zRes.json();
      // Most urgent zones first: triggered, then watch, then by lowest VCI.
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
      setAfiiPayouts(await pRes.json());
    } catch (e) {
      console.warn("Error fetching AFII data for officer:", e);
    }
  }

  async function handleApproveAFIIPayout(payoutId: number) {
    setApprovingPayoutId(payoutId);
    try {
      const res = await apiFetch(`/afii/payouts/${payoutId}/approve`, { method: "POST" });
      if (res.ok) {
        await fetchAFIIData();
      }
    } catch (e) {
      console.error("Approve payout error:", e);
    } finally {
      setApprovingPayoutId(null);
    }
  }

  async function handleDisburseAFIIPayout(payoutId: number) {
    setDisbursingPayoutId(payoutId);
    try {
      const res = await apiFetch(`/afii/payouts/${payoutId}/disburse`, { method: "POST" });
      if (res.ok) {
        await fetchAFIIData();
      }
    } catch (e) {
      console.error("Disburse payout error:", e);
    } finally {
      setDisbursingPayoutId(null);
    }
  }

  useEffect(() => {
    let result = [...claims];

    // Sort claims by urgency: field_visit_required and submitted first
    result.sort((a, b) => {
      const urgencyScore = (status: string) => {
        if (status === "field_visit_required" || status === "under_review") return 1;
        if (status === "submitted") return 2;
        return 3;
      };
      return urgencyScore(a.status) - urgencyScore(b.status);
    });

    if (filter !== "all") {
      if (filter === "pending") {
        result = result.filter((c) =>
          ["submitted", "under_review", "field_visit_required", "pending_evidence"].includes(c.status)
        );
      } else {
        result = result.filter((c) => c.status === filter);
      }
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (c) =>
          c.farmer_name?.toLowerCase().includes(q) ||
          c.farm_name?.toLowerCase().includes(q) ||
          c.claim_type?.toLowerCase().includes(q) ||
          String(c.id).includes(q)
      );
    }

    setFiltered(result);
  }, [claims, filter, search]);

  async function fetchClaims() {
    setLoading(true);
    try {
      let fetchedData: Claim[] = [];
      try {
        const res = await apiFetch("/officer/claims");
        fetchedData = await res.json();
      } catch {
        try {
          const altRes = await apiFetch("/claims");
          fetchedData = await altRes.json();
        } catch (err) {
          console.warn("Officer claims fetch error:", err);
        }
      }
      setClaims(fetchedData);
      setFiltered(fetchedData);
    } catch (e) {
      console.error("Failed to load claims:", e);
    } finally {
      setLoading(false);
    }
  }

  const stats = {
    total: claims.length,
    pending: claims.filter((c) =>
      ["submitted", "under_review", "field_visit_required", "pending_evidence"].includes(c.status)
    ).length,
    approved: claims.filter((c) => ["approved", "payout_processed"].includes(c.status)).length,
    triggeredAfii: afiiZones.filter((z) => z.vci_score < 35 || z.vci_status === "triggered").length,
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7F2] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#15803d]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7F2] text-slate-900 font-sans flex flex-col justify-between">
      {/* Header */}
      <header className="bg-white border-b border-[#E4E9DF] sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex justify-between items-center gap-3">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-[#15803d] grid place-items-center">
              <Shield className="w-4 h-4 text-white" />
            </span>
            <span className="font-extrabold text-slate-900 text-base tracking-tight">
              AgriSense <span className="text-[#15803d]">Officer</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/officer/farmers"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 px-3 py-1.5 text-xs font-bold"
            >
              + Register farmer
            </Link>
            <span className="hidden md:inline text-xs text-slate-500">
              Officer: <span className="font-semibold text-slate-800">{typeof window !== "undefined" ? localStorage.getItem("user_name") || "On duty" : "On duty"}</span>
            </span>
            <button
              onClick={handleLogout}
              className="w-8 h-8 rounded-full bg-slate-100 grid place-items-center text-slate-600 hover:bg-slate-200"
              aria-label="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex-1 w-full space-y-6 pb-14">
        {/* Title */}
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Claims for review</h1>
          <p className="mt-1 text-sm text-slate-500">Open a claim, read the summary, then approve or reject.</p>
        </div>

        {/* Summary tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatTile icon={<FileText className="w-4 h-4" />} label="All claims" value={stats.total} tone="slate" />
          <StatTile
            icon={<Clock className="w-4 h-4" />}
            label="Need your action"
            value={stats.pending}
            tone="amber"
          />
          <StatTile
            icon={<CheckCircle2 className="w-4 h-4" />}
            label="Approved"
            value={stats.approved}
            tone="emerald"
          />
          <StatTile
            icon={<PawPrint className="w-4 h-4" />}
            label="Zones triggered"
            value={stats.triggeredAfii}
            tone="red"
          />
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 text-xs font-bold">
          <button
            onClick={() => setActiveTab("claims")}
            className={`rounded-lg py-2 transition-colors ${
              activeTab === "claims" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Crop claims ({claims.length})
          </button>
          <button
            onClick={() => setActiveTab("afii")}
            className={`rounded-lg py-2 transition-colors ${
              activeTab === "afii" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Animal zones ({afiiZones.length})
          </button>
        </div>

        {/* Crop claims */}
        {activeTab === "claims" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-1 bg-white border border-[#E4E9DF] p-1 rounded-xl text-xs font-semibold">
                {["all", "pending", "approved", "rejected"].map((key) => (
                  <button
                    key={key}
                    onClick={() => setFilter(key)}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      filter === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {key === "all" ? "All" : key === "pending" ? "Needs action" : key.charAt(0).toUpperCase() + key.slice(1)}
                  </button>
                ))}
              </div>

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search farmer, farm or claim number"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E4E9DF] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                />
              </div>

              <button
                onClick={exportClaimsCsv}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#E4E9DF] hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center">
                <p className="text-sm font-semibold text-slate-700">No claims in this list</p>
                <p className="text-xs text-slate-500 mt-1">Try another filter or clear the search.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((claim) => {
                  const s = statusStyle(claim.status);
                  const isPending = ["submitted", "under_review", "field_visit_required", "pending_evidence"].includes(
                    claim.status
                  );
                  return (
                    <Link
                      key={claim.id}
                      href={`/dashboard/officer/claims/${claim.id}`}
                      className={`block premium-card border-l-4 ${s.bar} p-4 hover:shadow-md hover:border-slate-300 transition-all`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-400">Claim #CLM-{claim.id}</span>
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${s.pill}`}>
                          {queueStatusPlain(claim.status)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 leading-snug">
                            {claim.farmer_name || "Farmer name not recorded"}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {claim.farm_name || "Farm not recorded"} · {claimTypePlain(claim.claim_type)}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            Filed{" "}
                            {claim.submitted_at
                              ? new Date(claim.submitted_at).toLocaleDateString(undefined, {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })
                              : "date not recorded"}
                            {damagePercent(claim.ai_score) ? ` · ${damagePercent(claim.ai_score)} damage` : ""}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${
                            isPending ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isPending ? "Review claim" : "View claim"}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Animal zones */}
        {activeTab === "afii" && (
          <div className="premium-card p-5 space-y-4">
            <div className="flex justify-between items-start gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Animal insurance zones</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  When grazing land gets too dry, farmers with animals are paid automatically.
                </p>
              </div>
              <button onClick={fetchAFIIData} className="p-1.5 text-slate-400 hover:text-slate-700" title="Refresh">
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[11px] uppercase">
                    <th className="py-2.5 px-3">Grazing zone</th>
                    <th className="py-2.5 px-3">District / State</th>
                    <th className="py-2.5 px-3">VCI score</th>
                    <th className="py-2.5 px-3">DM/ha vs baseline</th>
                    <th className="py-2.5 px-3">Days to breach</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {afiiZones.map((zone) => {
                    const isVciBreached = zone.vci_score < 35.0 || (zone.vci_breach ?? false);
                    const isDmBreached =
                      (zone.dm_shortfall_breach ?? false) ||
                      (zone.dm_available_kg_ha ?? 9999) < (zone.dm_required_kg_ha ?? 0);
                    const isTriggered = isVciBreached || isDmBreached || zone.vci_status === "triggered";
                    const isWatch = zone.vci_status === "watch";

                    const payout = zone.active_payout;
                    const payoutStatus = payout ? payout.status : isTriggered ? "triggered" : isWatch ? "watch" : "normal";

                    return (
                      <tr
                        key={zone.id}
                        className={
                          isTriggered ? "bg-red-50/40 hover:bg-red-50/70" : isWatch ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50"
                        }
                      >
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{zone.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {zone.num_households} households · {zone.livestock_count} animals · {zone.area_hectares ?? 100} ha
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {zone.district}, {zone.state}
                        </td>

                        <td className="py-3 px-3">
                          {isVciBreached ? (
                            <span className="font-bold text-red-700 bg-red-100 px-1.5 py-0.5 rounded border border-red-200">
                              {zone.vci_score.toFixed(1)}% <span className="text-[11px] font-normal">(limit 35.0%)</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-800">
                              {zone.vci_score.toFixed(1)}% <span className="text-[11px] font-normal text-slate-400">(limit 35.0%)</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {isDmBreached ? (
                            <span className="font-bold text-red-700 bg-red-100 px-1.5 py-0.5 rounded border border-red-200 block">
                              {(zone.dm_available_kg_ha ?? 0).toFixed(0)} kg DM/ha{" "}
                              <span className="text-[11px] font-normal">(need {(zone.dm_required_kg_ha ?? 0).toFixed(0)})</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-800 block">
                              {(zone.dm_available_kg_ha ?? 0).toFixed(0)} kg DM/ha{" "}
                              <span className="text-[11px] font-normal text-slate-400">(need {(zone.dm_required_kg_ha ?? 0).toFixed(0)})</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {isTriggered ? (
                            <span className="text-[11px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200">
                              Already breached
                            </span>
                          ) : zone.days_to_breach !== null && zone.days_to_breach !== undefined ? (
                            <span
                              className={`text-[11px] font-semibold ${
                                zone.days_to_breach <= 30
                                  ? "text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200 font-bold"
                                  : "text-slate-700"
                              }`}
                            >
                              {zone.days_to_breach.toFixed(0)} days
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Stable (over 60 days)</span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {payoutStatus === "paid" ? (
                            <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] px-2 py-0.5 rounded uppercase font-bold">
                              Paid
                            </span>
                          ) : payoutStatus === "approved" ? (
                            <span className="bg-blue-100 text-blue-800 border border-blue-300 text-[11px] px-2 py-0.5 rounded uppercase font-bold">
                              Approved, not paid
                            </span>
                          ) : payoutStatus === "triggered" ? (
                            <span className="bg-red-100 text-red-800 border border-red-300 text-[11px] px-2 py-0.5 rounded uppercase font-bold">
                              Payment due
                            </span>
                          ) : isWatch ? (
                            <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[11px] px-2 py-0.5 rounded uppercase font-bold">
                              Watch
                            </span>
                          ) : (
                            <span className="bg-slate-100 text-slate-700 border border-slate-200 text-[11px] px-2 py-0.5 rounded uppercase font-medium">
                              Normal
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right">
                          {payout && payout.status === "triggered" ? (
                            <button
                              onClick={() => handleApproveAFIIPayout(payout.id)}
                              disabled={approvingPayoutId === payout.id}
                              className="bg-[#15803d] hover:bg-[#166534] text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                            >
                              {approvingPayoutId === payout.id ? "Approving…" : "Approve payment"}
                            </button>
                          ) : payout && payout.status === "approved" ? (
                            <button
                              onClick={() => handleDisburseAFIIPayout(payout.id)}
                              disabled={disbursingPayoutId === payout.id}
                              className="bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                            >
                              {disbursingPayoutId === payout.id ? "Paying…" : "Pay farmers"}
                            </button>
                          ) : payout && payout.status === "paid" ? (
                            <span className="text-[11px] text-emerald-700 font-semibold">Paid (#{payout.reference_id})</span>
                          ) : isWatch ? (
                            <span className="text-[11px] text-amber-800">SMS warning sent</span>
                          ) : (
                            <span className="text-[11px] text-slate-400">No action</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <Users className="w-3.5 h-3.5" />
          Amber claims are waiting for your decision.
        </div>
      </main>

      <GovFooter label="Agriculture Officer Verification Console" />
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "slate" | "amber" | "emerald" | "red";
}) {
  const tones = {
    slate: "bg-white text-slate-900 border-[#E4E9DF]",
    amber: "bg-amber-50 text-amber-900 border-amber-200",
    emerald: "bg-emerald-50 text-emerald-900 border-emerald-200",
    red: "bg-red-50 text-red-900 border-red-200",
  };
  return (
    <div className={`rounded-2xl border p-3.5 ${tones[tone]}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold opacity-70">
        {icon}
        {label}
      </div>
      <p className="mt-1.5 text-2xl font-extrabold tabular-nums leading-none">{value}</p>
    </div>
  );
}
