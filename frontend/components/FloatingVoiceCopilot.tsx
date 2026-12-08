"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Mic, X } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "agrisense-copilot-fab-seen";

export default function FloatingVoiceCopilot() {
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "1") setExpanded(false);
    } catch {
      /* ignore */
    }
  }, []);

  function remember() {
    setExpanded(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="fixed bottom-[84px] right-4 z-40 flex items-center gap-1.5 md:bottom-6 md:right-6">
      <Link
        href="/dashboard/farmer/copilot"
        onClick={remember}
        aria-label="Ask the copilot about your crop"
        className={cn(
          "group flex h-12 items-center justify-center gap-2 rounded-full border border-white/20 bg-primary text-on-gold shadow-lg shadow-black/40 transition-all duration-200 hover:-translate-y-0.5 hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
          expanded ? "px-4" : "w-12"
        )}
      >
        <Mic className="h-5 w-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        {expanded ? (
          <span className="whitespace-nowrap text-[14px] font-semibold">Ask about your crop</span>
        ) : (
          <span className="sr-only">Ask about your crop</span>
        )}
      </Link>
      {expanded ? (
        <button
          type="button"
          onClick={remember}
          aria-label="Hide copilot prompt"
          className="grid h-7 w-7 place-items-center rounded-full border border-white/15 bg-black/40 text-muted shadow-sm backdrop-blur transition-colors hover:text-cream"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
