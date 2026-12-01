import Link from "next/link";

export default function RtiPage() {
  return (
    <main className="min-h-screen bg-[#F7F9F5] px-4 sm:px-6 md:px-14 py-12">
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/" className="text-sm text-[#15803d] hover:underline">Back to home</Link>
        <h1 className="text-2xl font-extrabold text-slate-900">Right to Information</h1>
        <p className="text-sm text-slate-700">
          Information about this scheme, its data sources, decision rules, and payout records is available under the
          Right to Information Act, 2005. Requests may be submitted to the Public Information Officer listed below.
        </p>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-sm text-slate-700">
          <p><strong>Public Information Officer:</strong> Block Agriculture Officer</p>
          <p><strong>Address:</strong> District Agriculture Office, Collectorate</p>
          <p><strong>Email:</strong> rti@agrisense.gov.in</p>
        </div>
      </div>
    </main>
  );
}