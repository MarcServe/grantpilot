import type { CheckSummary } from "@/lib/business-check/types";

/**
 * What a business's latest business check says about its finances, for flagging grants that
 * clash with it (match funding, payment in arrears, loans). Grants are flagged, never hidden.
 */

/** Checks older than this are not used: the accounts behind them are likely superseded. */
const MAX_AGE_DAYS = 400;

export function readCheckSummary(profile: Record<string, unknown> | null | undefined, now = Date.now()): CheckSummary | null {
  const raw = profile?.businessCheckSummary;
  if (!raw || typeof raw !== "object") return null;
  const summary = raw as Partial<CheckSummary>;
  if (typeof summary.checkedAt !== "string" || now - Date.parse(summary.checkedAt) > MAX_AGE_DAYS * 86_400_000) return null;
  return {
    checkedAt: summary.checkedAt,
    companyNumber: String(summary.companyNumber ?? ""),
    netLiabilities: Boolean(summary.netLiabilities),
    lowCash: Boolean(summary.lowCash),
    overdueFilings: Boolean(summary.overdueFilings),
    outstandingCharges: Number(summary.outstandingCharges ?? 0) || 0,
    hasPastGrants: Boolean(summary.hasPastGrants),
    accountsPeriodEnd: typeof summary.accountsPeriodEnd === "string" ? summary.accountsPeriodEnd : null,
  };
}

/** A plain description of the strain the accounts show, or null when there is none. */
export function accountsStrain(summary: CheckSummary | null): string | null {
  if (!summary) return null;
  if (summary.netLiabilities && summary.lowCash) return "net liabilities and little cash";
  if (summary.netLiabilities) return "net liabilities";
  if (summary.lowCash) return "little cash against what's due within a year";
  return null;
}

/** "your accounts to 31 December 2025" or "your latest filed accounts". */
export function accountsLabel(summary: CheckSummary): string {
  if (!summary.accountsPeriodEnd) return "your latest filed accounts";
  const date = new Date(`${summary.accountsPeriodEnd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `your accounts to ${date}`;
}
