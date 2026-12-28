import LegalDocument, { LegalSection } from '../../components/LegalDocument';

const lastUpdated = 'December 28, 2026';

const intro = (
  <>
    <p>
      JanTrack is a civic platform that helps people report public problems, follow the work done to fix them, and take part
      in public verification. To make this possible, the platform needs to collect and store some personal and complaint
      information.
    </p>
    <p>
      This Privacy Policy explains what information JanTrack collects, how it is used, who can see it, and what choices you
      have. It is written for ordinary citizens, officers, and visitors, not only for lawyers.
    </p>
  </>
);

const sections: LegalSection[] = [
  {
    id: 'introduction',
    title: 'A. Introduction',
    body: (
      <>
        <p>
          JanTrack is built to improve transparency and accountability in public problem reporting. When you create an
          account, submit a complaint, or review a repair, the platform processes the information needed to route that work
          to the right person and keep a reliable record of what happened.
        </p>
        <p>
          JanTrack is a civic technology platform. It is not presented as an official government website unless a public
          authority has formally adopted it. Complaint handling still depends on the departments, officers, and processes
          that operate outside the platform.
        </p>
      </>
    ),
  },
  {
    id: 'collected',
    title: 'B. Information we collect',
    body: (
      <>
        <p>JanTrack collects different kinds of information depending on how you use the platform.</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Account information:</strong> your name, email address, optional phone number, password, and role.</li>
          <li><strong>Locality information:</strong> the locality or ward you choose, along with district, state, and PIN code where available.</li>
          <li><strong>Google Sign-In information:</strong> your name, email address, Google account identifier, and profile picture when Google provides it.</li>
          <li><strong>Location information:</strong> GPS coordinates only when you choose to share your location.</li>
          <li><strong>Complaint information:</strong> titles, descriptions, categories, priority, photographs, map coordinates, and the locality linked to the complaint.</li>
          <li><strong>Progress information:</strong> officer notes, field updates, before and after evidence, timestamps, and closure or handling status.</li>
          <li><strong>Verification information:</strong> citizen feedback, verification responses, and dispute or reopening history.</li>
          <li><strong>Technical information:</strong> session cookies, request logs, device and browser details needed for security and debugging.</li>
        </ul>
        <p>
          If you do not create an account, JanTrack still processes the complaint and location information needed to show
          public complaint records.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'C. How we use information',
    body: (
      <>
        <p>JanTrack uses information to:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Create and manage user accounts.</li>
          <li>Register, track, and display complaints.</li>
          <li>Assign complaints to departments and officers.</li>
          <li>Suggest complaint categories, priorities, and clearer complaint text using automated tools.</li>
          <li>Send notifications about complaint progress and verification.</li>
          <li>Show complaints that belong to a locality.</li>
          <li>Support public verification and accountability.</li>
          <li>Protect the platform from fraud, abuse, and unauthorised access.</li>
          <li>Improve reliability, usability, and service quality.</li>
        </ul>
        <p>
          Automated suggestions are only suggestions. They help organise work, but they do not replace human review by
          authorised officers or administrators.
        </p>
      </>
    ),
  },
  {
    id: 'google',
    title: 'D. Google Sign-In',
    body: (
      <>
        <p>
          JanTrack uses Google Identity Services for optional Google Sign-In. When you choose this option, Google sends
          JanTrack your name, email address, Google account identifier, and profile picture if available.
        </p>
        <p>
          JanTrack uses this information to verify your identity, create or open your account, and prefill parts of your
          profile. Google Sign-In does not automatically grant officer, frontline staff, or administrator access. New Google
          registrations create Citizen accounts only.
        </p>
        <p>
          If your Google email already belongs to a password-based account, JanTrack does not create a duplicate account or
          silently link the accounts. You will be asked to use your existing sign-in method, and any linking must follow a
          secure verification process.
        </p>
        <p>
          You can still register and log in using an email address and password if you do not want to use Google Sign-In.
        </p>
      </>
    ),
  },
  {
    id: 'gps',
    title: 'E. GPS and location privacy',
    body: (
      <>
        <p>
          Location access is optional. JanTrack may use GPS to help identify a complaint location and to help you choose a
          locality, but you can also search and select your locality manually.
        </p>
        <p>
          GPS detection is a convenience, not proof of residence. JanTrack does not treat a detected location as proof that
          you live in a particular locality. You remain responsible for choosing the correct locality.
        </p>
        <p>
          JanTrack does not unnecessarily expose exact personal coordinates in public complaint views. Location information
          is handled according to how it is used in the application, such as routing a complaint and showing its general
          location.
        </p>
      </>
    ),
  },
  {
    id: 'public',
    title: 'F. Public complaint information',
    body: (
      <>
        <p>
          JanTrack is designed for public accountability. Some complaint information may be visible to other users or the
          public, while private account information remains protected.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Public:</strong> complaint title, description, category, status, location, photographs, progress updates, and verification outcomes where the platform displays them.</li>
          <li><strong>Private:</strong> passwords, session tokens, internal notes, and personal account details.</li>
          <li><strong>Internal:</strong> officer assignments, administrative reviews, audit records, and management information.</li>
          <li><strong>Sensitive:</strong> evidence or personal information that should not be exposed beyond authorised users.</li>
        </ul>
        <p>
          You should not submit information that you expect to remain confidential if it is part of a public complaint
          record. JanTrack cannot promise confidentiality for information that the platform is designed to display
          publicly.
        </p>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'G. AI processing',
    body: (
      <>
        <p>
          JanTrack may use automated tools to suggest complaint categories, priorities, and clearer complaint text. These
          suggestions are meant to reduce effort and improve consistency.
        </p>
        <p>
          AI suggestions can be inaccurate. Authorised officers remain responsible for operational decisions, including
          assignment, handling, and closure. JanTrack does not present automated output as an official government decision.
        </p>
      </>
    ),
  },
  {
    id: 'third-party',
    title: 'H. Third-party services',
    body: (
      <>
        <p>JanTrack relies on third-party services to operate. These may include:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Google Identity Services:</strong> for optional Google Sign-In and identity verification.</li>
          <li><strong>MongoDB:</strong> for storing accounts, complaints, and platform records.</li>
          <li><strong>Cloudinary:</strong> for storing uploaded photographs and evidence when configured.</li>
          <li><strong>Render:</strong> for hosting the application.</li>
          <li><strong>OpenStreetMap and Nominatim:</strong> for map tiles, reverse geocoding, and location search.</li>
        </ul>
        <p>
          These services process data according to their own terms and privacy practices. JanTrack selects them for
          operational purposes and does not sell your personal information to them.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'I. Data security',
    body: (
      <>
        <p>
          JanTrack uses reasonable security measures, including authentication, role-based access control, protected
          sessions, and controlled data access. Different roles can see only the information their role requires.
        </p>
        <p>
          No system is completely secure. JanTrack cannot guarantee absolute security, and you should protect your account
          credentials and avoid sharing your password.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'J. Data retention and deletion',
    body: (
      <>
        <p>
          JanTrack may retain account and complaint information for as long as needed to operate the platform, support
          accountability, resolve disputes, and meet legal or administrative requirements.
        </p>
        <p>
          Complaint records may need to remain available even after a complaint is handled, because public verification
          and accountability depend on a reliable history. JanTrack may not be able to delete records where retention is
          required for these purposes.
        </p>
        <p>
          You may request correction or deletion of your personal information. JanTrack will review such requests and
          explain any limits that apply.
        </p>
      </>
    ),
  },
  {
    id: 'children',
    title: 'K. Children\'s privacy',
    body: (
      <>
        <p>
          JanTrack is intended for members of the public who can responsibly report and verify civic issues. The platform
          is not designed for young children, and it does not knowingly collect personal information from children below
          the age at which they can independently use a civic reporting service.
        </p>
        <p>
          If you believe a child has provided personal information inappropriately, contact the project owner so the
          information can be reviewed.
        </p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'L. User rights',
    body: (
      <>
        <p>You may request:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Access to the personal information associated with your account.</li>
          <li>Correction of inaccurate account or profile information.</li>
          <li>Deletion or restriction of personal information where possible.</li>
          <li>Clarification about how your information is used.</li>
        </ul>
        <p>
          These requests may be limited where complaint records must be retained for accountability, safety, or legal
          reasons.
        </p>
      </>
    ),
  },
  {
    id: 'updates',
    title: 'M. Policy updates',
    body: (
      <>
        <p>
          JanTrack may update this Privacy Policy when the platform changes. The last updated date at the top of this page
          shows when the current version was published. Material changes should be communicated through the platform or
          another reasonable method.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'N. Contact',
    body: (
      <>
        <p>
          No verified support email is currently configured in the application. The project owner must add a verified
          support contact before public launch. Until then, privacy questions should be directed to the project owner
          through the repository or deployment owner channel.
        </p>
      </>
    ),
  },
];

export default function Privacy() {
  return (
    <LegalDocument
      title="Privacy Policy"
      description="How JanTrack collects, uses, and protects information submitted by citizens, officers, and visitors."
      lastUpdated={lastUpdated}
      intro={intro}
      sections={sections}
    />
  );
}