import Link from "next/link";

export default function GovFooter({ label }: { label?: string }) {
  const year = new Date().getFullYear();
  const links = [
    { href: "/privacy", text: "Privacy Policy" },
    { href: "/terms", text: "Terms and Conditions" },
    { href: "/grievance", text: "Grievance Redressal" },
    { href: "/rti", text: "RTI" },
    { href: "/accessibility", text: "Accessibility" },
    { href: "/contact", text: "Contact" },
  ];

  return (
    <footer className="py-6 px-4 sm:px-6 md:px-14 bg-white text-xs text-slate-500 font-mono border-t border-slate-200/80">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-1">
          <p className="text-slate-700 font-bold">AgriSense AI</p>
          <p className="text-slate-500">
            {label || "Parametric crop insurance for PMFBY-aligned schemes."} © {year}
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Footer">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="hover:text-emerald-700 underline underline-offset-4 decoration-slate-300"
            >
              {l.text}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}