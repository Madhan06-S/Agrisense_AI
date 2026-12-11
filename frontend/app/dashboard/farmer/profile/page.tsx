"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { User, Phone, Tractor, FileText, LogOut, ChevronRight } from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { FarmerShell } from "@/components/farmer/FarmerShell";

export default function FarmerProfilePage() {
  const router = useRouter();
  const [name, setName] = useState("Farmer");
  const [phone, setPhone] = useState("");
  const [farmCount, setFarmCount] = useState(0);
  const [claimCount, setClaimCount] = useState(0);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setName(localStorage.getItem("user_name") || "Farmer");
      setPhone(localStorage.getItem("user_phone") || "");
    }
    (async () => {
      try {
        const f = await apiFetch("/farms");
        const farms = await f.json();
        setFarmCount(Array.isArray(farms) ? farms.length : 0);
      } catch {}
      try {
        const c = await apiFetch("/claims");
        const claims = await c.json();
        setClaimCount(Array.isArray(claims) ? claims.length : 0);
      } catch {}
    })();
  }, []);

  function handleLogout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    localStorage.removeItem("user_phone");
    localStorage.removeItem("farmer_id");
    localStorage.removeItem("agrisense_cached_farms");
    localStorage.removeItem("agrisense_cached_claims");
    router.push("/");
  }

  return (
    <FarmerShell>
      <div className="mx-auto max-w-[780px] space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="border-b border-line pb-5"
        >
          <p className="text-[12px] font-medium text-muted">Farmer account</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] text-text sm:text-[32px]">
            Account &amp; records
          </h1>
          <p className="mt-1 text-[13.5px] text-muted">
            Your verified mobile number, registered fields, and claim count.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-2xl border border-line/80 bg-[#E7EAE4]/75 p-1.5"
        >
          <div className="rounded-[13px] border border-line bg-surface p-6">
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-xl border border-primary/25 bg-primary-soft text-primary">
                <User className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[20px] font-semibold tracking-tight text-text">{name}</p>
                <p className="mt-0.5 text-[12.5px] text-muted">Registered farmer</p>
              </div>
            </div>

            <dl className="mt-6 divide-y divide-line border-t border-line">
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[13.5px] text-muted">
                  <Phone className="h-4 w-4 text-primary" /> Mobile
                </dt>
                <dd className="text-[13.5px] font-medium tabular-nums text-text">
                  {phone ? `+91 ${phone}` : "No phone on record"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[13.5px] text-muted">
                  <Tractor className="h-4 w-4 text-primary" /> Registered farms
                </dt>
                <dd className="text-[14px] font-semibold tabular-nums text-text">{farmCount}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[13.5px] text-muted">
                  <FileText className="h-4 w-4 text-primary" /> Claims filed
                </dt>
                <dd className="text-[14px] font-semibold tabular-nums text-text">{claimCount}</dd>
              </div>
            </dl>
          </div>
        </motion.div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/dashboard/farmer/credit-score"
            className="group flex flex-1 items-center justify-between rounded-xl border border-line bg-surface px-5 py-3.5 text-[13.5px] font-semibold text-text transition-colors hover:bg-surface-2 active:scale-[0.99]"
          >
            <span>My credit score</span>
            <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>

          <button
            onClick={handleLogout}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-problem/30 bg-problem-soft px-6 py-3.5 text-[13.5px] font-medium text-problem transition-colors hover:border-problem/60 active:scale-[0.99]"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </div>
    </FarmerShell>
  );
}
