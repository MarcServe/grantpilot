import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronDown, CircleHelp, Info, MinusCircle, UserRoundPen, XCircle } from "lucide-react";
import { FitAnswerButtons } from "@/components/grants/fit-answer-buttons";
import { FitMatrixExport, type FitMatrixRow } from "@/components/grants/fit-matrix-export";
import { FitProofTick } from "@/components/grants/fit-proof-tick";
import { FIT_AREA_GROUPS, profileHref, proofKey, type AreaStatus, type FitArea, type FitAreaGroup, type FitAreasResult, type FitDecision } from "@/lib/fit-areas";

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

/** How a question in an area is put: about the business, about the spending, or about a condition. */
function wordingFor(area?: string): "us" | "fits" | "can" | "confirm" {
  if (area === "G12") return "confirm";
  if (area === "G04") return "fits";
  if (area === "G06" || area === "G07" || area === "G09") return "can";
  return "us";
}
const QUESTION_LEAD = { us: "Is this true for your business? ", fits: "Does what you want funding for fit this? ", can: "Can you meet this? ", confirm: "When the funder replies: " } as const;

const STATUS_WORD: Record<AreaStatus, string> = { pass: "PASS", unknown: "UNKNOWN", fail: "FAIL", na: "N/A" };

/** One row per check, laid out like a funding fit matrix, for the spreadsheet export. */
function matrixRows(result: FitAreasResult): FitMatrixRow[] {
  return result.areas.flatMap((area) => {
    const base = {
      areaId: area.id,
      area: area.name,
      group: FIT_AREA_GROUPS[area.group],
      areaStatus: STATUS_WORD[area.status],
      proofNeeded: area.proof,
      proofHeld: area.proofHeld ? "Yes" : "No",
      nextAction: area.action?.text ?? "",
    };
    const items = area.items.length ? area.items : [{ label: "No checks held", status: area.status, how: "none" as const }];
    return items.map((item) => ({
      ...base,
      // A question only reads as the check while it is still open or was answered.
      check: "question" in item && item.question && (item.status === "unknown" || ("answered" in item && item.answered)) ? item.question : item.label,
      checkStatus: "info" in item && item.info ? "INFO" : `${STATUS_WORD[item.status]}${"answered" in item && item.answered ? " (your answer)" : ""}`,
      funderWording: "rule" in item ? item.rule ?? "" : "",
    }));
  });
}

function AreaTile({ area, grantId }: { area: FitArea; grantId: string }) {
  const style = STATUS[area.status];
  const live = area.items.filter((item) => item.status !== "na" && !item.info);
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
              {area.items
                // A note from the funder's page with neither a quote nor a label has nothing to show.
                .filter((item) => !item.info || Boolean(item.rule?.trim() || item.label?.trim()))
                .map((item, index) => {
                const itemStyle = item.info
                  ? { word: "From the funder's page", icon: "text-[#2167e8]", Icon: Info, tile: "" }
                  : STATUS[item.status];
                return (
                  <li key={`${item.label}-${index}`} className="flex items-start gap-1.5 text-sm text-[#243a5a]">
                    <itemStyle.Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${itemStyle.icon}`} aria-hidden="true" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="sr-only">{itemStyle.word}: </span>
                      {item.info || (item.how === "answer" && item.rule)
                        ? item.rule?.trim() || item.label
                        : item.how === "answer" && item.question && (item.status === "unknown" || item.answered)
                          ? item.question
                          : item.label}
                      {!item.info && item.how !== "answer" && item.rule && (
                        <span className="mt-0.5 block text-xs italic text-[#51627d]">Funder: &ldquo;{item.rule}&rdquo;</span>
                      )}
                      {item.answered && (
                        <span className="ml-1 text-xs font-semibold text-[#51627d]">
                          {item.answeredOn ? `(your answer on ${item.answeredOn})` : "(your answer)"}
                        </span>
                      )}
                      {item.fromProfile && (
                        <span className="ml-1 text-xs font-semibold text-[#51627d]">(from your Business DNA: {item.fromProfile})</span>
                      )}
                      {item.how === "answer" && item.key && (item.status === "unknown" || item.answered) && (
                        <FitAnswerButtons grantId={grantId} itemKey={item.key} text={item.rule ?? item.question ?? item.label} exclusion={item.exclusion} answered={item.answered && !item.answeredOn} wording={wordingFor(area.id)} suggestion={item.suggestion} />
                      )}
                      {item.how === "profile" && item.status === "unknown" && (
                        <Link href={profileHref(item.profileStep, item.profileField, grantId)} className="mt-1 flex min-h-11 w-fit items-center gap-1 text-xs font-bold text-[#2167e8] hover:underline">
                          <UserRoundPen className="h-3.5 w-3.5" aria-hidden="true" /> Add this to your Business DNA
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {area.status !== "na" && (
            <div className="mt-2 border-t border-black/5 pt-2 text-xs text-[#243a5a]">
              <span className="font-semibold text-[#071a3a]">Proof to have ready:</span> {area.proof}
              <FitProofTick grantId={grantId} itemKey={proofKey(area.id)} held={area.proofHeld} proof={area.proof} />
            </div>
          )}
          {area.action && area.action.how === "none" && area.status !== "fail" && !area.items.some((item) => item.label === area.action?.text) && <p className="mt-2 text-xs font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{area.action.text}</p>}
        </div>
      </details>
    </li>
  );
}

/**
 * The twelve fit areas for one grant: the decision and what to do next first, then one tile
 * per area. The individual checks sit inside each tile so the page stays short.
 */
export function FitAreaGrid({ result, grantId, grantName, sourceUrl = null }: { result: FitAreasResult; grantId: string; grantName: string; sourceUrl?: string | null }) {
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
        <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#51627d]">
          {counts.map((entry) => {
            const style = STATUS[entry.status];
            return (
              <span key={entry.status} className="inline-flex items-center gap-1">
                <style.Icon className={`h-3.5 w-3.5 ${style.icon}`} aria-hidden="true" /> {entry.text}
              </span>
            );
          })}
        </span>
        {result.profileGaps > 0 && (
          <Link
            href={(() => {
              const gap = result.areas.flatMap((area) => area.items).find((item) => item.how === "profile" && item.status === "unknown");
              return profileHref(gap?.profileStep, gap?.profileField, grantId);
            })()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#2167e8] bg-white px-3 text-sm font-bold text-[#2167e8] hover:bg-[#f4f8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8]"
          >
            <UserRoundPen className="h-4 w-4" aria-hidden="true" /> Complete profile
          </Link>
        )}
        <FitMatrixExport grantName={grantName} decision={decision.label} sourceUrl={sourceUrl} rows={matrixRows(result)} />
      </div>
      <p className="mt-1.5 text-sm text-[#243a5a]">{result.decisionReason}</p>
      {(() => {
        const applicable = result.areas.filter((area) => area.status !== "na");
        const held = applicable.filter((area) => area.proofHeld).length;
        return (
          <p className="mt-1 text-xs text-[#51627d]">
            Proof ready for {held} of {applicable.length} areas. Tick &ldquo;I have this&rdquo; in each area as you gather it.
          </p>
        );
      })()}
      {(result.toAnswer > 0 || result.profileGaps > 0) && (
        <p className="mt-1 text-sm text-[#51627d]">
          <CircleHelp className="mr-1 inline h-4 w-4 align-[-3px] text-amber-600" aria-hidden="true" />
          Yellow means we could not confirm it from the listing.{" "}
          {result.toAnswer > 0 && `Answer ${result.toAnswer === 1 ? "the question" : `the ${result.toAnswer} questions`} below`}
          {result.toAnswer > 0 && result.profileGaps > 0 && ", and "}
          {result.profileGaps > 0 && `${result.toAnswer > 0 ? "complete" : "Complete"} your profile for the ${result.profileGaps === 1 ? "one" : result.profileGaps} we need more detail on`}
          . Each answer turns a yellow check green, or tells you to stop.
        </p>
      )}

      {result.nextActions.length > 0 && (
        <div className="mt-3 rounded-xl bg-[#f4f8ff] p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#2167e8]">Do next</h3>
          <ol className="mt-1.5 space-y-2.5">
            {result.nextActions.map((action) => (
              <li key={`${action.how}-${action.key ?? action.text}`} className="flex items-start gap-1.5 text-sm font-medium text-[#071a3a]">
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#2167e8]" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {action.how === "answer" && !action.text.startsWith("Stops here") && (
                    <span className="font-normal text-[#51627d]">{action.exclusion ? "The funder excludes: " : QUESTION_LEAD[wordingFor(action.area)]}</span>
                  )}
                  {action.text}
                  {action.how === "answer" && action.key && (
                    <FitAnswerButtons grantId={grantId} itemKey={action.key} text={action.text} exclusion={action.exclusion} answered={action.text.startsWith("Stops here")} wording={wordingFor(action.area)} />
                  )}
                  {action.how === "profile" && (
                    <Link href={profileHref(action.profileStep, action.profileField, grantId)} className="mt-1 flex min-h-11 w-fit items-center gap-1 text-xs font-bold text-[#2167e8] hover:underline">
                      <UserRoundPen className="h-3.5 w-3.5" aria-hidden="true" /> Open my Business DNA
                    </Link>
                  )}
                </span>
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
                <AreaTile key={area.id} area={area} grantId={grantId} />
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
