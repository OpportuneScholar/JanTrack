import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

interface LegalDocumentProps {
  title: string;
  description: string;
  lastUpdated: string;
  intro: React.ReactNode;
  sections: LegalSection[];
}

export default function LegalDocument({ title, description, lastUpdated, intro, sections }: LegalDocumentProps) {
  useEffect(() => {
    document.title = `${title} — JanTrack`;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', description);
  }, [title, description]);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mb-8">
          <Link to="/" className="text-sm font-medium text-brand-700 hover:text-brand-800">
            ← Back to JanTrack
          </Link>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">Last updated: {lastUpdated}</p>
          <div className="mt-5 max-w-3xl space-y-3 text-base leading-relaxed text-slate-700">{intro}</div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
          <aside className="hidden lg:block">
            <nav className="sticky top-6 rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">On this page</p>
              <ul className="mt-3 space-y-2 text-sm">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`} className="text-slate-600 hover:text-brand-700">
                      {section.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>

          <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="space-y-10">
              {sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-8">
                  <h2 className="text-xl font-semibold text-navy-900">{section.title}</h2>
                  <div className="mt-3 space-y-3 text-base leading-relaxed text-slate-700">{section.body}</div>
                </section>
              ))}
            </div>
            <div className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-500">
              These documents describe how JanTrack works today. They are a product policy draft and should be reviewed by
              a qualified legal professional before public launch.
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}