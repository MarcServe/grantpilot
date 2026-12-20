import { CIRCUMSTANCES, type Circumstance } from "@/lib/blocker-counts";

/**
 * Reads a visitor's own description of what makes funding hard ("poor credit, trading 6 years")
 * into the circumstances the blocker pages count. Plain rules, no AI, so it is free and instant.
 */

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** Years of trading the text states, or null. "6 years", "six years old", "18 months". */
export function statedTradingYears(text: string): number | null {
  const match = text
    .toLowerCase()
    .match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*\+?\s*(years?|yrs?|months?)\b(?![^.]{0,20}\bago\b)/);
  if (!match) return null;
  const value = Number.isFinite(Number(match[1])) ? Number(match[1]) : WORD_NUMBERS[match[1]];
  if (!value) return null;
  return /^m/.test(match[2]) ? value / 12 : value;
}

export function detectCircumstances(text: string): Circumstance[] {
  const lower = text.toLowerCase();
  const found = new Set<Circumstance>();
  if (/\b(poor|bad|low|damaged|adverse|no) credit\b|\bccjs?\b|county court|\bdefaults?\b|\bcredit (score|history|rating|file)\b|\bivas?\b|\bbankrupt|\bdebt management\b/.test(lower)) {
    found.add("poor_credit");
  }
  if (/\bmatch(ed)? funding\b|\bco-?funding\b|\bown (money|contribution)\b|\bno (savings|cash|deposit)\b|\bcan'?t (put|contribute)\b/.test(lower)) {
    found.add("no_match_funding");
  }
  if (/\b(rejected|refused|declined|turned down|unsuccessful|was not successful|failed application)\b/.test(lower)) {
    found.add("previous_rejection");
  }
  const years = statedTradingYears(lower);
  if (years != null && /\btrad|\bestablished|\brunning|\bin business|\bincorporated|\bold\b|\bstarted/.test(lower)) {
    found.add(years < 2 ? "new_company" : "established_company");
  } else if (/\b(start-?up|just started|new business|newly (formed|established)|pre-?revenue|not (yet )?trading)\b/.test(lower)) {
    found.add("new_company");
  }
  // Keep the order the pages use.
  return CIRCUMSTANCES.map(({ id }) => id).filter((id) => found.has(id));
}

/** What to check before applying, for each circumstance. Shown as the eligibility checklist. */
export const CHECKLIST: Record<Circumstance, string> = {
  poor_credit: "Check whether each option runs a credit check. Grants usually don't; loans do.",
  new_company: "Confirm the minimum trading period, if the funder sets one.",
  established_company: "Confirm there's no maximum company age (some schemes are only for young firms).",
  no_match_funding: "Confirm how much, if anything, you must put in yourself.",
  previous_rejection: "Get the feedback from the earlier application and fix what it flagged.",
};

export const ALWAYS_CHECK = "Gather supporting evidence: accounts, bank statements and a short plan for the money.";

export function checklistFor(circumstances: Circumstance[]): string[] {
  return [...circumstances.map((id) => CHECKLIST[id]), ALWAYS_CHECK];
}
