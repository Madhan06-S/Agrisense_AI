"use client";

import { AlertTriangle } from "lucide-react";

interface SignalDetail {
  name: string;
  value: number | null;
  unit: string;
  confidence: number;
  provenance: "live" | "archive" | "unavailable" | string;
  indicates_damage: boolean;
  agree: boolean;
  reason: string;
}

interface EvidenceData {
  claim_id?: number;
  verdict?: string;
  verdict_reason?: string;
  provenance_overall?: string;
  signals?: Record<string, SignalDetail>;
  fraud_checks?: {
    has_fraud_flag: boolean;
    flags: string[];
  };
}

interface Props {
  evidence?: EvidenceData | null;
}

export default function EvidencePanel({ evidence }: Props) {
  if (!evidence || !evidence.signals || Object.keys(evidence.signals).length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="type-sm font-bold text-slate-900 uppercase tracking-wider">
          Multi-Signal Verdict Evidence Panel
        </h3>
        <p className="type-xs text-slate-500 mt-1">
          No multi-signal evidence recorded for this claim.
        </p>
      </div>
    );
  }

  const signalsList = Object.values(evidence.signals || {});
  const liveSignalCount = signalsList.filter((sig) => sig.provenance === "live").length;
  const displayProvenance =
    evidence.provenance_overall === "unavailable" && liveSignalCount > 0
      ? "partial"
      : evidence.provenance_overall;
  const verdictReason =
    displayProvenance === "partial" && liveSignalCount > 0
      ? "Partially live data: some signals are unavailable. Routed for officer field visit."
      : evidence.verdict_reason || "No verdict reason recorded";

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h3 className="type-sm font-bold text-slate-900 uppercase tracking-wider">
            Multi-Signal Verdict Evidence Panel
          </h3>
          <p className="type-xs text-slate-500 mt-0.5">
            {verdictReason}
          </p>
        </div>
        <span className={`px-2.5 py-1 text-xs font-mono font-bold rounded border ${
          displayProvenance === "live"
            ? "bg-emerald-50 text-emerald-800 border-emerald-300"
            : "bg-amber-50 text-amber-800 border-amber-300"
        }`}>
          {displayProvenance === "live"
            ? "PROVENANCE: LIVE"
            : displayProvenance
              ? `PROVENANCE: ${displayProvenance.toUpperCase()}`
              : "PROVENANCE: NOT RECORDED"}
        </span>
      </div>

      {/* Fraud Flag Alert Banner if present */}
      {evidence.fraud_checks?.has_fraud_flag && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-lg type-xs space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Fraud Inspection Flag Logged</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-slate-700">
            {evidence.fraud_checks.flags.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Signals Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {signalsList.map((sig, idx) => {
          const isLive = sig.provenance === "live";
          const isAgree = sig.agree;

          return (
            <div
              key={idx}
              className={`p-3 rounded-lg border text-xs space-y-1.5 transition-colors ${
                isAgree
                  ? "bg-slate-50/80 border-slate-200"
                  : "bg-amber-50/50 border-amber-200/80"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{sig.name}</span>

                <div className="flex items-center gap-1.5">
                  {/* Provenance Badge */}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                      isLive
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : sig.provenance === "unavailable"
                          ? "bg-slate-100 text-slate-600 border border-slate-200"
                          : "bg-amber-100 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {isLive ? "LIVE" : sig.provenance === "unavailable" ? "UNAVAILABLE" : "ARCHIVE"}
                  </span>

                  {/* Agreement Indicator */}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      isAgree
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {isAgree ? "AGREE" : "DISAGREE"}
                  </span>
                </div>
              </div>

              {/* Value & Confidence */}
              <div className="flex items-center justify-between type-xs font-num text-slate-700">
                <span>
                  Value: <strong className="text-slate-900">{sig.value !== null && sig.value !== undefined ? sig.value : "n/a"} {sig.unit}</strong>
                </span>
                <span className="text-slate-500">
                  Confidence: <strong>{(sig.confidence * 100).toFixed(0)}%</strong>
                </span>
              </div>

              {/* One-Line Reason */}
              <p className="type-xs text-slate-600 border-t border-slate-200/60 pt-1 leading-tight">
                {sig.reason}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
