"use client";

import { useState, useEffect } from "react";
import { ShieldCheck, CheckCircle2, AlertTriangle, RefreshCw, Key, Link2, Smartphone, Building2, ChevronRight, Lock, Zap } from "lucide-react";

interface LedgerRecord {
  id: number;
  claim_id: number;
  decision: string;
  evidence_hash: string;
  previous_hash: string;
  timestamp: string;
  hash: string;
  payload_details?: any;
}

interface VerificationStatus {
  valid: boolean;
  total_records: number;
  first_broken_link: number | null;
  message?: string;
  reason?: string;
  verified_at?: string;
}

interface VerificationTrailCardProps {
  claimId: number;
  claimStatus?: string;
  payoutAmount?: number;
  isOfficer?: boolean;
  onPayoutProcessed?: () => void;
}

export default function VerificationTrailCard({
  claimId,
  claimStatus,
  payoutAmount,
  isOfficer = false,
  onPayoutProcessed
}: VerificationTrailCardProps) {
  const [records, setRecords] = useState<LedgerRecord[]>([]);
  const [verification, setVerification] = useState<VerificationStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [payoutOption, setPayoutOption] = useState<"mobile_wallet" | "bank_transfer">("mobile_wallet");
  const [provider, setProvider] = useState("Mobile wallet");
  const [mobileNumber, setMobileNumber] = useState("");
  const [processingPayout, setProcessingPayout] = useState(false);
  const [payoutStepStatus, setPayoutStepStatus] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"trail" | "payout">("trail");

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

  useEffect(() => {
    fetchTrail();
  }, [claimId]);

  async function fetchTrail() {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/ledger/claim/${claimId}`);
      if (res.ok) {
        const data = await res.json();
        setRecords(data);
      }
    } catch (err) {
      console.error("Failed to fetch decision ledger trail:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyRecord() {
    setVerifying(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/ledger/verify`);
      if (res.ok) {
        const data = await res.json();
        setVerification(data);
      }
    } catch (err) {
      console.error("Verification endpoint error:", err);
      setVerification({
        valid: false,
        total_records: records.length,
        first_broken_link: null,
        message: "Failed to connect to verification node"
      });
    } finally {
      setVerifying(false);
    }
  }

  async function handleTriggerRedPayout() {
    setProcessingPayout(true);
    setPayoutStepStatus("Executing 4-step payout state machine...");
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_BASE}/api/v1/ledger/process-payout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          claim_id: claimId,
          payout_option: payoutOption,
          wallet_provider: payoutOption === "mobile_wallet" ? provider : "SBI PFMS Bank Transfer",
          mobile_number: mobileNumber,
          amount: payoutAmount
        })
      });

      if (res.ok) {
        const result = await res.json();
        setPayoutStepStatus("Payout Completed & Confirmed across Ledger!");
        await fetchTrail();
        if (onPayoutProcessed) onPayoutProcessed();
      } else {
        const err = await res.json();
        setPayoutStepStatus(`Payout Error: ${err.detail || "Failed to process"}`);
      }
    } catch (err: any) {
      setPayoutStepStatus(`Payout Error: ${err.message}`);
    } finally {
      setProcessingPayout(false);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
      {/* Card Header */}
      <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg border border-emerald-500/30">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-white tracking-wide">
              Tamper-Evident Decision Ledger
            </h3>
            <p className="text-[11px] text-slate-400">
              Append-only SHA-256 hash-chained verification trail
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleVerifyRecord}
            disabled={verifying}
            className="flex items-center gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium px-3 py-1.5 rounded-lg transition shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifying ? "animate-spin" : ""}`} />
            <span>{verifying ? "Verifying..." : "Verify Record"}</span>
          </button>
        </div>
      </div>

      {/* Verification Status Banner */}
      {verification && (
        <div className={`p-3 text-xs flex items-center justify-between border-b ${
          verification.valid
            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
            : "bg-rose-50 border-rose-200 text-rose-900"
        }`}>
          <div className="flex items-center gap-2">
            {verification.valid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            )}
            <div>
              <span className="font-bold">
                {verification.valid ? "Chain Intact" : "Tamper Warning / Broken Link Detected"}
              </span>
              <span className="ml-2 text-slate-600 font-mono">
                ({verification.total_records} Records Verified)
              </span>
            </div>
          </div>
          {verification.first_broken_link !== null && (
            <span className="bg-rose-600 text-white font-mono px-2 py-0.5 rounded text-[10px] font-bold">
              Broken at Record #{verification.first_broken_link}
            </span>
          )}
        </div>
      )}

      {/* Tab Controls */}
      <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
        <button
          onClick={() => setActiveTab("trail")}
          className={`flex-1 py-2.5 text-center border-b-2 transition ${
            activeTab === "trail"
              ? "border-emerald-600 text-emerald-800 font-bold bg-white"
              : "border-transparent hover:text-slate-900"
          }`}
        >
          Verification Trail ({records.length})
        </button>
        <button
          onClick={() => setActiveTab("payout")}
          className={`flex-1 py-2.5 text-center border-b-2 transition ${
            activeTab === "payout"
              ? "border-emerald-600 text-emerald-800 font-bold bg-white"
              : "border-transparent hover:text-slate-900"
          }`}
        >
          Payout Flow & Disbursement (test mode)
        </button>
      </div>

      {/* TAB 1: Verification Trail */}
      {activeTab === "trail" && (
        <div className="p-4">
          {loading ? (
            <div className="text-center py-6 text-xs text-slate-500">Loading ledger records...</div>
          ) : records.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 rounded-lg border border-dashed border-slate-200">
              <Lock className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
              <p className="text-xs font-medium text-slate-700">No ledger entries recorded yet</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Decisions and payout steps will automatically append SHA-256 blocks to this chain.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {records.map((rec, idx) => (
                <div
                  key={rec.id || idx}
                  className="border border-slate-200 rounded-lg p-3 bg-slate-50 hover:bg-white transition space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono bg-slate-800 text-emerald-400 font-bold px-2 py-0.5 rounded text-[10px]">
                        #{rec.id}
                      </span>
                      <span className="font-bold text-slate-900 uppercase tracking-wider">
                        {rec.decision.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {rec.timestamp ? new Date(rec.timestamp).toLocaleString() : "-"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="bg-white p-2 rounded border border-slate-200">
                      <span className="text-slate-400 block text-[9px] uppercase tracking-wider font-sans">Evidence Hash</span>
                      <span className="text-slate-700 truncate block font-bold" title={rec.evidence_hash}>
                        {rec.evidence_hash ? `${rec.evidence_hash.substring(0, 16)}...` : "-"}
                      </span>
                    </div>

                    <div className="bg-white p-2 rounded border border-slate-200">
                      <span className="text-slate-400 block text-[9px] uppercase tracking-wider font-sans">Previous Hash</span>
                      <span className="text-slate-700 truncate block font-bold" title={rec.previous_hash}>
                        {rec.previous_hash ? `${rec.previous_hash.substring(0, 16)}...` : "GENESIS"}
                      </span>
                    </div>
                  </div>

                  <div className="bg-emerald-50/70 border border-emerald-200/80 p-2 rounded flex items-center justify-between text-[11px] font-mono text-emerald-950">
                    <div className="flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                      <span className="font-sans text-[10px] font-medium text-emerald-900">Entry Signature (SHA-256):</span>
                      <span className="font-bold text-emerald-800 truncate max-w-[200px] sm:max-w-xs">{rec.hash}</span>
                    </div>
                    <span className="text-[10px] text-emerald-700 font-sans font-semibold">Verified</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Multi-step RED Claim Payout & Disbursement Options */}
      {activeTab === "payout" && (
        <div className="p-4 space-y-4">
          <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-lg text-xs space-y-3">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
              <span>Multi-Step Automated Payout Pipeline</span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-300">
                Append-Only Ledger Mode
              </span>
            </h4>

            {/* Step Pipeline Visualization */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
              <div className="bg-white border border-emerald-300 p-2 rounded shadow-2xs">
                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Step 1</span>
                <span className="font-semibold text-slate-800">Approved</span>
              </div>
              <div className="bg-white border border-emerald-300 p-2 rounded shadow-2xs">
                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Step 2</span>
                <span className="font-semibold text-slate-800">Disbursement Req</span>
              </div>
              <div className="bg-white border border-emerald-300 p-2 rounded shadow-2xs">
                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Step 3</span>
                <span className="font-semibold text-slate-800">Wallet/Bank Credit</span>
              </div>
              <div className="bg-white border border-emerald-300 p-2 rounded shadow-2xs">
                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Step 4</span>
                <span className="font-semibold text-slate-800">Confirmed</span>
              </div>
            </div>

            {/* Payout Options selection */}
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <label className="block text-xs font-semibold text-slate-800">Select Payout Option</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutOption("mobile_wallet")}
                  className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition ${
                    payoutOption === "mobile_wallet"
                      ? "border-emerald-600 bg-emerald-50/50 text-slate-900"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Smartphone className="w-5 h-5 text-emerald-600 mt-0.5" />
                  <div>
                    <span className="font-bold block text-xs">Mobile Wallet</span>
                    <span className="text-[10px] text-slate-500">Instant credit to Airtel Money / Paytm</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPayoutOption("bank_transfer")}
                  className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition ${
                    payoutOption === "bank_transfer"
                      ? "border-emerald-600 bg-emerald-50/50 text-slate-900"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Building2 className="w-5 h-5 text-blue-600 mt-0.5" />
                  <div>
                    <span className="font-bold block text-xs">Bank Transfer</span>
                    <span className="text-[10px] text-slate-500">PFMS / UPI Direct Bank Credit</span>
                  </div>
                </button>
              </div>

              {payoutOption === "mobile_wallet" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase">Mobile Wallet Provider</label>
                    <select
                      value={provider}
                      onChange={(e) => setProvider(e.target.value)}
                      className="w-full text-xs p-2 rounded border border-slate-300 bg-white font-medium text-slate-800"
                    >
                      <option value="Airtel Money">Airtel Money</option>
                      <option value="Paytm">Paytm</option>
                      <option value="PhonePe Wallet">PhonePe Wallet</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 font-bold uppercase">Mobile Number</label>
                    <input
                      type="text"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      className="w-full text-xs p-2 rounded border border-slate-300 bg-white font-medium text-slate-800"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-2 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-900">
                  <Zap className="w-3.5 h-3.5 inline-block align-text-bottom mr-1" /> <strong>PFMS Bank Transfer Mode:</strong> Credit will be disbursed directly to linked Aadhaar bank account via Direct Benefit Transfer.
                </div>
              )}

              <div className="pt-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase block font-semibold">Disbursement Amount</span>
                  <span className="text-base font-bold text-slate-900">
                    {payoutAmount != null ? `₹${payoutAmount.toLocaleString()}` : "Amount not set"}
                  </span>
                </div>

                <button
                  onClick={handleTriggerRedPayout}
                  disabled={processingPayout || payoutAmount == null}
                  className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-1.5 shadow-sm transition"
                >
                  {processingPayout ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                  <span>Execute Payout Sequence</span>
                </button>
              </div>

              {payoutStepStatus && (
                <p className="text-xs font-mono p-2.5 rounded bg-slate-900 text-emerald-400 border border-slate-800">
                  {payoutStepStatus}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
