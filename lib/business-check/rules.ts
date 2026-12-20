import type { CompanyRecord } from "@/lib/company-record";
import { CH_PAGE } from "@/lib/business-check/companies-house";
import type { AccountsFigures, CheckFact, CheckSummary } from "@/lib/business-check/types";
import type { RegisterPages } from "@/lib/business-check/companies-house";

/**
 * Turns public records into rated facts. No AI here: every rating is a rule a person can check,
 * and every fact names the record it came from.
 */

const gbp = (value: number) => `${value < 0 ? "−" : ""}£${Math.abs(Math.round(value)).toLocaleString("en-GB")}`;
const ukDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function monthsSince(iso: string, now: Date): number {
  const date = new Date(`${iso}T00:00:00Z`);
  return (now.getUTCFullYear() - date.getUTCFullYear()) * 12 + (now.getUTCMonth() - date.getUTCMonth());
}

export type RuleInput = {
  company: CompanyRecord;
  register: RegisterPages;
  accounts: AccountsFigures | null;
  /** Set when the latest accounts exist only as a PDF or paper filing. */
  accountsNotReadable?: { description: string; date: string | null } | null;
  now?: Date;
};

export function buildFacts(input: RuleInput): { facts: CheckFact[]; gaps: string[] } {
  const now = input.now ?? new Date();
  const { company, register, accounts } = input;
  const facts: CheckFact[] = [];
  const gaps: string[] = [];
  const base = `${CH_PAGE}${company.number}`;
  const ch = (path = "") => ({ name: "Companies House", url: `${base}${path}` });

  // Company
  facts.push({
    id: "status",
    section: "company",
    label: "Company status",
    value: `${company.name} (${company.number}) is ${company.status}${company.statusDetail ? ` (${company.statusDetail})` : ""}`,
    rating: company.status === "active" ? "green" : "red",
    why: company.status === "active" ? undefined : "Funders only award to active companies.",
    source: ch(),
  });
  if (company.incorporatedOn) {
    const months = monthsSince(company.incorporatedOn, now);
    const years = Math.floor(months / 12);
    facts.push({
      id: "age",
      section: "company",
      label: "Trading history",
      value: `Incorporated ${ukDate(company.incorporatedOn)} (${years >= 1 ? `${years} year${years === 1 ? "" : "s"}` : `${months} months`})`,
      rating: months < 24 ? "amber" : "green",
      why: months < 24 ? "Some funders ask for two or more years of trading or filed accounts." : undefined,
      source: ch(),
    });
  }
  if (company.sic.length) {
    facts.push({ id: "sic", section: "company", label: "Registered activity", value: company.sic.join("; "), rating: "info", source: ch() });
  }
  const overdue = company.warnings.filter((w) => /overdue/i.test(w));
  facts.push({
    id: "filings",
    section: "company",
    label: "Filings",
    value: overdue.length ? overdue.join("; ") : "Accounts and confirmation statement up to date",
    rating: overdue.length ? "red" : "green",
    why: overdue.length ? "Funders check filings are up to date; file before applying." : undefined,
    source: ch("/filing-history"),
  });
  if (company.warnings.some((w) => /strike off/i.test(w))) {
    facts.push({ id: "strike-off", section: "company", label: "Strike-off", value: "A proposal to strike off is on the record", rating: "red", why: "No funder will award while a strike-off is pending.", source: ch() });
  }

  // Accounts
  if (accounts) {
    const src = { name: "Filed accounts", url: accounts.sourceUrl };
    const period = ukDate(accounts.periodEnd);
    if (accounts.netAssets != null) {
      const fell =
        accounts.priorNetAssets != null
          ? ` (${accounts.priorNetAssets < 0 ? "net liabilities" : "net assets"} of ${gbp(Math.abs(accounts.priorNetAssets))} a year earlier)`
          : "";
      facts.push({
        id: "net-assets",
        section: "accounts",
        label: "Net assets",
        value: `${accounts.netAssets < 0 ? "Net liabilities" : "Net assets"} of ${gbp(Math.abs(accounts.netAssets))} at ${period}${fell}`,
        rating: accounts.netAssets < 0 ? "red" : "green",
        why: accounts.netAssets < 0 ? "Funders test financial viability; a business that owes more than it owns may need a parent guarantee or new investment first." : undefined,
        source: src,
      });
    }
    if (accounts.cash != null) {
      const liabilities = accounts.currentLiabilities;
      const thin = liabilities != null && liabilities > 0 && accounts.cash < liabilities * 0.1;
      const fell = accounts.priorCash != null && accounts.priorCash > 0 && accounts.cash < accounts.priorCash * 0.5;
      const change = accounts.priorCash != null ? ` (${gbp(accounts.priorCash)} a year earlier)` : "";
      facts.push({
        id: "cash",
        section: "accounts",
        label: "Cash at bank",
        value: `${gbp(accounts.cash)} at ${period}${change}`,
        rating: thin || fell ? "amber" : "green",
        why: thin
          ? `Cash covers under a tenth of the ${gbp(liabilities!)} due within a year; grants paid in arrears or needing match funding will be hard to carry.`
          : fell
            ? "Cash more than halved in a year; check how the project's costs would be paid before the grant arrives."
            : undefined,
        source: src,
      });
    }
    if (accounts.netCurrentAssets != null && accounts.netCurrentAssets < 0) {
      facts.push({
        id: "working-capital",
        section: "accounts",
        label: "Working capital",
        value: `Net current liabilities of ${gbp(Math.abs(accounts.netCurrentAssets))} at ${period}`,
        rating: "amber",
        why: "More is due within a year than the business holds in current assets.",
        source: src,
      });
    }
    if (accounts.employees != null) {
      facts.push({ id: "employees", section: "accounts", label: "Employees", value: `Average of ${accounts.employees} employee${accounts.employees === 1 ? "" : "s"} in the year to ${period}`, rating: "info", source: src });
    }
    const age = monthsSince(accounts.periodEnd, now);
    if (age > 21) {
      facts.push({ id: "accounts-age", section: "accounts", label: "Accounts age", value: `Latest accounts are to ${period}, ${age} months ago`, rating: "amber", why: "Funders may ask for management accounts more recent than this.", source: src });
    }
  } else if (input.accountsNotReadable) {
    gaps.push(`The latest accounts (${input.accountsNotReadable.description}) are filed as a scanned or PDF document, so their figures were not read.`);
  } else {
    gaps.push("No filed accounts with readable figures were found.");
  }

  // Ownership and control
  if (register.control) {
    const active = register.control.filter((p) => p.active);
    for (const [index, person] of active.entries()) {
      const corporate = /\b(ltd|limited|plc|llp|inc|group|holdings?)\b/i.test(person.name);
      facts.push({
        id: `psc-${index}`,
        section: "ownership",
        label: corporate ? "Parent company" : "Person with significant control",
        value: `${person.name}${person.control.length ? `: ${person.control.join("; ")}` : ""}${person.notifiedOn ? ` (since ${ukDate(person.notifiedOn)})` : ""}`,
        rating: corporate ? "amber" : "info",
        why: corporate ? "Owned by another company: funders assess SME status across the group, and may ask the parent to back match funding." : undefined,
        source: ch("/persons-with-significant-control"),
      });
    }
    if (active.length === 0) gaps.push("No current person with significant control is listed.");
  } else {
    gaps.push("The register of people with significant control could not be read.");
  }
  if (register.officers) {
    const directors = register.officers.filter((o) => o.active && /director/i.test(o.role));
    const recentLeavers = register.officers.filter((o) => !o.active && /director/i.test(o.role) && o.resignedOn && monthsSince(o.resignedOn, now) <= 18);
    facts.push({
      id: "directors",
      section: "ownership",
      label: "Directors",
      value: `${directors.length} current: ${directors.map((d) => d.name).join("; ") || "none listed"}`,
      rating: directors.length === 0 ? "red" : "info",
      source: ch("/officers"),
    });
    if (recentLeavers.length) {
      facts.push({
        id: "director-changes",
        section: "ownership",
        label: "Recent board changes",
        value: `${recentLeavers.length} director${recentLeavers.length === 1 ? "" : "s"} left in the last 18 months: ${recentLeavers.map((o) => `${o.name} (${ukDate(o.resignedOn!)})`).join("; ")}`,
        rating: "amber",
        why: "Funders look for a stable team able to deliver; be ready to explain who now holds the key know-how.",
        source: ch("/officers"),
      });
    }
  } else {
    gaps.push("The list of officers could not be read.");
  }
  if (register.charges) {
    const outstanding = register.charges.filter((c) => c.status !== "satisfied");
    facts.push({
      id: "charges",
      section: "ownership",
      label: "Charges (secured debt)",
      value: outstanding.length
        ? `${outstanding.length} outstanding: ${outstanding.map((c) => `${c.description}${c.lender ? ` to ${c.lender}` : ""}${c.createdOn ? `, ${ukDate(c.createdOn)}` : ""}`).join("; ")}`
        : register.charges.length
          ? `None outstanding (${register.charges.length} satisfied)`
          : "None registered",
      rating: outstanding.length ? "amber" : "green",
      why: outstanding.length ? "A lender holds security over company assets; some loans and grants ask about existing secured debt." : undefined,
      source: ch("/charges"),
    });
  } else {
    gaps.push("The register of charges could not be read.");
  }

  return { facts, gaps };
}

export function summarise(facts: CheckFact[], companyNumber: string, accountsPeriodEnd: string | null, checkedAt: string): CheckSummary {
  const has = (id: string, rating: CheckFact["rating"]) => facts.some((f) => f.id === id && f.rating === rating);
  const charges = facts.find((f) => f.id === "charges");
  return {
    checkedAt,
    companyNumber,
    netLiabilities: has("net-assets", "red"),
    lowCash: has("cash", "amber") || has("cash", "red"),
    overdueFilings: has("filings", "red"),
    outstandingCharges: charges && charges.rating === "amber" ? Number(charges.value.match(/^(\d+) outstanding/)?.[1] ?? 0) : 0,
    hasPastGrants: facts.some((f) => f.section === "grants" && f.rating !== "info"),
    accountsPeriodEnd,
  };
}
