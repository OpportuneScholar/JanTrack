import { Link } from 'react-router-dom';
import { BadgeCheck, Eye, GitBranch, Landmark, ShieldCheck, Users } from 'lucide-react';
import { Button, Card } from '../../components/ui';

const PRINCIPLES = [
  {
    icon: BadgeCheck,
    title: 'Citizens decide when a repair is done',
    text: 'An officer marks work as complete and submits evidence. The citizen who filed the complaint verifies the repair. One verification makes it Citizen Verified. Any rejection reopens it.',
  },
  {
    icon: Eye,
    title: 'Evidence, not just status labels',
    text: 'Before, progress and after-repair photographs are attached to the complaint. Resolution notes are recorded. Every status change has an actor, role, time and note.',
  },
  {
    icon: ShieldCheck,
    title: 'Accountability without accusations',
    text: 'Suspicious closure flags help administrators find closures that need a human look. A flag is a review trigger, not proof of wrongdoing, and officers are not labelled corrupt by an algorithm.',
  },
  {
    icon: Bot_Icon(),
    title: 'AI assists, people decide',
    text: 'AI suggests a category, priority and clearer wording. The citizen edits and confirms before submitting. The backend validates every AI field, and a rule-based fallback keeps JanTrack working when AI is not configured.',
  },
];

function Bot_Icon() {
  return Landmark;
}

export default function About() {
  return (
    <div>
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">About JanTrack</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">
            Report. Track. Verify.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
            JanTrack is an AI-powered civic complaint and public accountability platform. It helps citizens report
            public problems and makes sure that closures are backed by evidence and confirmed by the community.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-xl font-bold text-navy-900">The problem we address</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">
              Citizens report damaged roads, garbage piles, broken streetlights, water supply problems, open manholes
              and other public issues. These complaints are often delayed, sent to the wrong department, or marked
              resolved without the problem being fixed.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">
              JanTrack gives every complaint a clear lifecycle, a responsible department, an assigned officer, an SLA
              deadline, evidence photos and a public record. Most importantly, a complaint is not considered
              successfully resolved just because an officer marks it resolved. The citizen who filed the complaint verifies the repair.
            </p>
          </div>
          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-navy-900">
              <Users className="h-4 w-4 text-brand-700" /> Three roles, one workflow
            </h3>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-navy-900">Citizen</dt>
                <dd className="mt-0.5 leading-relaxed text-slate-600">
                  Registers, reports complaints with photos and location, tracks progress, verifies or rejects repairs,
                  requests escalation and views nearby public complaints on a map.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-navy-900">Department Officer</dt>
                <dd className="mt-0.5 leading-relaxed text-slate-600">
                  Sees only their department queue, accepts complaints, posts progress notes and evidence photos, marks
                  work complete and submits it for citizen verification. Officers cannot mark complaints as Citizen
                  Verified and cannot access other departments.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-navy-900">Administrator</dt>
                <dd className="mt-0.5 leading-relaxed text-slate-600">
                  Manages users, departments, categories and SLA deadlines. Monitors all complaints, overdue items,
                  escalations, verification rejections, suspicious closure flags and system-wide analytics.
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 className="text-xl font-bold text-navy-900">Design principles</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {PRINCIPLES.map((p) => (
              <Card key={p.title} className="p-5">
                <span className="inline-flex rounded-lg bg-brand-50 p-2 text-brand-700">
                  <p.icon className="h-4 w-4" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-navy-900">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <Card className="border-amber-200 bg-amber-50/60 p-5">
            <h2 className="text-base font-semibold text-navy-900">What JanTrack is not</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700">
              <li>• It is not an official government portal or a government service.</li>
              <li>• Citizen verification is a community check by JanTrack users, not official government certification.</li>
              <li>• Departments, officers and sample complaints in the demo are demonstration data. They do not describe real officials or real government offices.</li>
              <li>• Suspicious closure flags are review indicators for administrators. They are not findings of corruption or misconduct.</li>
              <li>• Statistics on this site are calculated from JanTrack records (including labelled demo records) and are not government statistics.</li>
            </ul>
          </Card>
          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy-900">Built with</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              React, TypeScript, Vite, Tailwind CSS, React Router, Recharts and Leaflet on the frontend. Node.js,
              Express, TypeScript, Zod and Mongoose on the backend. MongoDB for storage, JWT cookies with bcrypt
              password hashing for authentication, Google Gemini for multimodal complaint analysis (with a keyword-based
              fallback), Cloudinary for image storage (with local demo storage fallback) and OpenStreetMap / Nominatim
              for maps and geocoding.
            </p>
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <GitBranch className="mt-0.5 h-4 w-4 shrink-0" />
              Configuration is environment-based. See the project README and .env.example for setup, demo credentials and
              deployment steps for Render and Vercel.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/how-it-works">
                <Button variant="secondary">See how it works</Button>
              </Link>
              <Link to="/explore">
                <Button>Explore complaints</Button>
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
