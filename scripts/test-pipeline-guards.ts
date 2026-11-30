import assert from "node:assert/strict";
import { grantSourceRejection } from "../lib/grant-source-rules";
import { grantsGovOpportunityId, grantsGovRecordStatus } from "../lib/url-health-check";

for (const junk of [
  "http://www.google.co.uk/search?q=UK+business+grants",
  "https://scholar.google.com.pk/scholar?q=European+Commission+grants",
  "https://www.facebook.com/investni/videos/funding",
  "https://www.youtube.com/watch?v=dMXMd6_rbBQ",
  "https://www.instagram.com/reel/DbvFM-3C4h4/",
  "https://www.reddit.com/r/grants/comments/1rpt7u3/x",
  "https://www.linkedin.com/posts/european-business-connect",
  "https://www2.fundsforngos.org/listing/25-innovation-opportunities",
  "https://grantup.co.uk/insights",
  "https://www.google.com/goto?url=abc",
  "https://www.google.com/aclk?sa=l",
]) assert.ok(grantSourceRejection(junk), `${junk} should be refused`);
for (const good of [
  "https://www.ukri.org/opportunity/",
  "https://www.google.org",
  "https://cloud.google.com/startup/apply",
  "https://apply-for-innovation-funding.service.gov.uk/competition/search",
  "https://www.bristol.gov.uk/business/business-support-and-advice/funding",
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/home",
]) assert.equal(grantSourceRejection(good), null, `${good} should be accepted`);

assert.equal(grantsGovOpportunityId("https://www.grants.gov/search-results-detail/363929"), 363929);
assert.equal(grantsGovOpportunityId("https://www.ukri.org/opportunity/1"), null);
assert.equal(grantsGovRecordStatus({ opportunityTitle: "Marine grant", ost: "POSTED" }).status, "live");
assert.equal(grantsGovRecordStatus({ opportunityTitle: "Marine grant", ost: "FORECASTED" }).status, "live");
assert.equal(grantsGovRecordStatus({ opportunityTitle: "Marine grant", ost: "ARCHIVED" }).status, "expired");
assert.equal(grantsGovRecordStatus({ opportunityTitle: "Marine grant", ost: "Closed" }).status, "expired");
assert.equal(grantsGovRecordStatus({}).status, "dead");
console.log("pipeline guards: ok");
