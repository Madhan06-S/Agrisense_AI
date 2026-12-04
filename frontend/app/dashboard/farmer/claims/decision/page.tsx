"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, AlertOctagon, Volume2, Layers, ChevronRight, Tractor, ArrowLeft, Loader2, AlertCircle } from "lucide-react";
import TrafficLight3D from "@/components/decision/TrafficLight3D";
import Explainability3D from "@/components/ml/Explainability3D";
import FarmTerrain3D from "@/components/maps/FarmTerrain3D";
import EvidencePanel from "@/components/EvidencePanel";
import VerificationTrailCard from "@/components/VerificationTrailCard";
import { apiFetch, ApiError } from "@/lib/api";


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

interface DecisionData {
  claim_id: number;
  farm_name?: string;
  crop_type?: string;
  status?: string;
  payout_amount?: number;
  recommended_payout_amount?: number;
  analysis_status?: string;
  analysis_error_reason?: string;
  ai_decision?: string | null;
  ai_evidence?: Record<string, unknown> | null;
  payout_record?: PayoutRecord | null;
  field_agent_dispatch?: FieldAgentDispatch | null;
  routing?: {
    color: string;
    status: string;
    message: string;
    payout_amount: number;
  };
  payout?: {
    payout_amount: number;
    trigger_rules?: string[];
  };
  prediction?: {
    damage_probability: number;
    confidence: number;
    damage_class: string;
  };
}

function DecisionDashboardContent() {
  const searchParams = useSearchParams();
  const claimIdParam = searchParams.get("claim_id") || "1";
  
  const [decisionData, setDecisionData] = useState<DecisionData | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasWebGL, setHasWebGL] = useState(true);
  const [speechLanguage, setSpeechLanguage] = useState<"en" | "hi">("en");
  const [isSpeaking, setIsSpeaking] = useState(false);

  // WebGL compatibility check
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      setHasWebGL(
        !!(window.WebGLRenderingContext && 
          (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")))
      );
    } catch {
      setHasWebGL(false);
    }
  }, []);

  // Fetch the stored claim decision. Analysis runs after submission, so the page
  // polls until the backend has finished measuring the claim.
  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    async function loadDecision() {
      try {
        const res = await apiFetch(`/decision/claim/${claimIdParam}`);
        const data = await res.json();
        if (cancelled) return;
        setDecisionData(data);
        setErrorMsg(null);

        const status = data.analysis_status;
        if (status === "pending" || status === "running") {
          pollTimer = setTimeout(loadDecision, 3000);
          return;
        }

        if (status === "completed") {
          try {
            const payRes = await apiFetch(`/payments/${claimIdParam}/status`);
            if (payRes.ok && !cancelled) {
              const payData = await payRes.json();
              setPaymentStatus(payData.status || null);
            }
          } catch {
            if (!cancelled) setPaymentStatus(data.status || null);
          }
        }
      } catch (err: any) {
        console.error("Error loading decision:", err);
        if (!cancelled) setErrorMsg(err instanceof ApiError ? err.message : "data unavailable");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDecision();
    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [claimIdParam]);

  const decisionColor = (decisionData?.ai_decision || "").toUpperCase();
  const hasDecision =
    decisionColor === "GREEN" || decisionColor === "YELLOW" || decisionColor === "RED";
  const payoutAmount = decisionData?.recommended_payout_amount ?? decisionData?.payout_amount ?? null;

  // Natural Language Explanations
  const explanationTexts = useMemo(() => {
    const payoutAmt = decisionData?.recommended_payout_amount ?? decisionData?.payout_amount ?? decisionData?.payout?.payout_amount;
    const payoutStr = payoutAmt ? payoutAmt.toLocaleString("en-IN") : null;
    if (!hasDecision) {
      return {
        eng: `We are still checking claim #${claimIdParam}. Current status: ${decisionData?.status ?? "not known yet"}. This page will update on its own.`,
        hin: `हम अभी दावा #${claimIdParam} की जाँच कर रहे हैं। वर्तमान स्थिति: ${decisionData?.status ?? "अभी पता नहीं"}। यह पृष्ठ अपने आप अपडेट होगा।`
      };
    }
    if (decisionColor === "GREEN") {
      return {
        eng: `Your crop looks healthy. The satellite found normal green crop, so no damage payment is needed. This claim will be closed.`,
        hin: `आपकी फसल स्वस्थ दिख रही है। उपग्रह ने सामान्य हरियाली दिखाई है, इसलिए नुकसान का भुगतान आवश्यक नहीं है। यह दावा बंद कर दिया जाएगा।`
      };
    }
    return {
      eng: `The satellite found damage to your crop. A payment of ₹${payoutStr ?? "the approved amount"} has been approved and will be sent to your bank account. If you have questions, contact your agriculture officer.`,
      hin: `उपग्रह ने आपकी फसल में नुकसान पाया है। ₹${payoutStr ?? "स्वीकृत राशि"} का भुगतान स्वीकृत हुआ है और आपके बैंक खाते में भेजा जाएगा। किसी सवाल के लिए अपने कृषि अधिकारी से मिलें।`
    };
  }, [claimIdParam, decisionColor, decisionData, hasDecision]);

  const handleVoicePlay = () => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    setIsSpeaking(true);
    const text = speechLanguage === "en" ? explanationTexts.eng : explanationTexts.hin;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLanguage === "en" ? "en-US" : "hi-IN";
    utterance.rate = 0.95;
    
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    
    window.speechSynthesis.speak(utterance);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#166534]" />
        <span className="text-xs font-semibold text-slate-600">Loading backend claim decision...</span>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-8 flex flex-col items-center justify-center">
        <div className="bg-white border border-red-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">Decision Assessment Error</h2>
          <p className="text-xs text-slate-600">{errorMsg}</p>
          <Link
            href="/dashboard/farmer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#166534] text-white text-xs font-bold rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (decisionData && (decisionData.analysis_status === "pending" || decisionData.analysis_status === "running")) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center gap-3 p-8 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#166534]" />
        <span className="text-sm font-bold text-slate-800">Measuring claim #{claimIdParam}</span>
        <span className="text-xs text-slate-600 max-w-sm">
          Sentinel-2 NDVI and live weather signals are being read for this claim. This page updates automatically.
        </span>
      </div>
    );
  }

  if (decisionData && decisionData.analysis_status === "failed") {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-8 flex flex-col items-center justify-center">
        <div className="bg-white border border-red-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">Assessment Failed</h2>
          <p className="text-xs text-slate-600">
            {decisionData.analysis_error_reason || "The backend did not record a reason for this failure."}
          </p>
          <Link
            href="/dashboard/farmer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#166534] text-white text-xs font-bold rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 p-8 font-sans">
      {/* Selector Header */}
      <header className="mb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/farmer" className="p-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-slate-600">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-slate-800">Claim #{claimIdParam} · What we found</h1>
            <p className="text-xs text-slate-500 mt-0.5">A simple explanation of your claim and what happens next.</p>
          </div>
        </div>
      </header>

      {/* Plain-language result summary */}
      <div
        className={`mb-6 rounded-xl border p-4 flex items-start gap-3 ${
          decisionColor === "GREEN"
            ? "bg-emerald-50 border-emerald-200"
            : decisionColor === "YELLOW"
            ? "bg-amber-50 border-amber-200"
            : decisionColor === "RED"
            ? "bg-red-50 border-red-200"
            : "bg-slate-50 border-slate-200"
        }`}
      >
        <span
          className={`mt-1 w-3.5 h-3.5 rounded-full shrink-0 ${
            decisionColor === "GREEN"
              ? "bg-emerald-600"
              : decisionColor === "YELLOW"
              ? "bg-amber-500"
              : decisionColor === "RED"
              ? "bg-red-600"
              : "bg-slate-400"
          }`}
        />
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {decisionColor === "GREEN"
              ? "Good news — your crop looks healthy"
              : decisionColor === "YELLOW"
              ? "An officer will visit your field"
              : decisionColor === "RED"
              ? "Damage found — payment approved"
              : "Your claim is being checked"}
          </h2>
          <p className="text-sm text-slate-700 mt-1 leading-relaxed">
            {decisionColor === "GREEN"
              ? "No payment is needed for this claim. Your claim will be closed."
              : decisionColor === "YELLOW"
              ? "The readings are not clear enough, so an officer will check the crop in person before deciding."
              : decisionColor === "RED"
              ? "Payment will be sent to the bank account linked to your policy. If nothing arrives, contact your agriculture officer."
              : "We are reading the satellite and weather data now. This page updates automatically."}
          </p>
        </div>
      </div>

      {/* Main Content Layout */}
      {decisionData ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Visualizers (Left column, 8 spans) */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {hasWebGL && hasDecision && decisionColor === "YELLOW" ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
                <h3 className="text-sm font-bold text-amber-900">Field visit requested</h3>
                <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                  The satellite readings are not clear enough to decide. An officer will visit your field and check the crop. Keep your phone reachable so the officer can contact you.
                </p>
              </div>
            ) : hasWebGL && hasDecision ? (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#166534]" />
                    <span className="text-xs font-bold text-slate-700 uppercase">Your claim status at a glance</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-bold">
                    {decisionData.analysis_status === "completed" ? "Checked" : "Checking"}
                  </span>
                </div>
                <div className="h-[250px] relative bg-slate-50">
                  <TrafficLight3D
                    decisionColor={decisionColor === "GREEN" ? "GREEN" : "RED"}
                    payoutAmount={payoutAmount ?? undefined}
                    timelineStep={decisionColor === "GREEN" ? 3 : 2}
                  />
                </div>
              </div>
            ) : (
              <div className="p-12 border border-slate-200 rounded-xl bg-white text-center text-xs text-slate-400">
                {hasDecision
                  ? `WebGL not supported. Recorded decision: ${decisionColor}`
                  : "No automated decision recorded for this claim."}
              </div>
            )}

            {/* Model explainer, folded away so the simple summary stays on top */}
            {hasWebGL && (
              <details className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <summary className="cursor-pointer list-none p-4 flex items-center gap-2">
                  <Tractor className="w-4 h-4 text-[#166534]" />
                  <span className="text-xs font-bold text-slate-700 uppercase">For staff: how the model decided</span>
                </summary>
                <div className="h-[300px] relative bg-slate-50">
                  <Explainability3D
                    farmName={decisionData.farm_name || "Farm Parcel"}
                    shapData={{
                      base_value: 0.15,
                      prediction_value: decisionData?.prediction?.damage_probability ?? 0.42,
                      shap_values: {
                        ndvi: -0.28,
                        precip: 0.15,
                        soil_moisture: 0.12
                      }
                    }}
                  />
                </div>
              </details>
            )}

            {/* Multi-Signal Evidence Panel */}
            <EvidencePanel evidence={(decisionData as any)?.ai_evidence} />

            {/* Tamper-Evident Decision Ledger Verification Trail */}
            <VerificationTrailCard
              claimId={Number(claimIdParam)}
              claimStatus={decisionData?.status}
                                  payoutAmount={payoutAmount ?? undefined}
            />
          </div>


          {/* Details Pane (Right column, 4 spans) */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Payment State Display */}
            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-sm space-y-3">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block border-b border-slate-100 pb-2">
                Payment
              </span>
              {decisionData?.payout_record ? (
                <>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-semibold">Rail:</span>
                    <span className="font-mono font-bold uppercase text-[#1B5E20] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                      Instant Micro-Payout
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-semibold">Transaction:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {decisionData.payout_record.transaction_id}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-semibold">Amount:</span>
                    <span className="font-mono font-bold text-[#1B5E20]">
                      ₹{decisionData.payout_record.amount_inr.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2 text-xs">
                    <span className="text-slate-500 font-semibold">Status:</span>
                    <span className={`font-mono font-bold uppercase px-2.5 py-1 rounded-md border ${
                      decisionData.payout_record.status === "credited"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : decisionData.payout_record.status === "failed"
                        ? "bg-red-50 text-red-800 border-red-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}>
                      {decisionData.payout_record.status}
                    </span>
                    {decisionData.payout_record.dispatched_at && (
                      <span className="text-slate-400">
                        {new Date(decisionData.payout_record.dispatched_at).toLocaleString()}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-semibold">Status:</span>
                    <span className="font-mono font-bold uppercase text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                      {paymentStatus || decisionData.status || "not recorded"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-semibold">Amount:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {payoutAmount === null ? "Not set" : `₹${payoutAmount.toLocaleString("en-IN")}`}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Written Assessment Card */}
            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-sm flex flex-col gap-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">In simple words</h3>
                <div className="flex gap-2 items-center">
                  <button
                    onClick={() => setSpeechLanguage(speechLanguage === "en" ? "hi" : "en")}
                    className="py-0.5 px-2 rounded bg-slate-100 border border-slate-200 text-[9px] font-bold text-slate-600 hover:bg-slate-200 uppercase"
                  >
                    {speechLanguage === "en" ? "हिंदी" : "English"}
                  </button>
                  <button
                    onClick={handleVoicePlay}
                    className={`p-1.5 rounded-full transition-colors ${
                      isSpeaking ? "bg-[#166534] text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200 border border-slate-200"
                    }`}
                    title="Read explanation out loud"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Assessment Text */}
              <div className="text-xs leading-relaxed text-slate-600">
                <p className="whitespace-pre-line font-medium bg-slate-50 p-3 rounded-lg border border-slate-100">
                  {speechLanguage === "en" ? explanationTexts.eng : explanationTexts.hin}
                </p>
              </div>

              {/* Resolution Action */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                {decisionColor === "GREEN" ? (
                  <button className="w-full flex items-center justify-center gap-2 bg-[#166534] hover:bg-emerald-800 text-white font-bold py-2 px-4 rounded-lg text-xs transition-all shadow-sm">
                    <ShieldCheck className="w-4 h-4" /> Track Claim File Status
                  </button>
                ) : (
                  <button className="w-full flex items-center justify-center gap-2 bg-[#DC2626] hover:bg-red-800 text-white font-bold py-2 px-4 rounded-lg text-xs transition-all shadow-sm">
                    <AlertOctagon className="w-4 h-4" /> File Grievance / Appeal
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-12 text-center text-xs text-slate-400 border border-dashed border-slate-300 rounded-xl bg-white">
          data unavailable
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading decision dashboard...</div>}>
      <DecisionDashboardContent />
    </Suspense>
  );
}
