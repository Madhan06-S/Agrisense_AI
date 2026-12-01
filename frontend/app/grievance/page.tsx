import Link from "next/link";

export default function GrievancePage() {
  return (
    <main className="min-h-screen bg-[#F7F9F5] px-4 sm:px-6 md:px-14 py-12">
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/" className="text-sm text-[#15803d] hover:underline">Back to home</Link>
        <h1 className="text-2xl font-extrabold text-slate-900">Grievance Redressal</h1>
        <p className="text-sm text-slate-700">
          If you have a complaint about a claim, payout, or service, register it here. You will receive an
          acknowledgement with a reference number, and the concerned officer will respond within 15 working days.
        </p>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-sm text-slate-700">
          <p><strong>Email:</strong> grievance@agrisense.gov.in</p>
          <p><strong>Helpline:</strong> 1800-XXX-XXXX (toll free, 9 AM to 6 PM)</p>
          <p><strong>Postal:</strong> AgriSense AI, Block Agriculture Office, District Collectorate</p>
        </div>
      </div>
    </main>
  );
}