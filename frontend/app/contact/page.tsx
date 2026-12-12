import { LegalLayout } from "@/components/legal/LegalLayout";

export default function ContactPage() {
  return (
    <LegalLayout
      title="Contact"
      category="Support"
      summary="Reach our farmer helpline, block agriculture desk, or technical support team."
    >
      <dl className="divide-y divide-line">
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Farmer helpline</dt>
          <dd className="font-mono font-semibold text-text">1800-XXX-XXXX (toll free)</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Officer desk</dt>
          <dd className="font-mono text-primary">block.agri@agrisense.gov.in</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Technical support</dt>
          <dd className="font-mono text-primary">support@agrisense.gov.in</dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between">
          <dt className="font-medium text-muted">Hours</dt>
          <dd className="text-text">Monday to Saturday, 9 AM to 6 PM</dd>
        </div>
      </dl>
    </LegalLayout>
  );
}
