import type { Metadata } from "next";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { legalConfig } from "@/lib/legalConfig";

export const metadata: Metadata = {
  title: "Privacy Policy | AgriSense AI",
  description:
    "How AgriSense AI collects, uses, stores, and shares personal and farm data for satellite-verified crop insurance claims.",
};

const LEGAL_ENTITY = legalConfig.entityName;
const CONTACT_EMAIL = legalConfig.privacyEmail;
const UPDATED = legalConfig.updatedDate;

export default function PrivacyPolicyPage() {
  return (
    <LegalLayout
      category="Privacy"
      title="Privacy Policy"
      updated={UPDATED}
      summary="This policy explains what data AgriSense AI collects when you register a farm, submit a crop loss claim, or sign in to the portal, and what we do with it."
    >
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">1. Who we are</h2>
        <p>
          {LEGAL_ENTITY} is a technology platform that assesses crop loss claims from satellite
          vegetation data, rainfall records, and GPS-stamped field photographs. Scheme administrators
          and their empanelled insurers remain the decision-making authorities for insurance cover and
          payout disbursement. For the purposes of the Digital Personal Data Protection Act, 2023 (DPDP
          Act), {LEGAL_ENTITY} acts as a Data Fiduciary for the personal data described below, and as a
          Data Processor where it handles data on the instructions of a scheme administrator.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">2. What we collect</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Identity and contact data:</strong> your registered mobile number and the full name
            linked to your scheme enrolment.
          </li>
          <li>
            <strong>Authentication data:</strong> one-time passwords issued for sign-in, and the session
            token stored in your browser after successful verification.
          </li>
          <li>
            <strong>Farm records:</strong> farm name, crop type, sown area, village and district, and the
            GeoJSON boundary of the plot you draw or confirm on the map.
          </li>
          <li>
            <strong>Claim records:</strong> damage type, date of loss, claim description, officer notes,
            decision scores, and payout status.
          </li>
          <li>
            <strong>Field photographs and their metadata:</strong> images you submit, together with EXIF
            data such as capture time, GPS coordinates, and camera model. We use this metadata to check
            that a photograph was taken at the insured plot and recently. Images are also hashed to
            detect duplicates.
          </li>
          <li>
            <strong>Plot-level environmental data:</strong> vegetation index values, rainfall and
            temperature readings, and derived indices computed for your registered boundary.
          </li>
          <li>
            <strong>Technical data:</strong> server logs recording request time, route accessed, and error
            states, kept for security and troubleshooting.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">3. Why we use it</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>To verify that you are an enrolled farmer or an authorised reviewing officer.</li>
          <li>To assess a claim, produce a decision, and route it for human review where required.</li>
          <li>To compute parametric triggers and initiate payout records for eligible losses.</li>
          <li>To maintain a tamper-evident audit trail of claim decisions and disbursements.</li>
          <li>To investigate suspected fraud, duplicate claims, or manipulated photographs.</li>
          <li>To respond to your support and grievance requests.</li>
        </ul>
        <p>
          We do not sell personal data, and we do not use your data for advertising or for training
          third-party models.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">4. Consent and lawful basis</h2>
        <p>
          We process your personal data on the basis of your consent, given when you sign in and when you
          submit a farm registration or a claim, and on the basis of the functions you ask us to perform
          under the applicable crop insurance scheme. Where consent is the basis, you may withdraw it at
          any time. Withdrawing consent stops further processing, but it may mean we can no longer assess
          your claim, and it does not affect processing already carried out or records we are required to
          retain.
        </p>
        <p>
          You confirm that the mobile number and farm you register belong to you or to a person who has
          authorised you to act on their behalf.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">5. Who we share it with</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            The scheme administrator and the empanelled insurer responsible for your cover, for claim
            adjudication and settlement.
          </li>
          <li>
            Agriculture officers and reviewers assigned to your block or district. Access is limited to the
            claims and farms they are authorised to review.
          </li>
          <li>
            Banking and payment systems, for disbursement of an approved payout to the account on record.
          </li>
          <li>
            Service providers that host the platform or deliver SMS messages, under contract and only for
            the purpose of providing that service.
          </li>
          <li>
            A court, regulator, or government authority where disclosure is required by law or by a lawful
            order.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">6. How long we keep it</h2>
        <p>
          Claim files, photographs, and audit records are retained for the period required by the
          applicable scheme rules and by statutory audit obligations, so that a decision can be
          reconstructed if it is challenged. Sign-in tokens expire and are removed when you sign out.
          Technical logs are kept for a limited operational period. Data that is no longer required for
          any of these purposes is deleted or anonymised.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">7. How we protect it</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>Traffic between your browser and the platform is encrypted in transit.</li>
          <li>Access to claim records requires an authenticated session with an assigned role.</li>
          <li>Each claim review and payout event is written to a hash-chained audit log, so later changes to a record are detectable.</li>
          <li>Photographs are checked for capture time, location, and duplicates before review.</li>
        </ul>
        <p>
          No system is perfectly secure. If a breach affecting your data occurs, we will notify you and
          the Data Protection Board of India as required under the DPDP Act.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">8. Cookies and local storage</h2>
        <p>
          We set a small number of first-party cookies and browser storage entries that are needed for
          sign-in to work: an access token, a refresh token, your role, and your display name. These are
          used only to keep you signed in and to route you to the correct dashboard. We do not use
          advertising cookies or third-party tracking scripts.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">9. Your rights</h2>
        <p>Subject to the DPDP Act, you may ask us to:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Confirm what personal data we hold about you and give you a summary of it.</li>
          <li>Correct inaccurate or incomplete data, including farm and contact details.</li>
          <li>Erase data that is no longer necessary, where no legal or audit obligation requires us to keep it.</li>
          <li>Withdraw consent for processing that relies on consent.</li>
          <li>Nominate a person to exercise your rights in the event of death or incapacity.</li>
          <li>Raise a grievance with our Grievance Officer.</li>
        </ul>
        <p>
          Write to the Grievance Officer at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-4">
            {CONTACT_EMAIL}
          </a>{" "}
          with the mobile number registered on the portal. We aim to acknowledge every request within
          seven days and to resolve it within thirty days. If you are not satisfied with our response,
          you may complain to the Data Protection Board of India.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">10. Children</h2>
        <p>
          The portal is intended for enrolled adult farmers, pastoralists, and authorised officers. It is
          not directed at children, and we do not knowingly collect data from anyone under 18.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">11. Changes to this policy</h2>
        <p>
          If this policy changes in a way that affects your rights, we will update the date at the top of
          this page and, where the change is significant, notify you on the portal before it takes effect.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text">12. Contact</h2>
        <p>
          Grievance Officer, {LEGAL_ENTITY}. Email:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline underline-offset-4">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalLayout>
  );
}
