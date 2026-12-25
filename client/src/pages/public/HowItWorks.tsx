import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  Bell,
  Bot,
  Camera,
  CheckCircle2,
  FileSearch,
  MapPin,
  ShieldAlert,
  Timer,
  Workflow,
} from 'lucide-react';
import { Button, Card } from '../../components/ui';

const CITIZEN_STEPS = [
  { icon: Camera, title: '1. Report the problem', text: 'Add a photo, a title and a short description. Pick the location with GPS, by searching an address, or by clicking the map.' },
  { icon: Bot, title: '2. AI suggests, you decide', text: 'JanTrack suggests the category, department, priority and clearer wording. You can edit everything before you submit. Nothing is sent without your confirmation.' },
  { icon: Workflow, title: '3. Smart routing', text: 'The complaint is routed to the right department. An officer is assigned based on workload, and an SLA deadline is set from the priority.' },
  { icon: MapPin, title: '4. Track progress', text: 'Follow every status change, work note and photo. You get an in-app notification at each step.' },
];

const DEPARTMENT_STEPS = [
  { icon: FileSearch, title: '1. Accept the complaint', text: 'The officer accepts the assigned complaint and confirms the work order.' },
  { icon: Timer, title: '2. Work and update', text: 'The officer starts work, posts progress notes and adds before, progress and after photos as evidence.' },
  { icon: BadgeCheck, title: '3. Submit for verification', text: 'After marking the work complete, the officer submits the repair evidence for citizen verification. The officer cannot close the complaint.' },
];

const LIFECYCLE = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Marked Resolved',
  'Awaiting Citizen Verification',
  'Citizen Verified',
];

export default function HowItWorks() {
  return (
    <div>
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">How JanTrack works</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">
            A complaint is closed only when citizens confirm the repair is real.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
            JanTrack connects citizens, department officers and administrators in one transparent workflow. Every
            status change is recorded with the actor, role, time and note.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <Workflow className="h-5 w-5 text-brand-700" />
          <h2 className="text-xl font-bold text-navy-900">The complaint lifecycle</h2>
        </div>
        <p className="mt-1.5 max-w-3xl text-sm text-slate-600">
          The server enforces valid status transitions. No role can skip a step or close a complaint through a direct
          API request. Two extra states handle real-world exceptions:
        </p>
        <div className="mt-6 overflow-x-auto pb-2">
          <ol className="flex min-w-[860px] items-center gap-2">
            {LIFECYCLE.map((step, i) => (
              <li key={step} className="flex items-center gap-2">
                <div className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-center">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-brand-600">Step {i + 1}</span>
                  <span className="block text-sm font-semibold text-navy-900">{step}</span>
                </div>
                {i < LIFECYCLE.length - 1 && <span className="text-slate-300">→</span>}
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <Card className="p-4">
            <p className="text-sm font-semibold text-orange-700">Reopened</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              If any eligible citizen rejects the repair, the complaint is reopened immediately and sent back to the
              department. The officer must resume work and submit new evidence. Previous votes stay in the audit
              history.
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-sm font-semibold text-rose-700">Escalated</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              The complainant can request escalation with a reason. An administrator reviews it and either accepts the
              escalation (the complaint is reopened for action) or rejects it (the complaint returns to its previous
              status). The decision and note are recorded.
            </p>
          </Card>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <h2 className="text-xl font-bold text-navy-900">For citizens</h2>
            <div className="mt-5 space-y-5">
              {CITIZEN_STEPS.map((s) => (
                <div key={s.title} className="flex gap-3">
                  <span className="mt-0.5 h-fit rounded-lg bg-white p-2 text-brand-700 shadow-sm ring-1 ring-slate-200">
                    <s.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-navy-900">{s.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2 className="text-xl font-bold text-navy-900">For departments</h2>
            <div className="mt-5 space-y-5">
              {DEPARTMENT_STEPS.map((s) => (
                <div key={s.title} className="flex gap-3">
                  <span className="mt-0.5 h-fit rounded-lg bg-white p-2 text-brand-700 shadow-sm ring-1 ring-slate-200">
                    <s.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-navy-900">{s.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <Card className="mt-6 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <Bell className="h-4 w-4 text-brand-700" /> Notifications keep work moving
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Officers get alerts for new assignments, citizen rejections and SLA deadlines that are close or passed.
                Citizens get alerts at every stage. Administrators get alerts for escalations, repeated rejections and
                suspicious closures.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section id="verification" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <BadgeCheck className="h-5 w-5 text-brand-700" />
          <h2 className="text-xl font-bold text-navy-900">Citizen verification</h2>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          This is what makes JanTrack different. An officer marking a complaint as resolved does not close it. The
          repair must be verified by the citizen who filed the complaint.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          {[
            { n: '1', t: 'Officer submits evidence', d: 'The officer uploads before/after photos and a resolution note, then submits the repair for verification.' },
            { n: '2', t: 'Complainant checks the repair', d: 'The citizen who filed the complaint looks at the evidence and verifies or rejects the repair with an optional comment.' },
            { n: '3', t: 'One verification is enough', d: 'The complainant can vote once per repair round. One verification from the complainant, registered in the same area, makes the complaint Citizen Verified.' },
            { n: '4', t: 'A rejection reopens it', d: 'A rejection by the complainant reopens the complaint. The department must do more work and submit new evidence. A new round starts.' },
          ].map((s) => (
            <Card key={s.n} className="p-4">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{s.n}</span>
              <h3 className="mt-3 text-sm font-semibold text-navy-900">{s.t}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.d}</p>
            </Card>
          ))}
        </div>
        <p className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
          In JanTrack, every active citizen account is an eligible verifier, and a citizen can vote once per complaint
          per round. The original complainant can vote and give feedback too. This is a community verification
          mechanism. It is not an official government inspection or certification.
        </p>
      </section>

      <section id="accountability" className="scroll-mt-20 border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-brand-700" />
            <h2 className="text-xl font-bold text-navy-900">Accountability: suspicious closure review</h2>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
            When a closure looks unusual, JanTrack creates a review flag for administrators. Flags are indicators for
            human review, not proof of corruption or misconduct. Administrators investigate and record their decision.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            {[
              { t: 'Closed unusually quickly', d: 'The work was marked complete faster than the configured review threshold.' },
              { t: 'Missing after photo', d: 'No after-repair photograph is attached as evidence.' },
              { t: 'Missing resolution note', d: 'The note is missing or too short to describe the work.' },
              { t: 'Repeated reopening', d: 'The complaint was reopened multiple times before this closure.' },
              { t: 'Repeat flags for an officer', d: 'The same officer already has several review flags in the last 30 days.' },
            ].map((r) => (
              <Card key={r.t} className="p-4">
                <CheckCircle2 className="h-4 w-4 text-amber-600" />
                <h3 className="mt-2 text-sm font-semibold text-navy-900">{r.t}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{r.d}</p>
              </Card>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register">
              <Button size="lg">Report a problem</Button>
            </Link>
            <Link to="/explore">
              <Button variant="secondary" size="lg">
                Explore public complaints
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
