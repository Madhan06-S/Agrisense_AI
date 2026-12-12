import Link from "next/link";
import React from "react";
import { ArrowLeft } from "lucide-react";
import { Brand } from "@/components/brand";
import GovFooter from "@/components/GovFooter";

type LegalLayoutProps = {
  title: string;
  updated?: string;
  summary: string;
  category?: string;
  children: React.ReactNode;
};

export function LegalLayout({
  title,
  updated,
  summary,
  category = "Public notice",
  children,
}: LegalLayoutProps) {
  return (
    <div className="officer-theme flex min-h-screen flex-col bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between px-4 sm:px-6">
          <Brand href="/" tone="light" subtitle="Parametric Crop Insurance" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-text transition-colors hover:bg-surface-2"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </header>

      <main className="flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <article className="mx-auto max-w-4xl">
          <p className="text-[12.5px] font-medium text-primary">{category}</p>
          <h1 className="serif mt-2 text-3xl font-medium tracking-[-0.02em] text-text sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">{summary}</p>
          {updated ? (
            <p className="mt-2 font-mono text-xs text-muted">Last updated: {updated}</p>
          ) : null}

          <div className="mt-8 space-y-7 rounded-2xl border border-line bg-surface p-6 text-[14.5px] leading-relaxed text-text/90 shadow-xs sm:p-9">
            {children}
          </div>
        </article>
      </main>

      <GovFooter />
    </div>
  );
}
