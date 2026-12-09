import Link from "next/link";
import { cn } from "@/lib/utils";

/** Farmer-with-crops emblem in deep forest green, ivory, crop green, and harvest gold */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#c9a961]/55 bg-[#132018] shadow-sm",
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="h-8 w-8" fill="none">
        {/* Soft rising sun glow behind farmer */}
        <circle cx="20" cy="14" r="7.5" fill="#c9a961" fillOpacity="0.14" />

        {/* Wide-brimmed farmer hat */}
        <path d="M15.2 13.6C15.6 10.6 24.4 10.6 24.8 13.6H15.2Z" fill="#c9a961" />
        <path
          d="M11.6 14.2Q20 12.1 28.4 14.2"
          stroke="#c9a961"
          strokeWidth="2.1"
          strokeLinecap="round"
        />

        {/* Farmer silhouette (head & shoulders) */}
        <circle cx="20" cy="16.8" r="2.25" fill="#f7f5ef" />
        <path d="M14.8 25.8C15.2 21.6 24.8 21.6 25.2 25.8Z" fill="#f7f5ef" />

        {/* Left & right tall crop stalks flanking the farmer */}
        <path
          d="M12.2 28C10.9 23.2 11.7 19.6 13.4 16.8"
          stroke="#86c79a"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M11.8 23.2L9.4 21M12.4 20L10.3 17.8"
          stroke="#c9a961"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M27.8 28C29.1 23.2 28.3 19.6 26.6 16.8"
          stroke="#86c79a"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M28.2 23.2L30.6 21M27.6 20L29.7 17.8"
          stroke="#c9a961"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Curved green crop field horizon */}
        <path
          d="M9 29.2Q20 25.4 31 29.2"
          stroke="#86c79a"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M12.5 31.8Q20 29 27.5 31.8"
          stroke="#c9a961"
          strokeOpacity="0.65"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function Brand({
  href = "/",
  subtitle,
  tone = "dark",
  className,
}: {
  href?: string;
  subtitle?: string;
  tone?: "dark" | "light";
  className?: string;
}) {
  const isLight = tone === "light";
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-3", className)}
      aria-label="AgriSense AI home"
    >
      <BrandMark />
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={cn(
            "flex items-center gap-1.5 font-serif text-[21px] font-semibold tracking-[-0.02em]",
            isLight ? "text-[#111814]" : "text-[#ffffff]"
          )}
        >
          <span>AgriSense</span>
          <span
            className={cn(
              "rounded-md border px-1.5 py-0.5 font-sans text-[10.5px] font-semibold tracking-[0.08em]",
              isLight
                ? "border-[#14532d]/25 bg-[#14532d]/10 text-[#14532d]"
                : "border-[#c9a961]/45 bg-[#c9a961]/15 text-[#c9a961]"
            )}
          >
            AI
          </span>
        </span>
        {subtitle ? (
          <span
            className={cn(
              "mt-1 truncate text-[11px] font-normal tracking-wide",
              isLight ? "text-[#526058]" : "text-[#f7f5ef]/70"
            )}
          >
            {subtitle}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
