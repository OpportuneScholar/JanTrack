import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Scale, ShieldAlert } from 'lucide-react';
import { Card } from '../../components/ui';

const sections = [
  { id: 'about', label: 'What JanTrack is' },
  { id: 'accounts', label: 'Accounts and responsibilities' },
  { id: 'content', label: 'Complaints and photos' },
  { id: 'technology', label: 'AI, maps and location' },
  { id: 'availability', label: 'Availability and limitations' },
];

export default function TermsOfService() {
  return (
    <div className="bg-slate-50">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back to JanTrack
          </Link>
          <div className="mt-6 flex items-start gap-4">
            <span className="rounded-xl bg-brand-50 p-3 text-brand-700"><Scale className="h-6 w-6" /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">A few ground rules</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">Terms &amp; Conditions</h1>
              <p className="mt-2 text-sm text-slate-500">Last updated: 28 December 2026</p>
            </div>
          </div>
          <p className="mt-6 max-w-3xl text-base leading-relaxed text-slate-600">
            These terms explain what JanTrack is for, what we ask of people using it, and what you should not expect
            from a demonstration platform.
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[220px_1fr] lg:px-8">
        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-28">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">On this page</p>
          <nav className="mt-3 space-y-2">
            {sections.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="block text-sm text-slate-600 hover:text-brand-700">
                {section.label}
              </a>
            ))}
          </nav>
        </aside>

        <main className="space-y-6">
          <Card className="border-amber-200 bg-amber-50/70 p-5">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h2 className="font-semibold text-navy-900">Please remember</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">
                  JanTrack is an independent demonstration project. It is not operated, endorsed or maintained by a
                  government department, municipality, or public authority. Submitting a report here does not create an
                  official government complaint or guarantee that a department will act on it.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <section id="about" className="scroll-mt-28">
              <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-brand-700" /><h2 className="text-lg font-semibold text-navy-900">1. What JanTrack is</h2></div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                JanTrack is a civic-technology demonstration that lets people create accounts, report public issues,
                follow status updates and review evidence submitted during a repair workflow. Some records, users and
                activity may be demonstration data. Labels and figures on the site are not official government records
                or statistics.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                By creating an account or using the site, you agree to these terms and the <Link to="/privacy" className="font-medium text-brand-700 hover:underline">Privacy Policy</Link>.
                If you do not agree, please do not use the service.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="accounts" className="scroll-mt-28">
              <div className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-brand-700" /><h2 className="text-lg font-semibold text-navy-900">2. Accounts and responsibilities</h2></div>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li>Provide information that is accurate to the best of your knowledge and keep your sign-in details private.</li>
                <li>Use only your own account. Do not impersonate another person, official, department or organisation.</li>
                <li>Choose a locality honestly. GPS detection is a convenience, not proof of residence or eligibility.</li>
                <li>Do not attempt to access another user's account, restricted dashboard, data, or system functions.</li>
                <li>Use the platform respectfully. Do not submit knowingly false, abusive, threatening, discriminatory, unlawful, spam, or misleading content.</li>
              </ul>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="content" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">3. Complaints, comments and photos</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                You are responsible for the text, photos, location and other material you submit. Only upload material
                you created or have permission to share. Do not upload private documents, identity numbers, passwords,
                private conversations, or photographs that unnecessarily expose other people.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                You give the project a limited permission to host, process, display and use your submitted material to
                operate JanTrack, show the complaint record, provide updates and demonstrate the workflow. When the
                public explorer is enabled, complaint content and evidence may be visible to visitors. Please review the
                <Link to="/privacy" className="mx-1 font-medium text-brand-700 hover:underline">Privacy Policy</Link>
                before uploading anything.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                JanTrack may hide or remove content, restrict an account, or disable access where it is necessary to
                protect users, the service or the integrity of the demonstration.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="technology" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">4. AI, maps and location</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li>AI output is a suggestion, not a finding of fact, official assessment, or substitute for a person's judgement. Review and correct suggestions before submitting.</li>
                <li>Maps and address lookup depend on third-party services. They can be delayed, inaccurate or unavailable.</li>
                <li>GPS readings can be imprecise. Always check the selected complaint location before submitting.</li>
                <li>Citizen verification in JanTrack is a community feedback step. It is not an official inspection, government approval, or legal certification.</li>
              </ul>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="availability" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">5. Availability and limitations</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                JanTrack is provided for demonstration and evaluation. We work to keep it useful, but we do not promise
                uninterrupted access, permanent storage, error-free results, a particular response time, or that any
                report will be reviewed or resolved by an authority. Do not use JanTrack for emergencies or urgent
                public-safety requests; contact the appropriate local emergency or public service directly.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                The project may change, suspend or retire features as the demonstration evolves. Third-party services
                such as Google, OpenStreetMap, the configured AI provider and image storage provider have their own
                terms and service availability.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                To the extent permitted by applicable law, JanTrack is provided on an “as available” basis without a
                promise that every feature or record will always be accessible. Nothing in these terms limits rights
                that cannot legally be limited.
              </p>
            </section>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-600">Have a question about the information we use?</p>
            <Link to="/privacy" className="text-sm font-semibold text-brand-700 hover:underline">Read the Privacy Policy</Link>
          </div>
        </main>
      </div>
    </div>
  );
}
