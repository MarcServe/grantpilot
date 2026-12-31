/**
 * "One and done" (Short on time): after someone adds their website once, we find their best
 * grants, check each one, draft the application answers, and email them the funder's own link
 * to start with, plus a pointer to the Grant Question Assistant.
 *
 * Everything here is pure so it can be tested; the database and AI work is in
 * lib/one-and-done-server.ts and the background job in inngest/one-and-done.ts.
 */

import type { FitChecks } from "@/lib/fit-checks";

/** At most this many grants are prepared in one run: the "Top 3". */
export const ONE_AND_DONE_MAX = 3;

/** Business DNA completion from which the Grant Question Assistant gives good answers. */
export const ASSISTANT_READY_COMPLETION = 60;

/** How many of the picks to prepare, given the plan's remaining application preps this month. */
export function preparationCount(picks: number, remainingPreps: number): number {
  const allowance = Number.isFinite(remainingPreps) ? Math.max(0, Math.floor(remainingPreps)) : ONE_AND_DONE_MAX;
  return Math.max(0, Math.min(picks, ONE_AND_DONE_MAX, allowance));
}

/**
 * Sent with each standard question. The drafting prompt already forbids invented costs, but a
 * real run still produced "Software Development (£40,000)" and "at least 15%", so each question
 * repeats it.
 */
export const NO_INVENTED_FIGURES =
  "Use only facts from the Business DNA and the grant's details. Never invent costs, amounts, percentages, targets, dates, partners or results: write [TO CONFIRM: what's needed] instead, for example [TO CONFIRM: software development cost]. Describe the project as proposed, not as done.";

/** Used when a grant's published questions haven't been read yet: what almost every UK grant form asks. */
export const STANDARD_GRANT_QUESTIONS: Array<{ question: string; wordLimit?: number; guidance?: string }> = [
  { question: "Describe your business and the project you want funding for.", wordLimit: 300 },
  { question: "What problem or need does the project address, and how do you know it exists?", wordLimit: 250 },
  { question: "What will the funding pay for, and roughly how much will each part cost?", wordLimit: 250 },
  { question: "What outcomes and impact will the project deliver, and how will you measure them?", wordLimit: 250 },
  { question: "Why is your team able to deliver this project?", wordLimit: 200 },
];

/** At most this many questions are drafted per grant, to keep each run quick and affordable. */
export const MAX_QUESTIONS_PER_GRANT = 6;

export function questionsToDraft(published: Array<{ question: string; wordLimit?: number }>): Array<{ question: string; wordLimit?: number; guidance?: string }> {
  const usable = published.filter((q) => q.question.trim().length > 0);
  const chosen = usable.length > 0 ? usable : STANDARD_GRANT_QUESTIONS;
  return chosen.slice(0, MAX_QUESTIONS_PER_GRANT).map((q) => ({ ...q, guidance: NO_INVENTED_FIGURES }));
}

export type ReadyGrant = {
  grantId: string;
  grantName: string;
  funder: string;
  deadline: string | null;
  fitChecks: Pick<FitChecks, "company" | "funding" | "terms" | "metCount"> | null;
  /** True when draft answers were saved for this grant. */
  drafted: boolean;
  /** The funder's own page or application form; null when we have no link we trust. */
  directUrl: string | null;
};

export type ReadyEmailInput = {
  appUrl: string;
  businessName: string | null;
  grants: ReadyGrant[];
  /** Matches found but not drafted because the plan's preps ran out. */
  notDraftedForPlan: number;
  /** Business DNA completion, 0 to 100. */
  completion: number;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

const CHECK_NAMES = { company: "Company", funding: "Funding", terms: "Terms" } as const;
const CHECK_MARK = { met: "✓", check: "?", fail: "✗" } as Record<string, string>;

function formatDeadline(deadline: string | null): string {
  if (!deadline) return "Open all year";
  const date = new Date(deadline);
  return Number.isNaN(date.getTime()) ? "Check the deadline" : `Closes ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
}

function checkLines(fit: ReadyGrant["fitChecks"]): string[] {
  if (!fit) return [];
  return (Object.keys(CHECK_NAMES) as Array<keyof typeof CHECK_NAMES>).map((key) => `${CHECK_MARK[fit[key].status] ?? "?"} ${CHECK_NAMES[key]}: ${fit[key].reason}`);
}

/** The "your applications are ready" email: per grant, the checks, the drafts and the funder's link. */
export function oneAndDoneEmail(input: ReadyEmailInput): { subject: string; html: string; text: string } {
  const base = input.appUrl.trim().replace(/\/+$/, "");
  const drafted = input.grants.filter((g) => g.drafted).length;
  const who = input.businessName?.trim() || "your business";
  const subject =
    input.grants.length === 0
      ? "We've checked open funding for your business"
      : drafted > 0
        ? `${drafted} grant application${drafted === 1 ? "" : "s"} prepared for ${who}`
        : `Your top ${input.grants.length} grant match${input.grants.length === 1 ? "" : "es"} for ${who}`;
  const assistantReady = input.completion >= ASSISTANT_READY_COMPLETION;

  const intro =
    input.grants.length === 0
      ? "We read your website and checked every open UK funding option. None fits well enough to prepare today; we'll email you when one does."
      : drafted > 0
        ? "We read your website, found the funding that fits, checked each one, and drafted your application answers. Here's what's ready."
        : "We read your website, found the funding that fits, and checked each one. Here's where to start.";

  const blocks = input.grants.map((g) => {
    const page = `${base}/grants/${encodeURIComponent(g.grantId)}`;
    const assistant = `${base}/grant-assistant?grantId=${encodeURIComponent(g.grantId)}`;
    const start = g.directUrl ?? page;
    const checks = checkLines(g.fitChecks);
    return {
      text: [
        `${g.grantName} (${g.funder})`,
        formatDeadline(g.deadline),
        g.fitChecks ? `${g.fitChecks.metCount} of 3 checks met` : null,
        ...checks.map((line) => `  ${line}`),
        g.drafted ? `Your draft answers: ${base}/data-vault` : null,
        `Start your application: ${start}`,
        `Questions on the form? ${assistant}`,
      ]
        .filter(Boolean)
        .join("\n"),
      html: `<div style="border:1px solid #d8e2f2;border-radius:12px;padding:16px;margin:0 0 14px">
<p style="margin:0;font-weight:bold;font-size:16px">${escapeHtml(g.grantName)}</p>
<p style="margin:2px 0 8px;color:#51627d;font-size:13px">${escapeHtml(g.funder)} · ${escapeHtml(formatDeadline(g.deadline))}${g.fitChecks ? ` · ${g.fitChecks.metCount} of 3 checks met` : ""}</p>
${checks.length ? `<ul style="margin:0 0 10px;padding-left:18px;font-size:13px;color:#243a5a">${checks.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
${g.drafted ? `<p style="margin:0 0 10px;font-size:14px">✓ <strong>Draft answers ready.</strong> <a href="${escapeHtml(`${base}/data-vault`)}" style="color:#2167e8">Review them in your Data Vault</a></p>` : ""}
<p style="margin:0"><a href="${escapeHtml(start)}" style="display:inline-block;background:#2167e8;color:#fff;text-decoration:none;font-weight:bold;padding:10px 16px;border-radius:8px">${g.directUrl ? "Start on the funder's site" : "Open the grant"}</a>
<a href="${escapeHtml(assistant)}" style="margin-left:10px;color:#2167e8;font-size:14px">Ask about this grant</a></p>
</div>`,
    };
  });

  const planNote =
    input.notDraftedForPlan > 0
      ? `Your plan's application preps for this month are used up, so ${input.notDraftedForPlan} more match${input.notDraftedForPlan === 1 ? " wasn't" : "es weren't"} drafted. Upgrade to prepare more: ${base}/billing`
      : null;
  const assistantNote = assistantReady
    ? `Your Business DNA is complete enough for the Grant Question Assistant. Paste any question from a grant form and it drafts the answer from your Business DNA: ${base}/grant-assistant`
    : `Your Business DNA is ${Math.round(input.completion)}% complete. Add a few more details and the Grant Question Assistant can answer any grant form question for you: ${base}/profile`;

  const text = [intro, ...blocks.map((b) => b.text), planNote, assistantNote, "Nothing is sent to a funder until you choose to apply."].filter(Boolean).join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#071a3a;max-width:600px">
<p>${escapeHtml(intro)}</p>
${blocks.map((b) => b.html).join("\n")}
${planNote ? `<p style="font-size:14px;color:#7a4a00;background:#fff7e6;border-radius:8px;padding:10px 12px">${escapeHtml(planNote.replace(/: https?:\/\/\S+$/, "."))} <a href="${escapeHtml(`${base}/billing`)}" style="color:#2167e8">See plans</a></p>` : ""}
<p style="font-size:14px;background:#eef5ff;border-radius:8px;padding:10px 12px">${
    assistantReady
      ? `<strong>Got a question on a form?</strong> Paste it into the <a href="${escapeHtml(`${base}/grant-assistant`)}" style="color:#2167e8">Grant Question Assistant</a> and it drafts the answer from your Business DNA.`
      : `Your Business DNA is ${Math.round(input.completion)}% complete. <a href="${escapeHtml(`${base}/profile`)}" style="color:#2167e8">Add a few more details</a> and the Grant Question Assistant can answer any grant form question for you.`
  }</p>
<p style="color:#51627d;font-size:13px">Nothing is sent to a funder until you choose to apply.</p>
</div>`;
  return { subject, html, text };
}
