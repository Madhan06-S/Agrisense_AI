"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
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
} from "lucide-react";
import Link from "next/link";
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
      const cachedStr = localStorage.getItem("agrisense_cached_claims");
      let cachedClaims: Claim[] = cachedStr ? JSON.parse(cachedStr) : [];

      const token = localStorage.getItem("access_token");
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      let apiClaims: Claim[] = [];
      try {
        const res = await fetch("/api/v1/claims", { headers });
        if (res.ok) {
          apiClaims = await res.json();
        }
      } catch (err) {
        console.warn("Backend fetch claims error:", err);
      }

      // Combine API claims + cached claims, deduplicating by ID
      const map = new Map<number, Claim>();
      [...apiClaims, ...cachedClaims].forEach((c) => {
        if (c && c.id) map.set(c.id, c);
      });

      const combined = Array.from(map.values());
      setClaims(combined);
    } catch (e) {
      console.error("Failed to load claims:", e);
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
    <div className="flex min-h-screen flex-col font-sans text-cream">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(8,20,15,0.55)] backdrop-blur-2xl">
        <div className="mx-auto flex min-h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard/farmer"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-gold/50 hover:text-gold"
              aria-label="Back to overview"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-line" />
            <Link href="/" className="flex items-center gap-2.5" aria-label="AgriSense AI home">
              <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line">
                <span className="h-2 w-2 rounded-full bg-gold" />
              </span>
              <span className="font-serif text-lg leading-none tracking-tight">
                AgriSense <em className="text-gold">AI</em>
              </span>
            </Link>
            <span className="hidden text-[11px] uppercase tracking-[0.14em] text-muted sm:block">
              Claims
            </span>
          </div>

          <Link
            href="/dashboard/farmer/claims/new"
            className="inline-flex items-center gap-1.5 rounded-full bg-gold px-4 py-2 text-xs font-medium text-bg transition-colors hover:bg-cream"
          >
            <Plus className="h-3.5 w-3.5" />
            File new claim
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-16 sm:px-6">
        <section className="border-b border-line py-10 sm:py-14">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="ds-label">Claims ledger</p>
              <h1 className="mt-4 max-w-[16ch] font-serif text-[clamp(2.3rem,4.4vw,3.75rem)] leading-[1.05] tracking-[-0.015em] text-balance">
                Every claim, <em className="text-gold">accounted for</em>.
              </h1>
              <p className="mt-4 max-w-[54ch] text-[17px] leading-relaxed text-muted">
                Photos, verification and payout in one place. Open a claim to see exactly where it
                stands.
              </p>
            </div>

            <div className="flex flex-wrap gap-x-10 gap-y-4 border-t border-line pt-6 lg:border-t-0 lg:pt-0">
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Total claims</p>
                <p className="mt-1.5 font-mono text-3xl leading-none text-cream">{claims.length}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Approved</p>
                <p className="mt-1.5 font-mono text-3xl leading-none text-ok">{approvedCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Total payout</p>
                <p className="mt-1.5 font-mono text-3xl leading-none text-gold">
                  ₹{totalPayout.toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-gold" />
          </div>
        ) : claims.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-line p-14 text-center">
            <FileText className="mx-auto h-9 w-9 text-muted" />
            <h2 className="mt-4 font-serif text-2xl text-cream">No claims yet</h2>
            <p className="mx-auto mt-2 max-w-[38ch] text-sm text-muted">
              Submit your first crop damage claim and we will check your field from the sky.
            </p>
            <Link
              href="/dashboard/farmer/claims/new"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-medium text-bg transition-colors hover:bg-cream"
            >
              <Plus className="h-4 w-4" />
              File a claim
            </Link>
          </div>
        ) : (
          <div className="mt-8">
            <div className="hidden grid-cols-12 gap-4 border-b border-line pb-3 text-[10px] uppercase tracking-[0.14em] text-muted lg:grid">
              <span className="col-span-1">Claim</span>
              <span className="col-span-3">Damage</span>
              <span className="col-span-2">Filed</span>
              <span className="col-span-2">Evidence</span>
              <span className="col-span-2">Status</span>
              <span className="col-span-2 text-right">Payout</span>
            </div>

            <ul className="divide-y divide-[var(--border)] border-b border-line">
              {claims.map((claim: any) => (
                <li key={claim.id} className="grid gap-3 py-5 lg:grid-cols-12 lg:items-center lg:gap-4">
                  <div className="lg:col-span-1">
                    <span className="font-mono text-xs text-gold">
                      #{String(claim.id).padStart(4, "0")}
                    </span>
                  </div>

                  <div className="lg:col-span-3">
                    <p className="text-[15px] capitalize text-cream">{claim.claim_type}</p>
                    <p className="mt-0.5 max-w-xs truncate text-xs text-muted">{claim.description}</p>
                  </div>

                  <div className="font-mono text-xs text-muted lg:col-span-2">
                    {claim.submitted_at
                      ? new Date(claim.submitted_at).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "—"}
                  </div>

                  <div className="lg:col-span-2">
                    {claim.images && claim.images.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-ok/10 px-2.5 py-1 text-[10px] uppercase tracking-[0.06em] text-ok">
                        <CheckCircle className="h-3 w-3" />
                        {claim.images.filter((i: any) => (typeof i === "object" ? i.verified : true)).length}{" "}
                        verified
                      </span>
                    ) : (
                      <span className="text-xs text-muted">No photos</span>
                    )}

                    {claim.field_agent_dispatch ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-goldsoft px-2 py-0.5 text-[10px] text-gold">
                          <Smartphone className="h-3 w-3" />
                          {claim.field_agent_dispatch.agent_name}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] text-muted">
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
                      <p className="mt-1.5 rounded border border-line bg-surface p-2 text-[11px] leading-relaxed text-muted">
                        <span className="text-cream">Note:</span> {claim.officer_remarks}
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-2 lg:text-right">
                    {claim.payout_record ? (
                      <div className="inline-flex flex-col items-start lg:items-end">
                        <span className="inline-flex items-center gap-1 font-mono text-sm text-gold">
                          <CreditCard className="h-3.5 w-3.5" />₹
                          {claim.payout_record.amount_inr.toLocaleString("en-IN")}
                        </span>
                        <span className="mt-0.5 font-mono text-[10px] text-muted">
                          {claim.payout_record.transaction_id}
                        </span>
                      </div>
                    ) : (claim.status === "approved" || claim.status === "payout_processed") &&
                      claim.payout_amount ? (
                      <span className="inline-flex items-center gap-1 font-mono text-sm text-gold">
                        <IndianRupee className="h-3.5 w-3.5" />
                        {claim.payout_amount.toLocaleString("en-IN")}
                      </span>
                    ) : claim.status === "approved" ? (
                      <span className="text-xs text-gold">Calculating…</span>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface p-5">
              <p className="text-sm text-muted">
                Something not paid or not explained? An officer can look at the evidence again.
              </p>
              <Link
                href="/dashboard/farmer/copilot"
                className="inline-flex items-center gap-1.5 text-sm text-gold hover:underline"
              >
                Ask the copilot <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </main>

      <FloatingVoiceCopilot />
    </div>
  );
}

function StatusBadge({ status, payoutAmount }: { status: string; payoutAmount?: number | null }) {
  const styles: Record<string, string> = {
    submitted: "border-gold/30 bg-goldsoft text-gold",
    under_review: "border-line text-cream",
    approved: "border-ok/30 bg-ok/10 text-ok",
    payout_processed: "border-ok/30 bg-ok/10 text-ok",
    paid: "border-ok/30 bg-ok/10 text-ok",
    rejected: "border-problem/30 bg-problem/10 text-problem",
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] uppercase tracking-[0.06em] ${
        styles[status] || styles.submitted
      }`}
    >
      {getIcon()}
      {getLabel()}
    </span>
  );
}
