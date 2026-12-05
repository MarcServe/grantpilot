import { ArrowRight, CheckCircle2, ChevronDown, CircleHelp, MinusCircle, XCircle } from "lucide-react";
import { FIT_AREA_GROUPS, type AreaStatus, type FitArea, type FitAreaGroup, type FitAreasResult, type FitDecision } from "@/lib/fit-areas";

const STATUS: Record<AreaStatus, { word: string; tile: string; icon: string; Icon: typeof CheckCircle2 }> = {
  pass: { word: "Met", tile: "border-emerald-300 bg-emerald-50/70", icon: "text-emerald-600", Icon: CheckCircle2 },
  unknown: { word: "To check", tile: "border-amber-300 bg-amber-50", icon: "text-amber-600", Icon: CircleHelp },
  fail: { word: "Fails", tile: "border-red-300 bg-red-50", icon: "text-red-600", Icon: XCircle },
  na: { word: "Not applicable", tile: "border-slate-200 bg-slate-50 text-slate-500", icon: "text-slate-400", Icon: MinusCircle },
};

const DECISION: Record<FitDecision, { label: string; pill: string }> = {
  stop: { label: "Stop", pill: "bg-red-600 text-white" },
  check: { label: "Check first", pill: "border border-amber-400 bg-amber-100 text-amber-950" },
  ready: { label: "Ready to apply", pill: "bg-emerald-700 text-white" },
  confirmed: { label: "Confirmed by funder", pill: "bg-blue-600 text-white" },
};

function AreaTile({ area }: { area: FitArea }) {
  const style = STATUS[area.status];
  const live = area.items.filter((item) => item.status !== "na");
  const met = live.filter((item) => item.status === "pass").length;
  const summary = area.status === "na" ? style.word : live.length === 0 ? style.word : `${met} of ${live.length} met`;
  const head = (
    <>
      <style.Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.icon}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold leading-snug text-[#071a3a]">{area.name}</span>
        <span className="block text-xs text-[#51627d]">
          <span className="sr-only">{style.word}. </span>
          {summary}
        </span>
      </span>
    </>
  );
  // An area with nothing to show is a plain tile: no control that opens onto nothing.
  if (area.items.length === 0 && !area.action) {
    return <li className={`flex items-start gap-2 rounded-xl border p-3 ${style.tile}`}>{head}</li>;
  }
  return (
    <li className={`rounded-xl border ${style.tile}`}>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 rounded-xl p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8] [&::-webkit-details-marker]:hidden">
          {head}
          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[#51627d] transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <div className="border-t border-black/5 px-3 pb-3 pt-2">
          {area.items.length > 0 && (
            <ul className="space-y-1.5">
              {area.items.map((item, index) => {
                const itemStyle = STATUS[item.status];
                return (
                  <li key={`${item.label}-${index}`} className="flex items-start gap-1.5 text-sm text-[#243a5a]">
                    <itemStyle.Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${itemStyle.icon}`} aria-hidden="true" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="sr-only">{itemStyle.word}: </span>
                      {item.rule ?? item.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {area.action && <p className="mt-2 text-xs font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{area.action}</p>}
        </div>
      </details>
    </li>
  );
}

/**
 * The twelve fit areas for one grant: the decision and what to do next first, then one tile
 * per area. The individual checks sit inside each tile so the page stays short.
 */
export function FitAreaGrid({ result }: { result: FitAreasResult }) {
  const decision = DECISION[result.decision];
  const groups = (Object.keys(FIT_AREA_GROUPS) as FitAreaGroup[]).map((group) => ({
    group,
    title: FIT_AREA_GROUPS[group],
    areas: result.areas.filter((area) => area.group === group),
  }));
  const counts = [
    { status: "pass" as const, text: `${result.counts.pass} met` },
    { status: "unknown" as const, text: `${result.counts.unknown} to check` },
    { status: "fail" as const, text: `${result.counts.fail} ${result.counts.fail === 1 ? "fails" : "fail"}` },
  ].filter((entry) => result.counts[entry.status] > 0);

  return (
    <section aria-labelledby="fit-areas-title" className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="fit-areas-title" className="text-lg font-bold tracking-tight text-[#071a3a]">
          Your fit, area by area
        </h2>
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${decision.pill}`}>{decision.label}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#51627d]">
          {counts.map((entry) => {
            const style = STATUS[entry.status];
            return (
              <span key={entry.status} className="inline-flex items-center gap-1">
                <style.Icon className={`h-3.5 w-3.5 ${style.icon}`} aria-hidden="true" /> {entry.text}
              </span>
            );
          })}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-[#243a5a]">{result.decisionReason}</p>

      {result.nextActions.length > 0 && (
        <div className="mt-3 rounded-xl bg-[#f4f8ff] p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#2167e8]">Do next</h3>
          <ol className="mt-1.5 space-y-1">
            {result.nextActions.map((action) => (
              <li key={action} className="flex items-start gap-1.5 text-sm font-medium text-[#071a3a]">
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#2167e8]" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{action}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {groups.map(({ group, title, areas }) => (
          <div key={group} className="min-w-0">
            <h3 className="text-sm font-bold text-[#071a3a]">{title}</h3>
            <ul className="mt-2 space-y-2">
              {areas.map((area) => (
                <AreaTile key={area.id} area={area} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-[#51627d]">
        Screening from the funder&apos;s listing and your Business DNA. It is not confirmed eligibility: only the funder can confirm that.
      </p>
    </section>
  );
}
