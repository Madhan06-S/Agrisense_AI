import { LegalLayout } from "@/components/legal/LegalLayout";

export default function GrievancePage() {
  return (
    <LegalLayout
      title="Grievance Redressal"
      category="Farmer support"
      summary="If you have a complaint about a claim, payout, or inspection, register it here for a tracked response within 15 working days."
    >
      <p className="text-muted">
        You will receive an acknowledgement with a reference number, and the concerned officer will
        respond within 15 working days.
      </p>
      <dl className="divide-y divide-line border-t border-line pt-2">
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Email</dt>
          <dd className="font-mono text-primary">grievance@agrisense.gov.in</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Helpline</dt>
          <dd className="font-mono font-semibold text-text">1800-XXX-XXXX (toll free, 9 AM to 6 PM)</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Postal</dt>
          <dd className="text-text">AgriSense AI, Block Agriculture Office, District Collectorate</dd>
        </div>
      </dl>
    </LegalLayout>
  );
}
