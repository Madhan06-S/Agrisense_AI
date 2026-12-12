import Link from "next/link";

export default function GovFooter({ label }: { label?: string }) {
  const year = new Date().getFullYear();
  const links = [
    { href: "/privacy", text: "Privacy Policy" },
    { href: "/terms", text: "Terms & Conditions" },
    { href: "/grievance", text: "Grievance Redressal" },
    { href: "/rti", text: "RTI" },
    { href: "/accessibility", text: "Accessibility" },
    { href: "/contact", text: "Contact" },
  ];

  return (
    <footer className="officer-theme border-t border-line bg-surface px-4 py-6 text-xs text-muted sm:px-6">
      <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <p className="font-semibold text-text">AgriSense AI</p>
          <p className="text-muted">
            {label || "Parametric crop insurance for PMFBY-aligned schemes."} © {year}
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Footer">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="underline decoration-line-strong underline-offset-4 transition-colors hover:text-primary"
            >
              {l.text}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
