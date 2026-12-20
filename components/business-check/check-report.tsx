import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, ExternalLink, Info, Lightbulb, MessageCircleQuestion, ShieldAlert } from "lucide-react";
import { factAction } from "@/lib/business-check/rules";
import type { CheckFact, CheckSection, Rating } from "@/lib/business-check/types";
import type { SavedBusinessCheck } from "@/lib/business-check/store";

const SECTIONS: Array<{ id: CheckSection; title: string }> = [
  { id: "company", title: "Company facts" },
  { id: "accounts", title: "Accounts health" },
  { id: "ownership", title: "Ownership and control" },
  { id: "grants", title: "Past public grants" },
  { id: "ip", title: "Patents and trademarks" },
  { id: "website", title: "Website" },
];

export const RATING: Record<Rating, { label: string; className: string; icon: typeof CheckCircle2 }> = {
  green: { label: "Good", className: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: CheckCircle2 },
  amber: { label: "Check", className: "border-amber-200 bg-amber-50 text-amber-900", icon: AlertTriangle },
  red: { label: "Risk", className: "border-rose-200 bg-rose-50 text-rose-800", icon: ShieldAlert },
  info: { label: "Info", className: "border-slate-200 bg-slate-50 text-slate-700", icon: Info },
};

export function RatingPill({ rating }: { rating: Rating }) {
  const style = RATING[rating];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${style.className}`}>
      <style.icon className="h-3.5 w-3.5" aria-hidden="true" />
      {style.label}
    </span>
  );
}

function FactRow({ fact, companyNumber, ownCheck }: { fact: CheckFact; companyNumber: string; ownCheck: boolean }) {
  // On the business own check, a finding to fix links to the place that fixes it.
  const action = ownCheck ? factAction(fact, companyNumber) : null;
  return (
    <li className="print-avoid-break flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="w-full shrink-0 sm:w-52">
        <p className="text-sm font-semibold text-[#071a3a]">{fact.label}</p>
        <div className="mt-1"><RatingPill rating={fact.rating} /></div>
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm text-[#071a3a]">{fact.value}</p>
        {fact.why && <p className="mt-1 text-sm text-muted-foreground">{fact.why}</p>}
        <a href={fact.source.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
          Source: {fact.source.name} <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
        {action && (
          <span data-print-hidden className="mt-1.5 block">
            {action.external ? (
              <a href={action.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 text-xs font-bold text-blue-800 hover:bg-blue-50">
                Fix this: {action.label} <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : (
              <Link href={action.href} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 text-xs font-bold text-blue-800 hover:bg-blue-50">
                Fix this: {action.label} <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </span>
        )}
      </div>
    </li>
  );
}

/** The full check: summary, rated facts by section, risks, support routes and questions. */
export function CheckReport({ check }: { check: SavedBusinessCheck }) {
  const counts = { red: 0, amber: 0, green: 0 };
  for (const fact of check.facts) if (fact.rating in counts) counts[fact.rating as keyof typeof counts] += 1;
  const factLabel = new Map(check.facts.map((f) => [f.id, f.label]));
  const checkedOn = new Date(check.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const adviser = check.audience === "adviser";

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-[#071a3a]">{check.companyName}</span>
          <span className="text-muted-foreground">· {check.companyNumber} · checked {checkedOn}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Ratings">
          {counts.red > 0 && <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${RATING.red.className}`}>{counts.red} risk{counts.red === 1 ? "" : "s"}</span>}
          {counts.amber > 0 && <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${RATING.amber.className}`}>{counts.amber} to check</span>}
          {counts.green > 0 && <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${RATING.green.className}`}>{counts.green} good</span>}
        </div>
        {check.analysis?.summary && <p className="mt-3 text-[15px] leading-relaxed text-[#071a3a]">{check.analysis.summary}</p>}
      </section>

      {check.analysis && check.analysis.risks.length > 0 && (
        <section aria-labelledby="bc-risks" className="print-avoid-break rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <h2 id="bc-risks" className="flex items-center gap-2 text-lg font-bold text-[#071a3a]">
            <ShieldAlert className="h-5 w-5 text-rose-600" aria-hidden="true" /> {adviser ? "Risks to explore" : "What could hold you back"}
          </h2>
          <ul className="mt-2 divide-y">
            {check.analysis.risks.map((risk) => (
              <li key={risk.title} className="py-2.5">
                <p className="font-semibold text-[#071a3a]">{risk.title}</p>
                <p className="text-sm text-muted-foreground">{risk.detail}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Based on: {risk.factIds.map((id) => factLabel.get(id)).filter(Boolean).join(", ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {SECTIONS.map((section) => {
        const facts = check.facts.filter((f) => f.section === section.id);
        if (facts.length === 0) return null;
        return (
          <section key={section.id} aria-labelledby={`bc-${section.id}`} className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 id={`bc-${section.id}`} className="text-lg font-bold text-[#071a3a]">{section.title}</h2>
            <ul className="mt-1 divide-y">{facts.map((fact) => <FactRow key={fact.id} fact={fact} companyNumber={check.companyNumber} ownCheck={!adviser} />)}</ul>
          </section>
        );
      })}

      {check.analysis && (check.analysis.supportRoutes.length > 0 || check.analysis.questions.length > 0) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {check.analysis.supportRoutes.length > 0 && (
            <section aria-labelledby="bc-support" className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
              <h2 id="bc-support" className="flex items-center gap-2 text-lg font-bold text-[#071a3a]">
                <Lightbulb className="h-5 w-5 text-amber-500" aria-hidden="true" /> Support beyond grants
              </h2>
              <ul className="mt-2 space-y-2.5">
                {check.analysis.supportRoutes.map((route) => (
                  <li key={route.title}>
                    <p className="font-semibold text-[#071a3a]">{route.title}</p>
                    <p className="text-sm text-muted-foreground">{route.detail}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {check.analysis.questions.length > 0 && (
            <section aria-labelledby="bc-questions" className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
              <h2 id="bc-questions" className="flex items-center gap-2 text-lg font-bold text-[#071a3a]">
                <MessageCircleQuestion className="h-5 w-5 text-blue-600" aria-hidden="true" /> {adviser ? "Questions to ask the founder" : "Questions a funder may ask you"}
              </h2>
              <ol className="mt-2 list-decimal space-y-2 pl-5">
                {check.analysis.questions.map((q) => (
                  <li key={q.question} className="text-sm text-[#071a3a]">{q.question}</li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}

      {check.gaps.length > 0 && (
        <section aria-labelledby="bc-gaps" className="rounded-2xl border border-dashed bg-muted/30 p-4 text-sm">
          <h2 id="bc-gaps" className="flex items-center gap-2 font-semibold text-[#071a3a]">
            <CircleHelp className="h-4 w-4" aria-hidden="true" /> Not covered in this check
          </h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted-foreground">
            {check.gaps.map((gap) => <li key={gap}>{gap}</li>)}
          </ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Built from public records (the Companies House register, filed accounts and UKRI’s Gateway to Research) on {checkedOn}. Ratings are a guide to what funders look at, not a decision;
        check the records before relying on them.
      </p>
    </div>
  );
}
