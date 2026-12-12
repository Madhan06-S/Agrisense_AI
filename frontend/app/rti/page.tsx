import { LegalLayout } from "@/components/legal/LegalLayout";

export default function RtiPage() {
  return (
    <LegalLayout
      title="Right to Information"
      category="Public transparency"
      summary="Information about this scheme, its data sources, decision rules, and payout records is available under the Right to Information Act, 2005."
    >
      <p className="text-muted">
        Requests for scheme records, verification criteria, and disbursement summaries may be
        submitted to the Public Information Officer listed below.
      </p>
      <dl className="divide-y divide-line border-t border-line pt-2">
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Public Information Officer</dt>
          <dd className="font-medium text-text">Block Agriculture Officer</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Address</dt>
          <dd className="text-text">District Agriculture Office, Collectorate</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Email</dt>
          <dd className="font-mono text-primary">rti@agrisense.gov.in</dd>
        </div>
      </dl>
    </LegalLayout>
  );
}
