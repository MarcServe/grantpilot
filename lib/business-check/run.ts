import { fetchCompanyRecord, normaliseCompanyNumber } from "@/lib/company-record";
import { fetchDocument, fetchRegisterPages } from "@/lib/business-check/companies-house";
import { latestAccountsAnyFormat, latestAccountsFiling, parseAccounts } from "@/lib/business-check/accounts";
import { buildFacts, grantFacts, ipFacts, summarise } from "@/lib/business-check/rules";
import { fetchGrantsHistory } from "@/lib/business-check/grants-history";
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
  const historyPromise = fetchGrantsHistory(company.name).catch(() => null);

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
  const history = await historyPromise;
  const grants = grantFacts(history, company.name);
  facts.push(...grants.facts, ...ipFacts(company.name));
  gaps.push(...grants.gaps);
  gaps.push("Grants from charities, trusts and councils (360Giving) are not included yet; UKRI and Innovate UK awards are.");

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
    summary: {
      ...summarise(facts, number, accounts?.periodEnd ?? null, checkedAt),
      record: {
        companyType: company.type,
        incorporatedOn: company.incorporatedOn,
        registeredOffice: company.registeredOffice,
        sic: company.sic,
        employees: accounts?.employees ?? null,
        turnover: accounts?.turnover ?? null,
        accountsPeriodEnd: accounts?.periodEnd ?? null,
        awards: (history?.awards ?? []).map((award) => ({
          title: award.title,
          funder: award.funder,
          startYear: award.startDate ? Number(award.startDate.slice(0, 4)) || null : null,
          endYear: award.endDate ? Number(award.endDate.slice(0, 4)) || null : null,
          companyGrant: award.companyGrant,
          lead: award.lead,
        })),
      },
    },
  };
}
