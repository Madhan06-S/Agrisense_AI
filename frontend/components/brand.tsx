import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-primary/60",
        className
      )}
      aria-hidden="true"
    >
      <span className="h-2 w-2 rounded-full bg-primary" />
    </span>
  );
}

export function Brand({
  href = "/",
  subtitle,
  className,
}: {
  href?: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)} aria-label="AgriSense AI home">
      <BrandMark />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="serif text-[19px] leading-none text-text">
          AgriSense <span className="italic text-primary">AI</span>
        </span>
        {subtitle ? (
          <span className="mt-1 truncate text-[11px] font-medium text-muted">{subtitle}</span>
        ) : null}
      </span>
    </Link>
  );
}
