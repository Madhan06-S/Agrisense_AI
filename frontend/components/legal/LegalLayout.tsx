import Link from "next/link";
import React from "react";
import { Shield } from "lucide-react";

type LegalLayoutProps = {
  title: string;
  updated: string;
  summary: string;
  children: React.ReactNode;
};

export function LegalLayout({ title, updated, summary, children }: LegalLayoutProps) {
  return (
    <div className="min-h-screen bg-[#F7F9F5] text-slate-900 font-sans flex flex-col">
      <header className="bg-white border-b border-slate-200/80 py-3.5 px-4 sm:px-6 md:px-14">
        <div className="max-w-3xl mx-auto flex justify-between items-center">
          <Link href="/" className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[#15803d]">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900 tracking-tight leading-none">
                AgriSense <span className="text-emerald-700">AI</span>
              </p>
              <p className="text-[10px] font-mono text-slate-500 uppercase tracking-widest mt-1">
                Parametric Crop Insurance
              </p>
            </div>
          </Link>
          <Link href="/" className="text-xs font-mono font-bold text-slate-600 hover:text-emerald-700">
            Back to site
          </Link>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 md:px-14 py-12 sm:py-16">
        <article className="max-w-3xl mx-auto">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-emerald-800">
            Legal
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed max-w-2xl">{summary}</p>
          <p className="mt-2 text-xs font-mono text-slate-500">Last updated: {updated}</p>

          <div className="mt-8 bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-9 space-y-7 text-sm text-slate-700 leading-relaxed">
            {children}
          </div>

          <p className="mt-8 text-xs font-mono text-slate-500">
            <Link href="/privacy" className="hover:text-emerald-700 underline underline-offset-4">
              Privacy Policy
            </Link>
            <span className="mx-3 text-slate-300">|</span>
            <Link href="/terms" className="hover:text-emerald-700 underline underline-offset-4">
              Terms &amp; Conditions
            </Link>
          </p>
        </article>
      </main>
    </div>
  );
}
