import { LegalLayout } from "@/components/legal/LegalLayout";

export default function AccessibilityPage() {
  return (
    <LegalLayout
      title="Accessibility Statement"
      category="Accessibility"
      summary="This portal aims to conform to WCAG 2.1 level AA across desktop and mobile devices."
    >
      <p className="text-muted">
        If you face any difficulty reading content or completing a claim on this website, contact us
        and we will provide the information in an alternate format.
      </p>
      <ul className="list-disc space-y-2 pl-5 text-text/90">
        <li>Keyboard navigation and focus indicators are supported on all interactive elements.</li>
        <li>Text scales cleanly up to 200 percent without horizontal clipping or overlap.</li>
        <li>Status verdicts use text labels alongside color cues so information never relies on hue alone.</li>
      </ul>
    </LegalLayout>
  );
}
