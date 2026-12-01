import Link from "next/link";

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[#F7F9F5] px-4 sm:px-6 md:px-14 py-12">
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/" className="text-sm text-[#15803d] hover:underline">Back to home</Link>
        <h1 className="text-2xl font-extrabold text-slate-900">Contact</h1>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-sm text-slate-700">
          <p><strong>Farmer helpline:</strong> 1800-XXX-XXXX (toll free)</p>
          <p><strong>Officer desk:</strong> block.agri@agrisense.gov.in</p>
          <p><strong>Technical support:</strong> support@agrisense.gov.in</p>
          <p><strong>Hours:</strong> Monday to Saturday, 9 AM to 6 PM</p>
        </div>
      </div>
    </main>
  );
}