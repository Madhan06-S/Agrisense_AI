import type { Metadata } from "next";
import Link from "next/link";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { legalConfig } from "@/lib/legalConfig";

export const metadata: Metadata = {
  title: "Terms & Conditions | AgriSense AI",
  description:
    "The terms that apply to use of the AgriSense AI portal for farm registration, crop loss claims, and parametric payouts.",
};

const LEGAL_ENTITY = legalConfig.entityName;
const CONTACT_EMAIL = legalConfig.legalEmail;
const UPDATED = legalConfig.updatedDate;

export default function TermsPage() {
  return (
    <LegalLayout
      category="Terms"
      title="Terms & Conditions"
      updated={UPDATED}
      summary="These terms govern your use of the AgriSense AI portal. By signing in or submitting a farm or claim, you accept them."
    >
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">1. The service</h2>
        <p>
          {LEGAL_ENTITY} provides software that assesses crop and forage loss using satellite vegetation
          data, weather records, and geo-tagged field photographs, and that routes the result to an
          authorised reviewer or to an automatic parametric trigger. {LEGAL_ENTITY} is not an insurer and
          does not underwrite risk. Insurance cover, eligibility, sum insured, and final settlement remain
          governed by the applicable scheme rules and by the empanelled insurer.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">2. Eligibility and your account</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>You must be an enrolled farmer or pastoralist, or an officer authorised by a scheme administrator, to use the portal.</li>
          <li>You are responsible for keeping your mobile number and one-time password confidential.</li>
          <li>Everything done through your signed-in session is treated as done by you. Tell us immediately if you suspect unauthorised access.</li>
          <li>We may suspend an account while we investigate suspected misuse or fraud.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">3. Information you provide</h2>
        <p>
          You must give accurate farm boundaries, crop details, incident dates, and photographs that you
          took at the insured plot. Submitting a photograph that was not taken at the plot, altering
          metadata, filing the same loss more than once, or registering land you are not entitled to claim
          on is a breach of these terms. It may result in rejection of the claim, suspension of the
          account, recovery of any amount paid, and referral to the scheme administrator or to the police.
        </p>
        <p>
          The portal records the time, location, and hash of each submitted photograph. These checks form
          part of the claim file and cannot be edited after submission.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">4. How decisions are made</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            Each claim receives an automated assessment built from satellite, weather, and photo
            verification signals.
          </li>
          <li>
            A healthy result closes the claim without payout. A result indicating possible loss sends the
            claim for field review by an officer. A result indicating severe loss can trigger an automatic
            parametric payout where the scheme provides for one.
          </li>
          <li>
            Automatic triggers are based on index thresholds set by the scheme, not on an individual
            assessment of your field, so an index payout may differ from the loss you actually suffered.
          </li>
          <li>
            No assessment guarantees payment. Payouts depend on valid enrolment, an active policy, a
            verified bank account, and the scheme rules in force on the date of loss.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">5. Third-party data</h2>
        <p>
          Satellite imagery, weather records, and map data come from external providers, including the
          Copernicus Sentinel programme and public weather services. These sources can be interrupted, may
          be delayed by cloud cover, and are provided without a warranty of accuracy or continuity. Where a
          reading is unavailable, the portal says so rather than substituting a value.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">6. Acceptable use</h2>
        <p>You agree not to:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Access data belonging to another farmer, or a claim you are not assigned to review.</li>
          <li>Probe, scan, or attempt to bypass authentication or rate limits.</li>
          <li>Copy, scrape, resell, or republish portal content or datasets.</li>
          <li>Upload malicious files or interfere with the operation of the service.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">7. Intellectual property</h2>
        <p>
          The portal, its interface, and its underlying software remain the property of {LEGAL_ENTITY} and
          its licensors. You keep ownership of the photographs and farm records you submit, and you grant
          us a licence to store, process, and share them with the scheme administrator and insurer for the
          purpose of assessing and settling your claim, and for audit.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">8. Availability and changes</h2>
        <p>
          The portal is offered as a pilot service. It may be unavailable during maintenance, and features
          may change. Where a claim deadline would be affected by an outage, contact your block agriculture
          officer so the claim can be recorded through the scheme's offline process.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">9. Limitation of liability</h2>
        <p>
          To the extent permitted by law, {LEGAL_ENTITY} is not liable for indirect or consequential loss
          arising from use of the portal, from a delay in claim processing caused by an external data
          provider, or from a decision taken by a scheme administrator or insurer. Nothing in these terms
          limits liability that cannot be limited under applicable Indian law, including liability for
          fraud or wilful misconduct. Payout obligations, where they exist, rest with the insurer under the
          policy, not with {LEGAL_ENTITY}.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">10. Privacy</h2>
        <p>
          Our handling of personal data is described in the{" "}
          <Link href="/privacy" className="text-primary underline underline-offset-4">
            Privacy Policy
          </Link>
          , which forms part of these terms.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">11. Governing law</h2>
        <p>
          These terms are governed by the laws of India. Disputes are subject to the exclusive jurisdiction
          of the courts at the place where the operating entity is registered. Grievances about insurance
          cover or settlement may also be raised through the scheme's published grievance mechanism and,
          where applicable, the insurance ombudsman.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">12. Contact</h2>
        <p>
          Questions about these terms:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-4">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalLayout>
  );
}
