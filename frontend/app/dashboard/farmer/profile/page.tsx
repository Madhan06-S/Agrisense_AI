"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { User, Phone, Tractor, FileText, LogOut, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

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
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col font-sans text-cream">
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
              Account
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[860px] flex-1 px-4 pb-16 sm:px-6">
        <section className="border-b border-line py-10 sm:py-14">
          <p className="ds-label">Farmer account</p>
          <h1 className="mt-4 max-w-[18ch] font-serif text-[clamp(2.2rem,4vw,3.25rem)] leading-[1.06] tracking-[-0.015em] text-balance">
            Your details, <em className="text-gold">on file</em>.
          </h1>
          <p className="mt-4 max-w-[54ch] text-[17px] leading-relaxed text-muted">
            This is the number and identity your claims and payouts are linked to.
          </p>
        </section>

        <div className="mt-8 space-y-6">
          <div className="farmer-surface p-6">
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-full border border-gold/40 bg-goldsoft text-gold">
                <User className="h-5 w-5" />
              </div>
              <div>
                <p className="font-serif text-2xl text-cream">{name}</p>
                <p className="mt-0.5 text-sm text-muted">Farmer account</p>
              </div>
            </div>

            <dl className="mt-6 space-y-4 border-t border-line pt-5">
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-sm text-muted">
                  <Phone className="h-4 w-4 text-gold" /> Mobile
                </dt>
                <dd className="font-mono text-sm text-cream">
                  {phone ? `+91 ${phone}` : "No phone on record"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-sm text-muted">
                  <Tractor className="h-4 w-4 text-gold" /> Registered farms
                </dt>
                <dd className="font-mono text-sm text-cream">{farmCount}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-sm text-muted">
                  <FileText className="h-4 w-4 text-gold" /> Claims filed
                </dt>
                <dd className="font-mono text-sm text-cream">{claimCount}</dd>
              </div>
            </dl>
          </div>

          <Link
            href="/dashboard/farmer/credit-score"
            className="farmer-surface-soft farmer-lift flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-text hover:text-primary"
          >
            My credit score
          </Link>

          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-problem/30 bg-problem/10 py-3 text-sm text-problem transition-colors hover:border-problem/60"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </main>
    </div>
  );
}
