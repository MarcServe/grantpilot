import type { AccountsFigures, Filing } from "@/lib/business-check/types";

/**
 * Reads the figures a funder looks at from a company's latest filed accounts. Most small UK
 * companies file accounts as inline XBRL: every number on the balance sheet carries a standard
 * tag (core:NetAssetsLiabilities, core:CashBankOnHand ...) and a context saying which date it is for.
 */

type Context = { id: string; date: string | null; dimensions: string[] };

function contexts(xhtml: string): Map<string, Context> {
  const map = new Map<string, Context>();
  for (const match of xhtml.matchAll(/<xbrli:context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/g)) {
    const body = match[2];
    const date = body.match(/<xbrli:instant>\s*([\d-]+)/)?.[1] ?? body.match(/<xbrli:endDate>\s*([\d-]+)/)?.[1] ?? null;
    const dimensions = [...body.matchAll(/<xbrldi:explicitMember[^>]*>([^<]+)</g)].map((m) => m[1].trim());
    map.set(match[1], { id: match[1], date, dimensions });
  }
  return map;
}

type TaggedNumber = { name: string; context: Context; value: number };

function taggedNumbers(xhtml: string): TaggedNumber[] {
  const byId = contexts(xhtml);
  const out: TaggedNumber[] = [];
  for (const match of xhtml.matchAll(/<ix:nonFraction\b([^>]*)>([\s\S]*?)<\/ix:nonFraction>/gi)) {
    const attrs = match[1];
    const name = attrs.match(/\bname="([^"]+)"/)?.[1];
    const contextRef = attrs.match(/\bcontextRef="([^"]+)"/)?.[1];
    const context = contextRef ? byId.get(contextRef) : undefined;
    if (!name || !context) continue;
    const raw = match[2].replace(/<[^>]+>/g, "").replace(/[,\s£]/g, "").replace(/^\((.*)\)$/, "$1");
    if (!/^-?\d+(\.\d+)?$/.test(raw)) {
      if (/^[-–—]?$/.test(raw)) out.push({ name, context, value: 0 });
      continue;
    }
    const local = name.replace(/^[a-z-]+:/i, "");
    // Some filing software marks a headcount of 5 as scale -2 (0.05); a headcount is never a fraction.
    const declaredScale = Number(attrs.match(/\bscale="(-?\d+)"/)?.[1] ?? 0);
    const scale = /AverageNumberEmployees/i.test(local) && declaredScale < 0 ? 0 : declaredScale;
    const sign = /\bsign="-"/.test(attrs) ? -1 : 1;
    out.push({ name: local, context, value: sign * Number(raw) * 10 ** scale });
  }
  return out;
}

function nonNumeric(xhtml: string, local: string): string | null {
  const match = xhtml.match(new RegExp(`<ix:nonNumeric\\b[^>]*name="[a-z-]+:${local}"[^>]*>([\\s\\S]*?)</ix:nonNumeric>`, "i"));
  return match ? match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || null : null;
}

/** The value of a tag at a date with no dimensions, or with only the given dimension member. */
function pick(numbers: TaggedNumber[], name: string, date: string | null, member?: RegExp): number | null {
  if (!date) return null;
  const candidates = numbers.filter(
    (n) => n.name === name && n.context.date === date && (member ? n.context.dimensions.some((d) => member.test(d)) : n.context.dimensions.length === 0),
  );
  return candidates.length ? candidates[0].value : null;
}

/** Figures from an inline-XBRL accounts document, or null when it carries no tagged balance sheet. */
export function parseAccounts(xhtml: string, sourceUrl: string): AccountsFigures | null {
  const numbers = taggedNumbers(xhtml);
  if (numbers.length === 0) return null;
  const dates = [...new Set(numbers.map((n) => n.context.date).filter((d): d is string => Boolean(d)))].sort().reverse();
  const balanceDate = nonNumeric(xhtml, "BalanceSheetDate");
  const periodEnd = dates.find((d) => balanceDate && new Date(`${balanceDate} UTC`).toISOString().slice(0, 10) === d) ?? dates[0];
  const priorPeriodEnd = dates.find((d) => d < periodEnd && numbers.some((n) => n.context.date === d && n.name === "NetAssetsLiabilities")) ?? null;
  const current = /CurrentFinancialInstruments|WithinOneYear/i;
  const netAssets = pick(numbers, "NetAssetsLiabilities", periodEnd) ?? pick(numbers, "Equity", periodEnd);
  return {
    periodEnd,
    priorPeriodEnd,
    netAssets,
    priorNetAssets: pick(numbers, "NetAssetsLiabilities", priorPeriodEnd) ?? pick(numbers, "Equity", priorPeriodEnd),
    cash: pick(numbers, "CashBankOnHand", periodEnd) ?? pick(numbers, "CashBankInHand", periodEnd),
    priorCash: pick(numbers, "CashBankOnHand", priorPeriodEnd) ?? pick(numbers, "CashBankInHand", priorPeriodEnd),
    currentAssets: pick(numbers, "CurrentAssets", periodEnd),
    currentLiabilities: pick(numbers, "Creditors", periodEnd, current),
    netCurrentAssets: pick(numbers, "NetCurrentAssetsLiabilities", periodEnd),
    employees: pick(numbers, "AverageNumberEmployeesDuringPeriod", periodEnd),
    turnover: pick(numbers, "TurnoverRevenue", periodEnd),
    accountsType: nonNumeric(xhtml, "AccountsType"),
    sourceUrl,
  };
}

/** The newest accounts filing (type AA) that Companies House offers as an XBRL document. */
export function latestAccountsFiling(filings: Filing[]): Filing | null {
  return filings.find((filing) => /^AA$/i.test(filing.type) && filing.accountsXhtmlUrl) ?? null;
}

/** The newest accounts filing of any kind, to say plainly when only a paper or PDF copy exists. */
export function latestAccountsAnyFormat(filings: Filing[]): Filing | null {
  return filings.find((filing) => /^AA$/i.test(filing.type)) ?? null;
}
