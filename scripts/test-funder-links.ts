import assert from "node:assert/strict";
import { funderDomainMatches, funderInitials, pageNamesFunder } from "../lib/funder-domains";
import { distinctiveNameWords, findFunderLink, headlineNamesGrant, outboundLinks, pageIsAboutGrant } from "../lib/funder-link-finder";
import { isDirectFunderUrl, resolveGrantSourceLinks } from "../lib/grant-source-links";
import { isOpenAllYear, openAllYearScheme } from "../lib/open-all-year-schemes";
import { isGrantRecommendableNow } from "../lib/grant-actionability";
import { grantDeadlineDisplay } from "../lib/grant-deadline-display";

async function main() {
  // ── Recognising the funder's website when the address does not spell out its name ──
  assert.equal(funderInitials("Arts and Humanities Research Council"), "ahrc");
  assert.equal(funderDomainMatches("ahrc.ukri.org", "Arts and Humanities Research Council"), true);
  assert.equal(funderDomainMatches("phf.org.uk", "Paul Hamlyn Foundation"), true, "initials as a whole host label");
  assert.equal(funderDomainMatches("www.startuploans.co.uk", "British Business Bank"), true, "known funder domain");
  assert.equal(funderDomainMatches("tnlcommunityfund.org.uk", "The National Lottery Community Fund"), true);
  assert.equal(funderDomainMatches("graphfinder.co.uk", "Paul Hamlyn Foundation"), false, "initials must be a whole label, not a fragment");
  assert.equal(funderDomainMatches("example.com", ""), false);
  assert.equal(isDirectFunderUrl("https://www.phf.org.uk/funds/ideas-and-pioneers/", "Paul Hamlyn Foundation"), true);
  assert.equal(isDirectFunderUrl("https://www.grantify.io/phf", "Paul Hamlyn Foundation"), false, "a grant finder never qualifies");

  const ownedPage = `<html><head><title>Ideas Fund | Example Trust</title><meta property="og:site_name" content="The Example Trust"></head><body>© 2026 The Example Trust. Registered charity.</body></html>`;
  assert.ok(pageNamesFunder(ownedPage, "Example Trust"));
  assert.equal(pageNamesFunder(`<html><head><title>Top 10 grants</title></head><body>We list funds from Example Trust and others. © 2026 Grant Blog Ltd</body></html>`, "Example Trust"), null, "being mentioned in the body is not ownership");

  // ── Open all year ──
  assert.equal(openAllYearScheme({ name: "Start Up Loans", funder: "British Business Bank" })?.key, "start-up-loans");
  assert.equal(openAllYearScheme({ name: "Start Up Loans Scheme" })?.key, "start-up-loans");
  assert.equal(openAllYearScheme({ name: "Virgin StartUp Loans" }), null, "a delivery partner's product is a different record");
  assert.equal(openAllYearScheme({ name: "Digital Growth Grant" }), null);
  assert.equal(isOpenAllYear({ name: "Local Fund", description: "Applications are accepted on a rolling basis." }), true);
  assert.equal(isOpenAllYear({ name: "Local Fund", deadlineType: "rolling" }), true);
  assert.equal(isOpenAllYear({ name: "Local Fund", description: "Supports local firms." }), false, "no evidence, not open all year");
  assert.equal(isOpenAllYear({ name: "Start Up Loans", deadline: "2027-01-01" }), false, "a grant with a deadline shows its deadline");

  const now = new Date("2026-11-30T12:00:00Z");
  const startUpLoans = { name: "Start Up Loans", funder: "British Business Bank", deadline: null, applicationUrl: "https://www.startupmag.co.uk/startup-funding/", url_status: "live" };
  assert.equal(isGrantRecommendableNow(startUpLoans, now), true, "a verified open-all-year scheme is shown");
  assert.equal(isGrantRecommendableNow({ ...startUpLoans, url_status: "expired" }, now), false);
  assert.equal(isGrantRecommendableNow({ name: "Mystery Fund", deadline: null, applicationUrl: "https://example.org/fund", url_status: "live" }, now), false, "no deadline and no evidence stays hidden");
  assert.equal(
    resolveGrantSourceLinks(startUpLoans).directUrl,
    "https://www.startuploans.co.uk/",
    "the scheme links to its official page, never the third-party listing it was found on",
  );
  assert.deepEqual(grantDeadlineDisplay(null, now.getTime(), { openAllYear: true }), { date: "Open all year", urgency: "No closing date", urgent: false });
  assert.equal(grantDeadlineDisplay(null, now.getTime()).date, "");

  // ── Finding the funder's own page ──
  assert.deepEqual(distinctiveNameWords("Example Trust Ideas Fund 2026"), ["example", "trust", "ideas"]);
  assert.equal(pageIsAboutGrant("Apply to the Ideas Fund from the Example Trust today", "Example Trust Ideas Fund"), true);
  assert.equal(pageIsAboutGrant("Our annual report and accounts", "Example Trust Ideas Fund"), false);
  assert.deepEqual(
    outboundLinks(`<a href="/about">About</a><a href="https://exampletrust.org.uk/ideas">Ideas Fund</a><a href="https://www.grantify.io/x">More</a>`, "https://blog.grantnews.net/post"),
    [{ url: "https://exampletrust.org.uk/ideas", text: "Ideas Fund" }],
    "same-site and third-party grant finder links are ignored",
  );

  const pages: Record<string, string> = {
    "https://blog.grantnews.net/post": `<a href="https://exampletrust.org.uk/ideas">Ideas Fund</a><a href="https://othersite.com/ideas-fund">Ideas Fund review</a>`,
    "https://exampletrust.org.uk/ideas": `<title>Ideas Fund | Example Trust</title><p>The Example Trust Ideas Fund supports new projects.</p>`,
    "https://othersite.com/ideas-fund": `<title>Ideas Fund review | Other Site</title><p>Our review of the Example Trust Ideas Fund.</p>`,
    "https://unnamed-host.org/fund": `<title>Ideas Fund</title><meta property="og:site_name" content="Example Trust"><h1>Ideas Fund</h1><p>Example Trust Ideas Fund: apply now.</p>`,
  };
  const fetchHtml = async (url: string) => pages[url] ?? null;
  const grant = { name: "Example Trust Ideas Fund", funder: "Example Trust", applicationUrl: "https://blog.grantnews.net/post" };

  const followed = await findFunderLink(grant, { fetchHtml });
  assert.equal(followed?.url, "https://exampletrust.org.uk/ideas");
  assert.equal(followed?.method, "linked_from_listing");

  const searched = await findFunderLink(
    { ...grant, applicationUrl: "https://nowhere.deadsite.net/gone" },
    { fetchHtml, search: async () => ["https://othersite.com/ideas-fund", "https://unnamed-host.org/fund"] },
  );
  assert.equal(searched?.url, "https://unnamed-host.org/fund", "a third-party review is rejected; the page that names the funder as owner is accepted");
  assert.equal(searched?.method, "web_search");

  const nothing = await findFunderLink(
    { ...grant, applicationUrl: "https://nowhere.deadsite.net/gone" },
    { fetchHtml, search: async () => ["https://othersite.com/ideas-fund"] },
  );
  assert.equal(nothing, null, "when only third-party pages exist, no link is returned");

  // A different scheme's page on the funder's own site is rejected even if it mentions this grant.
  const sameSite = await findFunderLink(
    { name: "Example Trust Ideas Fund", funder: "Example Trust", applicationUrl: "https://nowhere.deadsite.net/gone" },
    {
      fetchHtml: async () => `<title>Capital Grants | Example Trust</title><h1>Capital Grants</h1><p>See also the Example Trust Ideas Fund.</p>`,
      search: async () => ["https://exampletrust.org.uk/capital-grants", "https://exampletrust.org.uk/news/ideas-fund-opens"],
    },
  );
  assert.equal(sameSite, null, "another scheme's page and a news article are not the grant's page");
  assert.equal(headlineNamesGrant(`<title>Ideas Fund | Example Trust</title>`, "https://exampletrust.org.uk/x", { name: "Example Trust Ideas Fund", funder: "Example Trust" }), true);
  assert.equal(pageNamesFunder(`<title>Example Trust Ideas Fund - Funding Hub</title>`, "Example Trust"), null, "a hub listing the funder's scheme does not own it");

  const held = await findFunderLink({ ...grant, detailUrl: "https://exampletrust.org.uk/ideas" }, { fetchHtml });
  assert.equal(held?.method, "already_held");

  console.log("funder link and open-all-year tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
