import assert from "node:assert/strict";
import fs from "node:fs";
import { minimumTradingMonths, monthsBetween, normaliseCompanyNumber, parseCompanyPage } from "../lib/company-record";

assert.equal(normaliseCompanyNumber("11487747"), "11487747");
assert.equal(normaliseCompanyNumber("1487747"), "01487747");
assert.equal(normaliseCompanyNumber("sc 123456"), "SC123456");
assert.equal(normaliseCompanyNumber("GB123456789"), null);
assert.equal(normaliseCompanyNumber(""), null);

// A live record (saved from the public page).
const active = parseCompanyPage(fs.readFileSync("scripts/fixtures/companies-house-11487747.html", "utf8"), "11487747");
assert.ok(active);
assert.equal(active!.name, "ID8.AI LTD");
assert.equal(active!.status, "active");
assert.equal(active!.type, "Private limited Company");
assert.equal(active!.incorporatedOn, "2018-07-27");
assert.match(active!.registeredOffice ?? "", /SN7 8RG/);
assert.ok(active!.confirmationStatementOverdue);
assert.ok(!active!.accountsOverdue);
assert.deepEqual(active!.warnings, ["Confirmation statement overdue"]);
assert.match(active!.sic[0] ?? "", /^62012 Business and domestic software development/);

// A dissolved company.
const dissolved = parseCompanyPage(fs.readFileSync("scripts/fixtures/companies-house-04567890.html", "utf8"), "04567890");
assert.ok(dissolved);
assert.equal(dissolved!.status, "dissolved");
assert.match(dissolved!.statusDetail ?? "", /Dissolved on 7 June 2011/);

// A page that is not a company record.
assert.equal(parseCompanyPage("<html><title>Page not found</title></html>", "00000000"), null);

// Trading history rules.
assert.equal(minimumTradingMonths("Applicants must have been trading for at least 12 months"), 12);
assert.equal(minimumTradingMonths("Businesses must have been established for two years"), 24);
assert.equal(minimumTradingMonths("Minimum of 3 years trading history"), 36);
assert.equal(minimumTradingMonths("You must have at least 6 months' trading"), 6);
assert.equal(minimumTradingMonths("Projects can run for up to 60 months"), null);
assert.equal(minimumTradingMonths("Open to UK SMEs"), null);

assert.equal(monthsBetween("2024-01-15", new Date("2025-01-14T00:00:00Z")), 11);
assert.equal(monthsBetween("2024-01-15", new Date("2025-01-15T00:00:00Z")), 12);
console.log("company record: ok");
