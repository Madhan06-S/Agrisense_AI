"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FarmerShell } from "@/components/farmer/FarmerShell";
import ExplainableCreditScoreSection from "@/components/ExplainableCreditScoreSection";
import { useLanguage } from "@/components/i18n-provider";

export default function FarmerCreditScorePage() {
  const { lang } = useLanguage();
  const [farmerId] = useState<number>(() => {
    if (typeof window === "undefined") return 1;
    const v = localStorage.getItem("farmer_id");
    return v ? Number(v) || 1 : 1;
  });

  return (
    <FarmerShell>
      <div className="space-y-4">
        <Link
          href="/dashboard/farmer/profile"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Link>
        <ExplainableCreditScoreSection lang={lang} farmerId={farmerId} />
      </div>
    </FarmerShell>
  );
}
