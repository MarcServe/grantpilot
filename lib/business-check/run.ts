import { fetchCompanyRecord, normaliseCompanyNumber } from "@/lib/company-record";
import { fetchDocument, fetchRegisterPages } from "@/lib/business-check/companies-house";
import { latestAccountsAnyFormat, latestAccountsFiling, parseAccounts } from "@/lib/business-check/accounts";
import { buildFacts, summarise } from "@/lib/business-check/rules";
import { analyseFacts } from "@/lib/business-check/analyse";
import type { BusinessCheckResult, CheckAudience } from "@/lib/business-check/types";

export class BusinessCheckError extends Error {
  constructor(message: string, readonly code: "invalid_number" | "not_found") {
    super(message);
  }
}

/** Runs the whole check for one company number. Reads public records only; stores nothing. */
export async function runBusinessCheck(rawNumber: string, audience: CheckAudience, options: { analyse?: boolean } = {}): Promise<BusinessCheckResult> {
  const number = normaliseCompanyNumber(rawNumber);
  if (!number) throw new BusinessCheckError("That doesn't look like a Companies House number.", "invalid_number");
  const [company, register] = await Promise.all([fetchCompanyRecord(number), fetchRegisterPages(number)]);
  if (!company) throw new BusinessCheckError("Companies House has no company with that number.", "not_found");

  const filings = register.filings ?? [];
  const latest = latestAccountsFiling(filings);
  const anyFormat = latestAccountsAnyFormat(filings);
  let accounts = null;
  if (latest?.accountsXhtmlUrl) {
    const xhtml = await fetchDocument(latest.accountsXhtmlUrl);
    accounts = xhtml ? parseAccounts(xhtml, latest.accountsXhtmlUrl) : null;
  }
  const newerPaperAccounts = anyFormat && anyFormat !== latest ? anyFormat : null;
  const { facts, gaps } = buildFacts({
    company,
    register,
    accounts,
    accountsNotReadable: !accounts && anyFormat ? { description: anyFormat.description, date: anyFormat.date } : null,
  });
  if (accounts && newerPaperAccounts) {
    gaps.push(`Newer accounts (${newerPaperAccounts.description}) exist only as a scanned or PDF document, so the figures shown are from an earlier year.`);
  }
  gaps.push("Past public grants, patents and trademarks are not yet included in this check.");

  const checkedAt = new Date().toISOString();
  const analysis = options.analyse === false ? null : await analyseFacts(facts, audience, company.name);
  return {
    companyNumber: number,
    companyName: company.name,
    audience,
    checkedAt,
    facts,
    analysis,
    gaps,
    summary: summarise(facts, number, accounts?.periodEnd ?? null, checkedAt),
  };
}
