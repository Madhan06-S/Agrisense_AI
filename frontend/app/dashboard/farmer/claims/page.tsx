"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Loader2,
  Plus,
  IndianRupee,
  CheckCircle,
  Clock,
  XCircle,
  MapPin,
  CreditCard,
  Smartphone,
  ArrowUpRight,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { FarmerShell } from "@/components/farmer/FarmerShell";
import FloatingVoiceCopilot from "@/components/FloatingVoiceCopilot";

interface PayoutRecord {
  id: number;
  transaction_id: string;
  amount_inr: number;
  status: string;
  trigger_source: string;
  dispatched_at: string | null;
}

interface FieldAgentDispatch {
  id: number;
  agent_name: string;
  agent_phone: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  dispatched_at: string | null;
}

interface Claim {
  id: number;
  farm_id: number;
  claim_type: string;
  description: string;
  status: string;
  submitted_at: string;
  ai_score: number | null;
  officer_remarks: string | null;
  payout_amount: number | null;
  damage_percent: number | null;
  farm_area: number | null;
  sum_insured: number | null;
  payout_record: PayoutRecord | null;
  field_agent_dispatch: FieldAgentDispatch | null;
}

export default function MyClaimsPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchClaims();
  }, []);

  async function fetchClaims() {
    try {
      try {
        localStorage.removeItem("agrisense_cached_claims");
      } catch {}

      const res = await apiFetch("/claims");
      const apiClaims: Claim[] = await res.json();
      setClaims(Array.isArray(apiClaims) ? apiClaims : []);
    } catch (e) {
      console.error("Failed to load claims:", e);
      setClaims([]);
    } finally {
      setLoading(false);
    }
  }

  const totalPayout = claims
    .filter((c) => (c.status === "approved" || c.status === "payout_processed") && c.payout_amount)
    .reduce((sum, c) => sum + (c.payout_amount || 0), 0);

  const approvedCount = claims.filter(
    (c) => c.status === "approved" || c.status === "payout_processed"
  ).length;

  return (
    <FarmerShell>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <p className="text-[12px] font-medium text-muted">Claims ledger</p>
            <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] text-text sm:text-[32px]">
              Your crop claims
            </h1>
            <p className="mt-1 text-[13.5px] text-muted">
              Photos, verification status, and payouts in one ledger.
            </p>
          </div>

          <Link
            href="/dashboard/farmer/claims/new"
            className="group inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-primary pl-4 pr-2 text-[13.5px] font-medium text-on-primary transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-primary-strong active:scale-[0.985]"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>File new claim</span>
            <span className="grid h-6 w-6 place-items-center rounded-md bg-white/15 transition-transform duration-300 group-hover:translate-x-0.5">
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        </motion.div>

        {/* Hairline summary strip */}
        <section className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <div className="px-4 py-4 sm:px-5">
            <p className="text-[12px] font-medium text-muted">Total claims</p>
            <p className="mt-1 text-[24px] font-semibold tracking-tight tabular-nums text-text sm:text-[26px]">
              {claims.length}
            </p>
          </div>
          <div className="px-4 py-4 sm:px-5">
            <p className="text-[12px] font-medium text-muted">Approved</p>
            <p className="mt-1 text-[24px] font-semibold tracking-tight tabular-nums text-ok sm:text-[26px]">
              {approvedCount}
            </p>
          </div>
          <div className="px-4 py-4 sm:px-5">
            <p className="text-[12px] font-medium text-muted">Total payout</p>
            <p className="mt-1 text-[24px] font-semibold tracking-tight tabular-nums text-primary sm:text-[26px]">
              ₹{totalPayout.toLocaleString("en-IN")}
            </p>
          </div>
        </section>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : claims.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border border-line/80 bg-[#E7EAE4]/70 p-1.5"
          >
            <div className="rounded-[13px] border border-line bg-surface p-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-muted" />
              <h2 className="mt-4 text-[18px] font-semibold text-text">No claims yet</h2>
              <p className="mx-auto mt-1.5 max-w-[38ch] text-[13.5px] text-muted">
                Submit your first crop damage claim and we will verify your plot with satellite and weather records.
              </p>
              <Link
                href="/dashboard/farmer/claims/new"
                className="group mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-primary pl-4 pr-2 text-[13.5px] font-medium text-on-primary transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-primary-strong active:scale-[0.985]"
              >
                <Plus className="h-4 w-4" />
                <span>File a claim</span>
                <span className="grid h-6 w-6 place-items-center rounded-md bg-white/15 transition-transform duration-300 group-hover:translate-x-0.5">
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-5"
          >
            <div className="rounded-2xl border border-line/80 bg-[#E7EAE4]/70 p-1.5">
              <div className="overflow-hidden rounded-[13px] border border-line bg-surface">
                <div className="hidden grid-cols-12 gap-4 border-b border-line bg-surface-2/60 px-5 py-3 text-[11.5px] font-medium text-muted lg:grid">
                  <span className="col-span-1">Claim</span>
                  <span className="col-span-3">Damage</span>
                  <span className="col-span-2">Filed</span>
                  <span className="col-span-2">Evidence</span>
                  <span className="col-span-2">Status</span>
                  <span className="col-span-2 text-right">Payout</span>
                </div>

                <ul className="divide-y divide-line">
                  {claims.map((claim: any) => (
                    <li key={claim.id} className="grid gap-3 px-5 py-4 transition-colors hover:bg-surface-2/40 lg:grid-cols-12 lg:items-center lg:gap-4">
                      <div className="lg:col-span-1">
                        <span className="text-[12.5px] font-semibold tabular-nums text-primary">
                          #{String(claim.id).padStart(4, "0")}
                        </span>
                      </div>

                      <div className="lg:col-span-3">
                        <p className="text-[14px] font-semibold capitalize text-text">{claim.claim_type}</p>
                        <p className="mt-0.5 max-w-xs truncate text-[12px] text-muted">{claim.description}</p>
                      </div>

                      <div className="text-[12.5px] tabular-nums text-muted lg:col-span-2">
                        {claim.submitted_at
                          ? new Date(claim.submitted_at).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })
                          : "—"}
                      </div>

                      <div className="lg:col-span-2">
                        {claim.images && claim.images.length > 0 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/25 bg-ok-soft px-2.5 py-0.5 text-[11px] font-medium text-ok">
                            <CheckCircle className="h-3 w-3" />
                            {claim.images.filter((i: any) => (typeof i === "object" ? i.verified : true)).length}{" "}
                            verified
                          </span>
                        ) : (
                          <span className="text-[12px] text-muted">No photos</span>
                        )}

                        {claim.field_agent_dispatch ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary-soft px-2 py-0.5 text-[10.5px] font-medium text-primary">
                              <Smartphone className="h-3 w-3" />
                              {claim.field_agent_dispatch.agent_name}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-muted">
                              <MapPin className="h-3 w-3" />
                              {claim.field_agent_dispatch.latitude != null &&
                              claim.field_agent_dispatch.longitude != null
                                ? `${claim.field_agent_dispatch.latitude.toFixed(2)}, ${claim.field_agent_dispatch.longitude.toFixed(2)}`
                                : "GPS set"}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      <div className="lg:col-span-2">
                        <StatusBadge status={claim.status} payoutAmount={claim.payout_amount} />
                        {claim.officer_remarks && (
                          <p className="mt-1.5 rounded-lg border border-line bg-surface-2/60 p-2 text-[11.5px] leading-relaxed text-muted">
                            <span className="font-medium text-text">Note:</span> {claim.officer_remarks}
                          </p>
                        )}
                      </div>

                      <div className="lg:col-span-2 lg:text-right">
                        {claim.payout_record ? (
                          <div className="inline-flex flex-col items-start lg:items-end">
                            <span className="inline-flex items-center gap-1 text-[13.5px] font-semibold tabular-nums text-ok">
                              <CreditCard className="h-3.5 w-3.5" />₹
                              {claim.payout_record.amount_inr.toLocaleString("en-IN")}
                            </span>
                            <span className="mt-0.5 text-[11px] tabular-nums text-muted">
                              {claim.payout_record.transaction_id}
                            </span>
                          </div>
                        ) : (claim.status === "approved" || claim.status === "payout_processed") &&
                          claim.payout_amount ? (
                          <span className="inline-flex items-center gap-1 text-[13.5px] font-semibold tabular-nums text-ok">
                            <IndianRupee className="h-3.5 w-3.5" />
                            {claim.payout_amount.toLocaleString("en-IN")}
                          </span>
                        ) : claim.status === "approved" ? (
                          <span className="text-[12px] text-warning">Calculating…</span>
                        ) : (
                          <span className="text-[12px] text-muted">—</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line border-l-2 border-l-primary bg-surface p-4.5">
              <p className="text-[13px] text-muted">
                Something not paid or unclear? Ask your crop assistant or contact your officer.
              </p>
              <Link
                href="/dashboard/farmer/copilot"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
              >
                Ask the copilot <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </motion.div>
        )}
      </div>

      <FloatingVoiceCopilot />
    </FarmerShell>
  );
}

function StatusBadge({ status, payoutAmount }: { status: string; payoutAmount?: number | null }) {
  const styles: Record<string, string> = {
    submitted: "border-warning/25 bg-warning-soft text-warning",
    under_review: "border-line bg-surface-2 text-text",
    approved: "border-ok/25 bg-ok-soft text-ok",
    payout_processed: "border-ok/25 bg-ok-soft text-ok",
    paid: "border-ok/25 bg-ok-soft text-ok",
    rejected: "border-problem/25 bg-problem-soft text-problem",
  };

  const getLabel = () => {
    if (status === "approved" || status === "payout_processed" || status === "paid") {
      return payoutAmount ? `Paid ₹${payoutAmount.toLocaleString("en-IN")}` : "Approved (payout ready)";
    }
    if (status === "submitted") return "Officer is checking";
    if (status === "under_review") return "Need more photos / info";
    if (status === "rejected") return "Claim rejected";
    return status;
  };

  const getIcon = () => {
    if (status === "rejected") return <XCircle className="h-3 w-3" />;
    if (status === "submitted") return <Clock className="h-3 w-3" />;
    if (status === "under_review") return <FileText className="h-3 w-3" />;
    return <CheckCircle className="h-3 w-3" />;
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
        styles[status] || styles.submitted
      }`}
    >
      {getIcon()}
      {getLabel()}
    </span>
  );
}
