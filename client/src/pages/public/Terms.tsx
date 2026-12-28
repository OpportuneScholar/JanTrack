import LegalDocument, { LegalSection } from '../../components/LegalDocument';

const lastUpdated = 'December 28, 2026';

const intro = (
  <>
    <p>
      These Terms and Conditions explain the rules for using JanTrack. By accessing or using the platform, you agree to
      these terms.
    </p>
    <p>
      JanTrack is a civic complaint reporting, tracking, and public accountability platform. It helps citizens report public
      problems, helps officers and staff manage work, and helps the public follow progress.
    </p>
  </>
);

const sections: LegalSection[] = [
  {
    id: 'acceptance',
    title: 'A. Acceptance of terms',
    body: (
      <>
        <p>
          If you access or use JanTrack, you agree to these Terms and Conditions and to the Privacy Policy. If you do not
          agree, you should not use the platform.
        </p>
        <p>
          These terms may be updated from time to time. The updated version will be published on this page with a new last
          updated date.
        </p>
      </>
    ),
  },
  {
    id: 'purpose',
    title: 'B. Purpose of JanTrack',
    body: (
      <>
        <p>
          JanTrack exists to make public problem reporting clearer and more accountable. It allows citizens to submit
          complaints with descriptions, photographs, and locations. It allows authorised staff to review, assign, update,
          and handle those complaints. It allows the public to follow progress and verify repairs.
        </p>
        <p>
          JanTrack facilitates reporting, tracking, and accountability. It does not guarantee that every complaint will be
          resolved, that a department will act, or that a repair will be completed within a particular time.
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'C. User accounts',
    body: (
      <>
        <p>
          You are responsible for providing accurate information when creating an account and for keeping your login
          credentials secure. Do not share your password or allow another person to use your account.
        </p>
        <p>
          You may register with an email address and password or use Google Sign-In where available. New registrations
          create Citizen accounts. Officer, frontline staff, and administrator accounts are created by authorised
          administrators.
        </p>
        <p>
          JanTrack may suspend, restrict, or remove accounts that violate these terms, misuse the platform, or create
          security risks.
        </p>
      </>
    ),
  },
  {
    id: 'citizen-responsibilities',
    title: 'D. Citizen responsibilities',
    body: (
      <>
        <p>Citizens using JanTrack should:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Submit genuine complaints based on real public problems.</li>
          <li>Provide accurate information to the best of their knowledge.</li>
          <li>Upload relevant photographs and location information where possible.</li>
          <li>Avoid false, abusive, misleading, duplicate, or spam submissions.</li>
          <li>Respect other users, officers, and platform staff.</li>
          <li>Use verification feedback honestly and in good faith.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'staff-responsibilities',
    title: 'E. Officer and staff responsibilities',
    body: (
      <>
        <p>
          Officers, frontline staff, and administrators are expected to handle assigned complaints properly, provide honest
          progress updates, submit accurate evidence, and comply with their assigned roles and permissions.
        </p>
        <p>
          Staff must not access or manipulate records outside their authority, and must not misuse complaint information
          or personal data.
        </p>
      </>
    ),
  },
  {
    id: 'complaint-lifecycle',
    title: 'F. Complaint handling',
    body: (
      <>
        <p>A complaint may move through several stages:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Submission by a citizen.</li>
          <li>Automated assistance with category, priority, and complaint text.</li>
          <li>Human review and assignment by authorised staff.</li>
          <li>Officer action and field work.</li>
          <li>Progress updates and evidence.</li>
          <li>Handling or closure by an authorised officer.</li>
          <li>Citizen verification and feedback.</li>
          <li>Reopening or administrative review where applicable.</li>
        </ul>
        <p>
          A complaint being marked handled by an officer does not necessarily mean the citizen considers the problem
          resolved. Citizen verification exists so that the person who filed the complaint can confirm or dispute the
          outcome.
        </p>
      </>
    ),
  },
  {
    id: 'public-verification',
    title: 'G. Public verification',
    body: (
      <>
        <p>
          Public verification supports accountability by allowing eligible citizens to confirm or dispute reported repairs.
          It helps create a transparent record of what happened.
        </p>
        <p>
          Public feedback is not a substitute for official inspection or authorised administrative decisions. It supports
          accountability, but it does not by itself determine legal liability or replace formal review.
        </p>
      </>
    ),
  },
  {
    id: 'ai-disclaimer',
    title: 'H. AI disclaimer',
    body: (
      <>
        <p>
          JanTrack may use automated tools to suggest complaint categories, priorities, and clearer complaint text. These
          suggestions can be inaccurate and should be reviewed by users and authorised staff.
        </p>
        <p>
          Automated output is not an official government decision. Human review remains important before action is taken.
        </p>
      </>
    ),
  },
  {
    id: 'prohibited',
    title: 'I. Prohibited activities',
    body: (
      <>
        <p>You must not use JanTrack to:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Submit fake or deliberately misleading complaints.</li>
          <li>Harass, threaten, or abuse other users or staff.</li>
          <li>Upload illegal, harmful, or inappropriate content.</li>
          <li>Impersonate another person or organisation.</li>
          <li>Attempt unauthorised access to accounts or systems.</li>
          <li>Manipulate complaint records or verification responses.</li>
          <li>Misuse personal information obtained through the platform.</li>
          <li>Disrupt platform operations or security.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'content',
    title: 'J. Content and uploaded evidence',
    body: (
      <>
        <p>
          You remain responsible for the content and evidence you upload. By submitting content, you confirm that you have
          the right to share it and that it does not violate the rights of others.
        </p>
        <p>
          JanTrack needs permission to store, display, and process uploaded content in order to operate the platform. This
          does not mean JanTrack claims ownership of your photographs or personal content without a valid legal basis.
        </p>
      </>
    ),
  },
  {
    id: 'availability',
    title: 'K. Platform availability',
    body: (
      <>
        <p>
          JanTrack may be unavailable at times due to maintenance, updates, technical issues, or problems with third-party
          services. The platform is provided on an as-available basis.
        </p>
      </>
    ),
  },
  {
    id: 'role-limitation',
    title: 'L. Limitation of role',
    body: (
      <>
        <p>
          JanTrack facilitates reporting, tracking, and accountability. It does not itself guarantee that a department or
          authority will resolve every complaint. Responsibility for public works and services remains with the relevant
          authorities.
        </p>
      </>
    ),
  },
  {
    id: 'suspension',
    title: 'M. Suspension and termination',
    body: (
      <>
        <p>
          JanTrack may restrict, suspend, or terminate access where there is reasonable evidence of abuse, fraud,
          unauthorised access, security risk, or violation of these terms. Where reasonable, users should be given a
          chance to correct the issue before severe action is taken.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'N. Changes to terms',
    body: (
      <>
        <p>
          JanTrack may update these Terms and Conditions when needed. The updated version will be published on this page
          with a new last updated date. Continued use of the platform after changes means you accept the updated terms.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'O. Contact and grievances',
    body: (
      <>
        <p>
          No verified support email or legal entity details are currently configured in the application. The project owner
          must add verified contact details before public launch. Until then, questions and grievances should be directed to
          the project owner through the repository or deployment owner channel.
        </p>
      </>
    ),
  },
  {
    id: 'last-updated',
    title: 'P. Last updated date',
    body: (
      <p>
        These Terms and Conditions were last updated on {lastUpdated}.
      </p>
    ),
  },
];

export default function Terms() {
  return (
    <LegalDocument
      title="Terms and Conditions"
      description="The rules for using JanTrack as a citizen, officer, staff member, or visitor."
      lastUpdated={lastUpdated}
      intro={intro}
      sections={sections}
    />
  );
}