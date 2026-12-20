import assert from "node:assert/strict";
import { canAct } from "../lib/permissions";
import { hashInviteToken, inviteEmail, isInviteUsable, inviteLink, newInviteToken, sameEmail, validInviteEmail } from "../lib/client-invites";
import { isClientProfile, isMissingColumn } from "../lib/client-profiles";
import { cleanBrandName, logoBytesMatch, logoExtension, safeLogoUrl } from "../lib/partner-branding";
import { PLAN_LIMITS } from "../lib/plans";
import { legalStructureFor, profileUpdateRow, profileUpdatesFromCheck, townFrom } from "../lib/business-check/profile-fill";
import { parseAccounts, latestAccountsFiling } from "../lib/business-check/accounts";
import { parseCharges, parseControlPeople, parseFilingHistory, parseOfficers } from "../lib/business-check/companies-house";
import { buildFacts, summarise } from "../lib/business-check/rules";
import { verifyAnalysis } from "../lib/business-check/analyse";
import type { CompanyRecord } from "../lib/company-record";
import { deriveFitAreas } from "../lib/fit-areas";
import { deriveFitChecks } from "../lib/fit-checks";
import { readCheckSummary } from "../lib/business-check/flags";
import { awardsFromCsv, companyShare, normaliseOrgName, parseCsv } from "../lib/business-check/grants-history";
import { factAction, grantFacts, ipFacts } from "../lib/business-check/rules";

// --- Inline XBRL accounts (structure as filed at Companies House; figures from a real filing) ---
const ixbrl = `<html><body>
<xbrli:context id="B"><xbrli:entity/><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="E"><xbrli:entity/><xbrli:period><xbrli:instant>2024-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="C"><xbrli:entity/><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="B_FI"><xbrli:entity/><xbrli:scenario><xbrldi:explicitMember dimension="core:FinancialInstrumentCurrentNon-currentDimension">core:CurrentFinancialInstruments</xbrldi:explicitMember></xbrli:scenario><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<ix:nonNumeric name="bus:BalanceSheetDate" contextRef="C">31 December 2025</ix:nonNumeric>
<ix:nonFraction contextRef="B" name="core:CashBankOnHand" scale="0" unitRef="GBP">30,342</ix:nonFraction>
<ix:nonFraction contextRef="E" name="core:CashBankOnHand" scale="0" unitRef="GBP">328,534</ix:nonFraction>
<ix:nonFraction contextRef="B" name="core:CurrentAssets" scale="0" unitRef="GBP">45,462</ix:nonFraction>
<ix:nonFraction contextRef="B_FI" name="core:Creditors" scale="0" unitRef="GBP">856,179</ix:nonFraction>
<ix:nonFraction contextRef="B" name="core:NetCurrentAssetsLiabilities" scale="0" sign="-" unitRef="GBP">810,717</ix:nonFraction>
<ix:nonFraction contextRef="B" name="core:NetAssetsLiabilities" scale="0" sign="-" unitRef="GBP">779,697</ix:nonFraction>
<ix:nonFraction contextRef="E" name="core:NetAssetsLiabilities" scale="0" sign="-" unitRef="GBP">244,850</ix:nonFraction>
<ix:nonFraction contextRef="C" name="core:AverageNumberEmployeesDuringPeriod" scale="-2" decimals="2" unitRef="Pure">5</ix:nonFraction>
</body></html>`;

const accounts = parseAccounts(ixbrl, "https://example.test/accounts");
assert.ok(accounts);
assert.equal(accounts.periodEnd, "2025-12-31");
assert.equal(accounts.priorPeriodEnd, "2024-12-31");
assert.equal(accounts.netAssets, -779697);
assert.equal(accounts.priorNetAssets, -244850);
assert.equal(accounts.cash, 30342);
assert.equal(accounts.priorCash, 328534);
assert.equal(accounts.currentLiabilities, 856179, "current creditors come from the dimensioned context");
assert.equal(accounts.netCurrentAssets, -810717);
assert.equal(accounts.employees, 5, "a mis-scaled headcount is read as a whole number");
assert.equal(parseAccounts("<html>no tags</html>", "x"), null);

// --- Register pages (made-up people, real page structure) ---
const officersHtml = `<div class="appointment-1"><span id="officer-name-1">SMITH, Jane</span> Correspondence address 1 High Street Role Active Director Date of birth May 1980 Appointed on 1 March 2020 Nationality British</div>
<div class="appointment-2">JONES, Alex Correspondence address 2 High Street Role Resigned Director Date of birth June 1970 Appointed on 1 March 2015 Resigned on 1 July 2026 Nationality British</div>`;
const officers = parseOfficers(officersHtml);
assert.equal(officers.length, 2);
assert.deepEqual(officers[0], { name: "SMITH, Jane", role: "Director", active: true, appointedOn: "2020-03-01", resignedOn: null });
assert.equal(officers[1].resignedOn, "2026-07-01");
assert.ok(!JSON.stringify(officers).includes("May 1980"), "dates of birth are not kept");

const pscHtml = `<div class="appointment-1">Parent Holdings Plc Active Correspondence address X Notified on 17 May 2024 Nature of control Ownership of shares – 75% or more</div>
<div class="appointment-2">Mr Old Owner Ceased Correspondence address Y Notified on 1 April 2016 Ceased on 17 May 2024 Nature of control Ownership of shares – More than 25% but not more than 50%</div>`;
const control = parseControlPeople(pscHtml);
assert.equal(control[0].name, "Parent Holdings Plc");
assert.equal(control[0].active, true);
assert.equal(control[1].ceasedOn, "2024-05-17");

const chargeBlock = (n: number, title: string, created: string, status: string, lender: string) =>
  `<div class="mortgage-${n}"><h2><a id="mortgage-heading-${n}" href="#">${title}</a></h2>
  <dl><dt>Created</dt><dd class="data" id="mortgage-created-on-${n}">${created}</dd></dl>
  <dl><dt>Status</dt><dd class="data" id="mortgage-status-${n}">${status}</dd></dl>
  <h3>Persons entitled</h3><ul id="persons-entitled-${n}"><li id="persons-entitled-${n}-charge-1">${lender}</li></ul>
  <p id="mortgage-particulars-${n}">Fixed and floating charge</p></div>`;
const chargesHtml = `<dt>2 charges registered</dt><div id="mortgage-content">${chargeBlock(1, "Debenture", "15 November 2012", 'Satisfied <span class="normal">on</span> 25 April 2024', "Big Bank PLC")}${chargeBlock(2, "Legal charge", "3 March 2025", "Outstanding", "Small Lender Ltd")}</div>`;
const charges = parseCharges(chargesHtml);
assert.equal(charges.length, 2);
assert.equal(charges[0].status, "satisfied");
assert.equal(charges[0].satisfiedOn, "2024-04-25");
assert.equal(charges[0].description, "Debenture");
assert.equal(charges[1].status, "outstanding");
assert.equal(charges[1].lender, "Small Lender Ltd");

const filingsHtml = `<table><tr><th>Date</th></tr><tr><td>08 May 2026</td><td>CS01</td><td>Confirmation statement View PDF</td></tr>
<tr><td>12 Mar 2026</td><td>AA</td><td>Total exemption full accounts made up to 31 December 2025 View PDF <a href="/company/01234567/filing-history/ABC/document?format=xhtml&amp;download=1">XHTML</a></td></tr></table>`;
const filings = parseFilingHistory(filingsHtml, "01234567");
assert.equal(filings.length, 2);
assert.equal(latestAccountsFiling(filings)?.accountsXhtmlUrl, "https://find-and-update.company-information.service.gov.uk/company/01234567/filing-history/ABC/document?format=xhtml&download=1");

// --- Rules ---
const company: CompanyRecord = {
  number: "01234567", name: "EXAMPLE LIMITED", status: "active", statusDetail: null, type: "Private limited Company",
  incorporatedOn: "2003-10-09", registeredOffice: null, sic: ["71122 Engineering consulting"], accountsOverdue: false,
  confirmationStatementOverdue: false, warnings: [], url: "x", source: "page",
};
const now = new Date("2026-12-20T00:00:00Z");
const { facts, gaps } = buildFacts({ company, register: { officers, control, charges, filings }, accounts, now });
const byId = Object.fromEntries(facts.map((f) => [f.id, f]));
assert.equal(byId["net-assets"].rating, "red");
assert.match(byId["net-assets"].value, /Net liabilities of £779,697/);
assert.equal(byId["cash"].rating, "amber", "cash under a tenth of current liabilities");
assert.equal(byId["working-capital"].rating, "amber");
assert.equal(byId["psc-0"].rating, "amber", "a corporate parent is flagged for SME status");
assert.equal(byId["director-changes"].rating, "amber");
assert.equal(byId["charges"].rating, "amber");
assert.equal(byId["filings"].rating, "green");
assert.equal(byId["age"].rating, "green");
assert.ok(facts.every((f) => f.source.url), "every fact names its source");
assert.equal(gaps.length, 0);

const young = buildFacts({ company: { ...company, incorporatedOn: "2025-06-01", warnings: ["Accounts overdue"] }, register: { officers: null, control: null, charges: null, filings: null }, accounts: null, now });
assert.equal(young.facts.find((f) => f.id === "age")?.rating, "amber");
assert.equal(young.facts.find((f) => f.id === "filings")?.rating, "red");
assert.ok(young.gaps.length >= 4, "unreadable records are named as gaps, not guessed");

const summary = summarise(facts, "01234567", "2025-12-31", now.toISOString());
assert.equal(summary.netLiabilities, true);
assert.equal(summary.lowCash, true);
assert.equal(summary.outstandingCharges, 1);
assert.equal(summary.overdueFilings, false);

// --- Analysis must cite real facts ---
const ids = new Set(facts.map((f) => f.id));
const verified = verifyAnalysis(
  {
    summary: "Owes more than it owns.",
    risks: [
      { title: "Viability", detail: "Net liabilities (factIds: [net-assets])", factIds: ["net-assets"] },
      { title: "Invented", detail: "Cites nothing real", factIds: ["made-up"] },
      { title: "No cite", detail: "x" },
    ],
    supportRoutes: [{ title: "Investment readiness", detail: "y", factIds: ["net-assets", "nope"] }],
    questions: [{ question: "How will you fund the match?", factIds: ["cash"] }, { question: "Uncited?", factIds: [] }],
  },
  ids,
);
assert.ok(verified);
assert.equal(verified.risks.length, 1, "items citing no real fact are dropped");
assert.equal(verified.risks[0].detail, "Net liabilities", "fact ids are removed from the wording");
assert.deepEqual(verified.supportRoutes[0].factIds, ["net-assets"], "unknown ids are removed");
assert.equal(verified.questions.length, 1);
assert.equal(verifyAnalysis({}, ids), null);

// --- Phase 2: clashes with the business's filed accounts are flagged, never failed ---
const recent = { ...summary, checkedAt: new Date().toISOString() };
const strained = { legalStructure: "Private limited company", businessCheckSummary: recent };
const healthy = { legalStructure: "Private limited company", businessCheckSummary: { ...recent, netLiabilities: false, lowCash: false } };
const base = { checks: null, rules: [], exclusions: [], met: [], missing: [], repayable: false };
const matchGrant = { text: "Applicants must provide match funding of 50% of eligible project costs. Grants are paid in arrears." };
const labels = (r: ReturnType<typeof deriveFitAreas>) => r.areas.flatMap((a) => a.items.map((i) => `${a.id}|${i.status}|${i.label}`));

const flagged = labels(deriveFitAreas({ ...base, profile: strained, grant: matchGrant }));
assert.ok(flagged.some((l) => /^G07\|unknown\|This grant needs match funding, and your accounts to 31 December 2025 show net liabilities and little cash/.test(l)), "match funding clash flagged");
assert.ok(flagged.some((l) => /^G07\|unknown\|This grant pays after you spend/.test(l)), "arrears clash flagged");
assert.ok(!flagged.some((l) => /accounts .*\|fail\|/.test(l)), "never a fail");
assert.ok(!labels(deriveFitAreas({ ...base, profile: healthy, grant: matchGrant })).some((l) => /your accounts/.test(l)), "healthy accounts: no flag");
assert.ok(!labels(deriveFitAreas({ ...base, profile: { legalStructure: "Private limited company" }, grant: matchGrant })).some((l) => /your accounts/.test(l)), "no check: no flag");
assert.ok(!labels(deriveFitAreas({ ...base, profile: strained, grant: { text: "Funding for digital adoption." } })).some((l) => /your accounts/.test(l)), "no match funding or arrears: no flag");
const loanFlags = labels(deriveFitAreas({ ...base, repayable: true, profile: strained, grant: { text: "A loan for growth." } }));
assert.ok(loanFlags.some((l) => /^G09\|unknown\|A lender will see net liabilities/.test(l)), "loan clash flagged");
const reading = { version: 1, sourceUrl: "x", readAt: "x", rules: [], terms: { matchFunding: { value: "0%", quote: "The grant covers 100% of eligible costs", percent: 0 } } };
assert.ok(!labels(deriveFitAreas({ ...base, profile: strained, grant: matchGrant, reading: reading as never })).some((l) => /needs match funding, and your accounts/.test(l)), "a funder-page reading of 0% match funding wins over the listing");

const grantForChecks = { name: "Example Fund", funder: "Example", amount: 100000, deadline: "2027-06-30", eligibility: "Match funding of 50% is required.", description: "", objectives: "" };
const termsFlag = deriveFitChecks({ profile: { location: "Bristol", fundingMin: 50000, fundingMax: 100000, businessCheckSummary: recent }, grant: grantForChecks, missing: [], score: 80, scoringSource: "openai" });
assert.equal(termsFlag.terms.status, "check");
assert.match(termsFlag.terms.reason, /your accounts show net liabilities and little cash/);
assert.equal(readCheckSummary({ businessCheckSummary: { ...recent, checkedAt: "2020-01-01T00:00:00Z" } }), null, "a stale check is not used");

// --- Phase 3: past public grants (Gateway to Research) and IP links ---
assert.equal(normaliseOrgName("G S A (ENVIRONMENTAL) LIMITED"), "gsa environmental");
assert.equal(normaliseOrgName("GSA Environmental Ltd"), "gsa environmental");
assert.equal(normaliseOrgName("A & B Smith Ltd"), "a and b smith");
assert.notEqual(normaliseOrgName("GSA Environmental Ltd"), normaliseOrgName("GSA Environmental Services Ltd"), "a different company is not matched");
assert.deepEqual(parseCsv('A,B\n"x, ""quoted""",2\n'), [{ A: 'x, "quoted"', B: "2" }]);

const csv = [
  "FundingOrgName,ProjectReference,LeadOrgName,ProjectCategory,Title,StartDate,EndDate,AwardPounds,Status,GTRProjectUrl,ProjectId",
  '"Innovate UK","10084832","EXAMPLE LIMITED","Collaborative R&D","Recovery project","2023-11-01T00:00:00Z","2025-04-30T00:00:00Z","497096","Closed","/find-research-and-innovation/project/p1","p1"',
  '"Innovate UK","511122","University of Lincoln","Knowledge Transfer Partnership","KTP","2018-02-01T00:00:00Z","2020-04-30T00:00:00Z","101978","Closed","/find-research-and-innovation/project/p2","p2"',
].join("\n");
const parsedAwards = awardsFromCsv(csv);
assert.equal(parsedAwards.length, 2);
assert.equal(parsedAwards[0].awardValue, 497096);
assert.equal(parsedAwards[0].startDate, "2023-11-01");
assert.equal(parsedAwards[0].url, "https://gtr.ukri.org/find-research-and-innovation/project/p1");

const share = companyShare(
  { participantValues: [{ organisationName: "EXAMPLE LIMITED", role: "LEAD_PARTICIPANT" }, { organisationName: "Example Ltd", role: "LEAD_PARTICIPANT", grantOffer: 317863.99, projectCost: 454092 }, { organisationName: "University", grantOffer: 1 }] },
  "EXAMPLE LIMITED",
);
assert.deepEqual(share, { grant: 317863.99, costs: 454092, lead: true });

parsedAwards[0].companyGrant = 317863.99;
parsedAwards[0].companyCosts = 454092;
parsedAwards[0].lead = true;
const history = { matchedOrganisations: [{ id: "o1", name: "EXAMPLE LIMITED", postcode: null, url: "https://gtr.ukri.org/o1" }], awards: parsedAwards, searchUrl: "https://gtr.ukri.org/s" };
const gf = grantFacts(history, "EXAMPLE LIMITED", now);
const record = gf.facts.find((f) => f.id === "grants-record");
assert.ok(record && record.rating === "green");
assert.match(record.value, /2 UKRI awards since 2018|2 UKRI awards since 2023/);
assert.match(gf.facts.find((f) => f.id === "grant-0")!.value, /£317,864 to the company towards £454,092 of its costs \(30% paid by the company\)/);
assert.match(gf.facts.find((f) => f.id === "grant-1")!.value, /led by University of Lincoln\); £101,978 in total/);
assert.ok(!gf.facts.some((f) => f.id === "grants-live"), "a project that ended over 6 months ago is not flagged");
const live = grantFacts({ ...history, awards: [{ ...parsedAwards[0], endDate: "2027-03-31" }] }, "EXAMPLE LIMITED", now);
assert.equal(live.facts.find((f) => f.id === "grants-live")?.rating, "amber");
assert.equal(grantFacts({ ...history, awards: [] }, "EXAMPLE LIMITED", now).facts[0].id, "grants-none");
assert.equal(grantFacts(null, "EXAMPLE LIMITED", now).gaps.length, 1, "an unreachable service is a gap, not 'no grants'");
assert.equal(summarise([...facts, ...gf.facts], "01234567", null, now.toISOString()).hasPastGrants, true);
assert.equal(summarise(facts, "01234567", null, now.toISOString()).hasPastGrants, false);
const ip = ipFacts("EXAMPLE LIMITED");
assert.equal(ip.length, 2);
assert.ok(ip.every((f) => f.rating === "info" && /^https:\/\//.test(f.source.url)), "IP is offered as links, never claimed");

// --- Ratings follow the records; risks never contradict them ---
const tiny = buildFacts({ company, register: { officers, control, charges, filings }, accounts: { ...accounts, netAssets: 14, priorNetAssets: 1, employees: 0, cash: null, netCurrentAssets: null }, now });
assert.equal(tiny.facts.find((f) => f.id === "net-assets")?.rating, "amber", "a £14 balance sheet is not 'good'");
assert.equal(tiny.facts.find((f) => f.id === "employees")?.rating, "amber", "no employees is something to check");
const tinyIds = new Set(tiny.facts.map((f) => f.id));
const tinyConcerns = new Set(tiny.facts.filter((f) => f.rating === "amber" || f.rating === "red").map((f) => f.id));
const strict = verifyAnalysis(
  { summary: "x", risks: [{ title: "Very recent incorporation", detail: "y", factIds: ["age"] }, { title: "Thin balance sheet", detail: "z", factIds: ["net-assets"] }] },
  tinyIds,
  tinyConcerns,
);
assert.deepEqual(strict?.risks.map((r) => r.title), ["Thin balance sheet"], "a risk resting only on a green fact is dropped");


// --- Filling a Business DNA from a check ---
{
  const record = {
    companyType: "Private limited Company",
    incorporatedOn: "2003-10-09",
    registeredOffice: "Unit 4, Example Park, Testford, TF1 2AB",
    sic: ["71122 Engineering related scientific and technical consulting activities"],
    employees: 5,
    turnover: null,
    accountsPeriodEnd: "2025-12-31",
    awards: [
      { title: "Older project", funder: "Innovate UK", startYear: 2015, endYear: 2017, companyGrant: null, lead: false },
      { title: "Newer project", funder: "Innovate UK", startYear: 2023, endYear: 2025, companyGrant: 317864, lead: true },
    ],
  };
  const check = {
    companyNumber: "01234567",
    companyName: "EXAMPLE TESTING LIMITED",
    checkedAt: "2026-12-20T12:00:00Z",
    summary: { checkedAt: "2026-12-20T12:00:00Z", companyNumber: "01234567", netLiabilities: false, lowCash: false, overdueFilings: false, outstandingCharges: 0, hasPastGrants: true, accountsPeriodEnd: "2025-12-31", record },
  };
  assert.equal(legalStructureFor("Private limited Company"), "Limited company");
  assert.equal(legalStructureFor("Limited liability partnership"), "Limited liability partnership");
  assert.equal(legalStructureFor("Overseas entity"), null);
  assert.equal(townFrom("Unit 4, Example Park, Testford, TF1 2AB"), "Testford, UK");

  // An empty profile is filled; nothing differs.
  const empty = profileUpdatesFromCheck(check, { businessName: "", location: "" });
  const filled = new Map(empty.fill.map((item) => [item.field, item.value]));
  assert.equal(empty.differs.length, 0);
  assert.equal(filled.get("registrationNumber"), "01234567");
  assert.equal(filled.get("legalStructure"), "Limited company");
  assert.equal(filled.get("incorporationDate"), "2003-10-09");
  assert.equal(filled.get("tradingStartDate"), "2003-10-09");
  assert.equal(filled.get("location"), "Testford, UK");
  assert.equal(filled.get("employeeCount"), 5);
  assert.equal(filled.get("previousGrantExperience"), "Previously awarded");
  assert.match(String(filled.get("previousGrants")), /^Innovate UK: Newer project \(2023–2025, lead, £317,864 to us\)\nInnovate UK: Older project \(2015–2017\)$/);

  // A filled profile: same values are left alone, different ones are offered, fill-only ones never are.
  const existing = {
    businessName: "Example Testing",
    registrationNumber: "01234567",
    legalStructure: "Limited company",
    incorporationDate: "2003-10-09",
    tradingStartDate: "2001-01-01",
    location: "Bristol, UK",
    employeeCount: 3,
    previousGrantExperience: "Previously awarded",
    previousGrants: "Our own list",
    sector: "Environmental consulting",
    registeredAddress: "Unit 4, Example Park, Testford, TF1 2AB",
  };
  const plan = profileUpdatesFromCheck(check, existing);
  assert.deepEqual(plan.fill.map((item) => item.field), []);
  assert.deepEqual(plan.differs.map((item) => item.field), ["employeeCount"], "only the employee count differs; trading name, start date, location, sector and grants are never overwritten");
  assert.equal(plan.differs[0].current, 3);

  // Saving: fills always, differences only when chosen.
  assert.deepEqual(profileUpdateRow(plan, []), {});
  assert.deepEqual(profileUpdateRow(plan, ["employeeCount"]), { employeeCount: 5 });
  assert.deepEqual(profileUpdateRow(plan, ["businessName"]), {}, "a field not offered can't be forced");

  // A check saved before values were kept offers only what it can.
  const old = profileUpdatesFromCheck({ ...check, summary: { ...check.summary, record: undefined } }, {});
  assert.deepEqual(old.fill.map((item) => item.field).sort(), ["businessName", "registrationNumber"]);
  console.log("profile fill: ok");
}

// --- Fix links on a business's own findings ---
{
  assert.equal(factAction({ id: "employees", rating: "amber" }, "01234567")?.href, "/profile?step=6&field=teamExpertise");
  assert.equal(factAction({ id: "net-assets", rating: "red" }, "01234567")?.href, "/profile?step=4&field=coFundingCapacity");
  assert.equal(factAction({ id: "psc-0", rating: "amber" }, "01234567")?.href, "/profile?step=1&field=businessType");
  assert.equal(factAction({ id: "filings", rating: "red" }, "01234567")?.external, true);
  assert.equal(factAction({ id: "employees", rating: "info" }, "01234567"), null, "nothing to fix on an info finding");
  assert.equal(factAction({ id: "status", rating: "green" }, "01234567"), null);
  console.log("fix links: ok");
}

// --- Client profiles: own allowance, and safe before migration 078 ---
{
  const missing = { code: "42703", message: "column BusinessProfile.isClient does not exist" };
  assert.equal(isMissingColumn(missing, "isClient"), true);
  assert.equal(isMissingColumn(missing, "businessCheckId"), false, "only the named column");
  assert.equal(isMissingColumn({ code: "23505", message: "duplicate key" }, "isClient"), false);
  assert.equal(isMissingColumn(null, "isClient"), false);
  assert.equal(isClientProfile({ isClient: true }), true);
  assert.equal(isClientProfile({ isClient: false }), false);
  assert.equal(isClientProfile({}), false, "a profile from before the migration is the account's own");
  // Each plan keeps more clients than businesses, and the allowance grows with the plan.
  const order = ["FREE_TRIAL", "STARTER", "GROWTH", "PRO", "BUSINESS"] as const;
  for (let i = 1; i < order.length; i++) assert.ok(PLAN_LIMITS[order[i]].clientProfiles > PLAN_LIMITS[order[i - 1]].clientProfiles);
  assert.deepEqual(order.map((plan) => PLAN_LIMITS[plan].clientProfiles), [1, 3, 10, 25, 100]);
  console.log("client profiles: ok");
}

// --- Advisers in a client's workspace: prepare and review, never decide ---
{
  for (const action of ["submit_application", "approve_application", "billing", "manage_people", "delete_application"] as const) {
    assert.equal(canAct("ADVISER", action), false, `an adviser can't ${action}`);
    assert.equal(canAct("OWNER", action), true, `the owner can ${action}`);
    assert.equal(canAct("VIEWER", action), false);
  }
  assert.equal(canAct("MEMBER", "submit_application"), true, "members keep what they could do before");
  assert.equal(canAct("MEMBER", "billing"), false, "billing stays with owners and admins");
  assert.equal(canAct("ADMIN", "manage_people"), true);
  assert.equal(canAct("adviser", "submit_application"), false, "case does not matter");
  console.log("adviser permissions: ok");
}

// --- Client invites: hashed tokens, the exact email, the right person ---
{
  const first = newInviteToken();
  const second = newInviteToken();
  assert.notEqual(first.token, second.token);
  assert.equal(first.token.length >= 40, true, "32 random bytes");
  assert.equal(hashInviteToken(first.token), first.tokenHash);
  assert.notEqual(first.tokenHash, first.token, "only the hash is stored");
  assert.equal(inviteLink("https://www.grantscopilot.com/", "abc"), "https://www.grantscopilot.com/invite?token=abc");
  assert.equal(validInviteEmail("founder@example.co.uk"), true);
  assert.equal(validInviteEmail("not an email"), false);
  assert.equal(sameEmail(" Founder@Example.co.uk", "founder@example.co.uk"), true);
  assert.equal(sameEmail("a@example.com", "b@example.com"), false);
  assert.equal(sameEmail(null, "b@example.com"), false);

  const email = inviteEmail({
    adviserName: "Sam Adviser",
    adviserOrganisation: "Example Growth",
    businessName: "EXAMPLE TESTING LIMITED",
    note: "Great to meet <you>",
    link: "https://www.grantscopilot.com/invite?token=abc",
  });
  assert.equal(email.subject, "Sam Adviser has prepared your GrantsCopilot workspace");
  assert.match(email.text, /Sam Adviser \(Example Growth\) has set up a GrantsCopilot workspace for EXAMPLE TESTING LIMITED/);
  assert.match(email.text, /Only you can submit, approve or pay, and you can remove their access at any time/);
  assert.match(email.text, /Open your workspace: https:\/\/www\.grantscopilot\.com\/invite\?token=abc/);
  assert.match(email.html, /Great to meet &lt;you&gt;/, "the note is escaped in the email");
  assert.doesNotMatch(email.html, /<you>/);
  const noNote = inviteEmail({ adviserName: "Sam", adviserOrganisation: "Sam", businessName: "X LTD", note: null, link: "https://x/invite?token=1" });
  assert.doesNotMatch(noNote.text, /Their note/);
  assert.match(noNote.text, /^Sam has set up/, "no organisation repeated when it is the same as the name");
  // Partner branding: the logo shows above the text in the HTML, escaped; the text version never changes.
  const inviteBase = { adviserName: "Sam Adviser", adviserOrganisation: "Example Growth", businessName: "X LTD", note: null, link: "https://x/invite?token=1" };
  const plain = inviteEmail(inviteBase);
  const branded = inviteEmail({ ...inviteBase, partnerName: "North & <Co>", partnerLogoUrl: 'https://cdn.example/branding/o1/logo.png?v=1&x="y"' });
  assert.doesNotMatch(plain.html, /<img/, "no logo without branding");
  assert.equal(inviteEmail({ ...inviteBase, partnerName: null, partnerLogoUrl: null }).html, plain.html, "no branding leaves the email unchanged");
  assert.match(branded.html, /<img src="https:\/\/cdn\.example\/branding\/o1\/logo\.png\?v=1&amp;x=&quot;y&quot;" alt="North &amp; &lt;Co&gt; logo" style="[^"]*max-height:48px/, "logo is escaped, with alt text");
  assert.ok(branded.html.indexOf("<img") < branded.html.indexOf("has set up"), "logo sits above the text");
  assert.equal(branded.text, plain.text, "the text version is unchanged by branding");
  assert.equal(branded.subject, plain.subject);
  assert.doesNotMatch(inviteEmail({ ...inviteBase, partnerLogoUrl: "javascript:alert(1)" }).html, /<img/, "only http(s) logos are used");
  assert.match(inviteEmail({ ...inviteBase, partnerLogoUrl: "https://cdn.example/l.png" }).html, /alt="Example Growth logo"/, "alt falls back to the organisation");
  assert.equal(logoExtension("image/png"), "png");
  assert.equal(logoExtension("image/svg+xml"), "svg");
  assert.equal(logoExtension("image/gif"), null, "only PNG, JPG and SVG logos");
  assert.equal(logoBytesMatch("png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), true);
  assert.equal(logoBytesMatch("png", new TextEncoder().encode("<svg></svg>")), false, "a renamed file is refused");
  assert.equal(logoBytesMatch("svg", new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>')), true);
  assert.equal(cleanBrandName("  North   Hub "), "North Hub");
  assert.equal(cleanBrandName("   "), null);
  assert.equal(safeLogoUrl("data:image/png;base64,AAA"), null);
  assert.equal(isMissingColumn({ code: "42703", message: 'column Organisation.brandName does not exist' }, "brandName"), true, "branding hides before migration 082");
  assert.equal(isInviteUsable({ status: "pending", expiresAt: "2027-01-01T00:00:00Z" }, Date.parse("2026-12-20T00:00:00Z")), true);
  assert.equal(isInviteUsable({ status: "pending", expiresAt: "2026-12-01T00:00:00Z" }, Date.parse("2026-12-20T00:00:00Z")), false, "expired");
  assert.equal(isInviteUsable({ status: "accepted", expiresAt: "2027-01-01T00:00:00Z" }, Date.parse("2026-12-20T00:00:00Z")), false, "already used");
  assert.equal(isInviteUsable(null), false);
  console.log("client invites: ok");
}

console.log("business check: all checks passed");
