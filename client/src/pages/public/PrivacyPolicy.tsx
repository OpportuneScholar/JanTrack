import { Link } from 'react-router-dom';
import { ArrowLeft, Eye, FileText, LockKeyhole, MapPin, ShieldCheck } from 'lucide-react';
import { Card } from '../../components/ui';

const sections = [
  { id: 'information', label: 'Information we use' },
  { id: 'location', label: 'Location and GPS' },
  { id: 'public-records', label: 'What becomes public' },
  { id: 'providers', label: 'Google, AI and other services' },
  { id: 'storage', label: 'Storage and security' },
  { id: 'your-choices', label: 'Your choices' },
];

export default function PrivacyPolicy() {
  return (
    <div className="bg-slate-50">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back to JanTrack
          </Link>
          <div className="mt-6 flex items-start gap-4">
            <span className="rounded-xl bg-brand-50 p-3 text-brand-700"><LockKeyhole className="h-6 w-6" /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">The details, in plain language</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">Privacy Policy</h1>
              <p className="mt-2 text-sm text-slate-500">Last updated: 28 December 2026</p>
            </div>
          </div>
          <p className="mt-6 max-w-3xl text-base leading-relaxed text-slate-600">
            We want you to know what JanTrack collects, what other services may receive, and what can be seen by the public.
            Please read this before creating an account or submitting a complaint.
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
          <Card className="border-brand-200 bg-brand-50/60 p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
              <div>
                <h2 className="font-semibold text-navy-900">A note before you use JanTrack</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">
                  JanTrack is a civic-technology demonstration project, not an official government portal. Please do not
                  submit Aadhaar numbers, passwords, bank details, medical information, or other sensitive personal data.
                  Treat complaints and uploaded photos as potentially public.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <section id="information" className="scroll-mt-28">
              <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-brand-700" /><h2 className="text-lg font-semibold text-navy-900">1. Information we use</h2></div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                The information depends on how you use the site:
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li><strong>Account details:</strong> your name, email address, optional phone number, and the locality you choose when registering.</li>
                <li><strong>Complaint details:</strong> the title, description, category, department, location, photos you upload, and updates or evidence added during the complaint process.</li>
                <li><strong>Participation:</strong> verification choices, comments, escalation requests, notifications, and actions taken by you in the platform.</li>
                <li><strong>Technical information:</strong> your browser and hosting providers may process basic request information such as IP address, device/browser details, and request times to deliver and protect the service.</li>
              </ul>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="location" className="scroll-mt-28">
              <div className="flex items-center gap-2"><MapPin className="h-5 w-5 text-brand-700" /><h2 className="text-lg font-semibold text-navy-900">2. Location and GPS</h2></div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Your browser may ask for location permission when you first visit. If you allow it, JanTrack uses your
                coordinates to look up an area name for the location indicator. A detected place and your location
                permission choice are saved in your browser so the header can reuse them on later pages. You can deny
                permission and use the manual location option instead.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                When you submit a complaint with GPS or a map pin, the complaint's coordinates and location details are
                saved with that complaint. Your registration locality is a separate account setting. GPS detection is
                approximate and is not proof of where you live.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="public-records" className="scroll-mt-28">
              <div className="flex items-center gap-2"><Eye className="h-5 w-5 text-brand-700" /><h2 className="text-lg font-semibold text-navy-900">3. What becomes public</h2></div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                When the public complaint explorer is enabled, complaint records may be visible to anyone. This can
                include the complaint title and description, category and department, mapped location and coordinates,
                uploaded evidence photos, repair notes, status history, and verification totals or comments. Some
                assigned staff details may also appear in the record.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                JanTrack masks citizen names in public complaint views, but that does not make every part of a report
                anonymous. Your words, photo backgrounds, number plates, faces, house numbers, or other details may
                identify someone. Only upload content you are comfortable sharing publicly, and avoid including
                another person's personal information without permission.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="providers" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">4. Google, AI and other services</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li><strong>Google sign-in:</strong> if you choose Google, Google provides identity information such as your name and verified email so JanTrack can sign you in or create a citizen account. JanTrack does not receive your Google password.</li>
                <li><strong>AI assistance:</strong> when AI analysis is enabled and you request it, the complaint title, description, location fields and the image selected for analysis may be sent to the configured AI provider (Google Gemini) to generate suggestions. Those suggestions can be wrong and should be reviewed by a person.</li>
                <li><strong>Maps and address lookup:</strong> map tiles are requested from OpenStreetMap services, and address lookup may use OpenStreetMap's Nominatim service. Those services receive the requests needed to display or look up a location.</li>
                <li><strong>Image storage:</strong> uploaded images are stored with Cloudinary when it is configured. A local server storage fallback exists for development/demo setups; local files on hosted services may not be permanent.</li>
                <li><strong>Hosting and database:</strong> the application is hosted and its records are stored using the infrastructure configured by the project maintainers.</li>
              </ul>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                These providers operate under their own terms and privacy policies. Their availability and handling of
                information are not controlled by JanTrack.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="storage" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">5. Storage and security</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                JanTrack uses account permissions to limit access to role-specific information, hashes account
                passwords, and uses an HTTP-only session cookie. These safeguards reduce risk, but no website or
                internet transmission can be guaranteed completely secure.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Records and uploaded files are retained in the configured database and storage services while the
                demonstration is operated. The current demo does not provide a self-service account or complaint
                deletion tool. Backup and provider retention may depend on the configured hosting services.
              </p>
            </section>

            <div className="my-6 border-t border-slate-100" />
            <section id="your-choices" className="scroll-mt-28">
              <h2 className="text-lg font-semibold text-navy-900">6. Your choices and questions</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li>You can deny location permission and use manual location selection.</li>
                <li>You can review the details you enter before submitting a complaint and should avoid adding sensitive information.</li>
                <li>You can update available profile information from your account settings.</li>
                <li>For a privacy question or correction/deletion request, contact the JanTrack project maintainers through the private contact channel shared by the project organisers. Please do not post account details or personal data in a public issue.</li>
              </ul>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                We may update this policy as the project changes. The latest version will be published on this page.
              </p>
            </section>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-600">Want to understand the rules for using JanTrack?</p>
            <Link to="/terms" className="text-sm font-semibold text-brand-700 hover:underline">Read Terms &amp; Conditions</Link>
          </div>
        </main>
      </div>
    </div>
  );
}
