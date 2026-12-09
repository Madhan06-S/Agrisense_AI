"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Gauge,
  HelpCircle,
  Radar,
  Sprout,
  Thermometer,
  CloudRain,
  MinusCircle,
} from "lucide-react";

interface SignalDetail {
  name: string;
  signal_key?: string;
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

/** Plain-language names for each signal, so no jargon is needed. */
const SIGNAL_PLAIN: Record<string, { label: string; meaning: string; icon: React.ReactNode }> = {
  optical: {
    label: "Crop greenness",
    meaning: "How green and healthy the crop looks in the satellite photo.",
    icon: <Sprout className="w-4 h-4" />,
  },
  flood_sar: {
    label: "Flood radar",
    meaning: "Radar scan that can see standing water even under clouds.",
    icon: <Radar className="w-4 h-4" />,
  },
  thermal_lst: {
    label: "Ground heat",
    meaning: "How hot the land is. Very hot land can mean the crop is drying out.",
    icon: <Thermometer className="w-4 h-4" />,
  },
  soil_moisture: {
    label: "Water in the soil",
    meaning: "Moisture in the top layer of soil. Low moisture means the crop is short of water.",
    icon: <Droplets className="w-4 h-4" />,
  },
  weather: {
    label: "Rain and weather",
    meaning: "Rain and temperature recorded at the farm in the last 2 days.",
    icon: <CloudRain className="w-4 h-4" />,
  },
  ground_sensor: {
    label: "Field sensor",
    meaning: "A soil sensor installed in the field, when one is present.",
    icon: <Gauge className="w-4 h-4" />,
  },
};

function signalKey(key: string, sig: SignalDetail) {
  return sig.signal_key || key;
}

/** Short display unit per signal; the raw unit field is descriptive, not a symbol. */
const SIGNAL_UNIT: Record<string, string> = {
  optical: "",
  flood_sar: "",
  thermal_lst: " °C",
  soil_moisture: "%",
  weather: " mm",
  ground_sensor: "%",
};

function readingText(key: string, sig: SignalDetail) {
  if (sig.value === null || sig.value === undefined) return "—";
  return `${sig.value}${SIGNAL_UNIT[key] ?? ""}`;
}

function findingText(key: string, sig: SignalDetail) {
  if (sig.value === null || sig.value === undefined || sig.provenance === "unavailable") {
    return "No reading was available for this farm.";
  }
  switch (key) {
    case "optical":
      return sig.indicates_damage
        ? "The crop is much less green than normal."
        : "The crop greenness is in the normal range.";
    case "thermal_lst":
      return sig.indicates_damage
        ? "The land is much hotter than normal, so the crop may be drying."
        : "The land temperature is in the normal range.";
    case "soil_moisture":
      if (!sig.indicates_damage) return "Soil water is in the normal range.";
      return sig.value !== null && sig.value < 20 ? "The soil is very dry." : "The soil is waterlogged.";
    case "weather":
      return sig.indicates_damage
        ? "Rain or heat at the farm could have damaged the crop."
        : "Rain and temperature are in the normal range.";
    case "flood_sar":
      return sig.indicates_damage
        ? "Radar shows possible standing water on the field."
        : "Radar does not show standing water.";
    case "ground_sensor":
      return sig.indicates_damage ? "The field sensor shows a problem." : "The field sensor is within the normal range.";
    default:
      return sig.indicates_damage ? "This reading suggests damage." : "This reading looks normal.";
  }
}

function provenanceChip(sig: SignalDetail) {
  if (sig.provenance === "live") {
    return { text: "LIVE", cls: "bg-ok-soft text-ok border-ok/30" };
  }
  if (sig.provenance === "archive") {
    return { text: "OLD", cls: "bg-surface-2 text-muted border-line" };
  }
  return { text: "NO DATA", cls: "bg-surface-2 text-muted border-line" };
}

export default function EvidencePanel({ evidence }: Props) {
  if (!evidence || !evidence.signals || Object.keys(evidence.signals).length === 0) {
    return (
      <div className="premium-card p-5">
        <h3 className="text-sm font-bold text-cream">What the satellites measured</h3>
        <p className="text-xs text-muted mt-1">
          No satellite or weather readings have been saved for this claim yet.
        </p>
      </div>
    );
  }

  const signalEntries = Object.entries(evidence.signals).filter(([key, sig]) => {
    const k = signalKey(key, sig);
    const unavailable = sig.value === null || sig.value === undefined || sig.provenance === "unavailable";
    return !(k === "ground_sensor" && unavailable);
  });
  const liveCount = signalEntries.filter(([, s]) => s.provenance === "live").length;
  const hasMissingData = signalEntries.some(
    ([, s]) => s.provenance === "unavailable" || s.value === null || s.value === undefined
  );

  const allLive = evidence.provenance_overall === "live" && !hasMissingData;

  return (
    <div className="premium-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted">
          <span className="flex gap-1">
            <span className="w-2 h-2 rounded-full bg-ok" />
            <span className="w-2 h-2 rounded-full bg-ok" />
            <span className="w-2 h-2 rounded-full bg-surface-2" />
          </span>
          {liveCount} of {signalEntries.length} readings are live today
        </div>
        <span
          className={`px-2.5 py-1 text-[11px] font-bold rounded-full border ${
            allLive
              ? "bg-ok-soft text-ok border-ok/30"
              : "bg-warning-soft text-warning border-warning/30"
          }`}
        >
          {allLive ? "All data available" : "Some data missing"}
        </span>
      </div>

      {evidence.fraud_checks?.has_fraud_flag && (
        <div className="bg-warning-soft border border-warning/30 text-cream p-3 rounded-xl text-xs space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-warning">
            <AlertTriangle className="w-4 h-4 text-warning" />
            <span>Something needs a manual check</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-cream/90">
            {evidence.fraud_checks.flags.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {signalEntries.map(([key, sig]) => {
          const k = signalKey(key, sig);
          const info = SIGNAL_PLAIN[k];
          const label = info?.label || sig.name;
          const chip = provenanceChip(sig);
          const noReading = sig.value === null || sig.value === undefined || sig.provenance === "unavailable";

          return (
            <div
              key={key}
              className={`rounded-xl border p-4 space-y-2.5 ${
                noReading
                  ? "bg-surface border-line"
                  : sig.indicates_damage
                  ? "bg-warning-soft/50 border-warning/30"
                  : "bg-ok-soft/40 border-ok/30"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-cream">
                  <span className="w-7 h-7 rounded-lg bg-surface border border-line grid place-items-center text-muted">
                    {info?.icon || <Gauge className="w-4 h-4" />}
                  </span>
                  {label}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${chip.cls}`}>{chip.text}</span>
              </div>

              <p className="text-2xl font-extrabold text-cream tabular-nums leading-none">
                {readingText(k, sig)}
              </p>

              <div
                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold ${
                  noReading
                    ? "bg-surface-2 text-muted"
                    : sig.indicates_damage
                    ? "bg-warning-soft text-warning"
                    : "bg-ok-soft text-ok"
                }`}
              >
                {noReading ? (
                  <MinusCircle className="w-3.5 h-3.5" />
                ) : sig.indicates_damage ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {noReading ? "No reading" : sig.indicates_damage ? "Suggests damage" : "Looks normal"}
              </div>

              <p className="text-xs text-muted leading-snug">{findingText(k, sig)}</p>

              <p className="text-[10px] text-muted leading-snug border-t border-line/70 pt-2">
                {info?.meaning || sig.name}
                {!noReading && sig.confidence != null ? ` · ${Math.round(sig.confidence * 100)}% sure` : ""}
              </p>
            </div>
          );
        })}
      </div>

      <div className="flex items-start gap-2 text-[11px] text-muted bg-surface border border-line rounded-xl p-3">
        <HelpCircle className="w-3.5 h-3.5 text-muted shrink-0 mt-0.5" />
        <span>
          One reading is never enough. The final decision also uses the farmer&apos;s photos and the officer&apos;s
          field check.
        </span>
      </div>
    </div>
  );
}
