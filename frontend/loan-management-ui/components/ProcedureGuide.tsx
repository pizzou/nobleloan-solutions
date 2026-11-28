"use client";

import { type ReactNode, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Search } from "lucide-react";

export interface Procedure {
  title: string;
  area: string;
  path: string;
  keywords?: string;
  steps: string[];
  check?: string;
}

export interface LearningPath {
  title: string;
  description: string;
  procedures: string[];
}

const commonWords = new Set(["a", "an", "and", "can", "do", "for", "how", "i", "in", "is", "my", "the", "to"]);

export default function ProcedureGuide({
  title, guides, placeholder, footer, sourcePage = "", learningPaths = [], overview,
}: {
  title: string;
  guides: Procedure[];
  placeholder: string;
  footer?: string;
  sourcePage?: string;
  learningPaths?: LearningPath[];
  overview?: ReactNode;
}) {
  const areas = Array.from(new Set(guides.map((guide) => guide.area)));
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [path, setPath] = useState<LearningPath | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  function selectPath(item: LearningPath) {
    setPath(item);
    setQuery("");
    setArea("");
    resultsHeading.current?.focus();
  }
  const terms = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((term) => !commonWords.has(term));
  const contextualPath = guides
    .map((guide) => guide.path.split("#")[0])
    .filter((path) => sourcePage === path || (path !== "/" && path !== "/dashboard" && sourcePage.startsWith(path + "/")))
    .sort((first, second) => second.length - first.length)[0];
  const results = guides
    .filter((guide) => (!area || guide.area === area) && (!path || path.procedures.includes(guide.title)))
    .map((guide) => {
      const title = guide.title.toLowerCase();
      const topic = [guide.area, guide.keywords, ...guide.steps, guide.check].join(" ").toLowerCase();
      const score = terms.reduce((total, term) => total + (title.includes(term) ? 3 : topic.includes(term) ? 1 : 0), 0);
      const related = Boolean(contextualPath && guide.path.split("#")[0] === contextualPath);
      return { guide, score, related };
    })
    .filter(({ score }) => terms.length === 0 || score > 0)
    .sort((first, second) => {
      if (path) return path.procedures.indexOf(first.guide.title) - path.procedures.indexOf(second.guide.title);
      return second.score - first.score || Number(second.related) - Number(first.related);
    });

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header className="rounded-2xl border-t-4 border-[#F4C430] bg-[#0B1F3A] p-6 text-white sm:p-8">
        <div className="flex items-center gap-3">
          <BookOpen className="text-[#F4C430]" size={24} aria-hidden="true" />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        </div>
        <label htmlFor="guide-query" className="mt-5 block text-sm font-medium">What would you like to do?</label>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-3 top-3.5 text-slate-500" size={18} aria-hidden="true" />
          <input
            id="guide-query"
            type="search"
            placeholder={placeholder}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPath(null); }}
            className="w-full rounded-xl bg-white py-3 pl-10 pr-4 text-sm text-slate-950 outline-offset-4 focus-visible:outline focus-visible:outline-[#F4C430]"
          />
        </div>
      </header>

      {overview}

      {learningPaths.length > 0 && (
        <section aria-labelledby="learning-paths-heading" className="space-y-3">
          <div>
            <h2 id="learning-paths-heading" className="font-semibold text-slate-950">Learn a workflow</h2>
            <p className="mt-1 text-sm text-slate-600">Choose a workflow to follow its lessons in order.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {learningPaths.map((item) => (
              <button key={item.title} type="button" aria-pressed={path === item}
                onClick={() => selectPath(item)}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-[#E6D6A0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B1F3A] aria-pressed:border-[#C38B20] aria-pressed:bg-[#FFFBEC]">
                <span className="block text-sm font-semibold text-[#0B1F3A]">{item.title}</span>
                <span className="mt-1 block text-sm leading-5 text-slate-600">{item.description}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 ref={resultsHeading} tabIndex={-1} className="scroll-mt-24 font-semibold text-slate-950">
            {path?.title ?? "All procedures"}
          </h2>
          <p aria-live="polite" className="mt-1 text-sm text-slate-600">
            {results.length} of {guides.length} guides
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {(path || query || area) && (
            <button type="button" onClick={() => { setPath(null); setQuery(""); setArea(""); }}
              className="text-sm font-semibold text-[#0B1F3A] underline underline-offset-4">
              Show all {guides.length} guides
            </button>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Area
            <select value={area} onChange={(event) => { setArea(event.target.value); setPath(null); }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All areas</option>
              {areas.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="space-y-3">
        {results.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            Try a shorter task name or select Show all guides to clear the filters.
          </p>
        )}
        {results.map(({ guide, related }, index) => (
          <details key={guide.title} open={results.length === 1 || (path != null && index === 0)}
            className="rounded-xl border border-slate-200 bg-white">
            <summary className="cursor-pointer rounded-xl px-5 py-4 font-semibold text-[#0B1F3A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B1F3A]">
              {path ? `${index + 1}. ${guide.title}` : guide.title}
              {related && !path && <span className="ml-2 text-xs font-medium text-amber-800">Related to this page</span>}
              <span className="mt-1 block pl-4 text-xs font-normal text-slate-600 sm:ml-3 sm:mt-0 sm:inline sm:pl-0">{guide.area}</span>
            </summary>
            <div className="space-y-4 border-t border-slate-100 px-5 py-4 text-sm text-slate-700">
              <ol className="list-decimal space-y-2 pl-5 leading-6">
                {guide.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
              {guide.check && <p className="rounded-lg border border-[#E6D6A0] bg-[#FFFBEC] p-3 leading-6 text-slate-800">{guide.check}</p>}
              <Link href={guide.path} prefetch={false} className="inline-flex items-center gap-1.5 font-semibold text-[#0B1F3A] underline underline-offset-4">
                Open task <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </details>
        ))}
      </div>
      {footer && <p className="text-sm text-slate-600">{footer}</p>}
    </section>
  );
}
