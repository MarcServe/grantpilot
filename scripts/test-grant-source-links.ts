import assert from "node:assert/strict";
import { resolveGrantSourceLinks, grantWebPage, safeExternalGrantUrl, isDirectFunderUrl } from "../lib/grant-source-links";
import { classifyGrantApplicationUrl, isGrantAggregatorUrl } from "../lib/grant-application-url-quality";
import { loadReviewedGrantDocuments } from "../lib/reviewed-grant-context";
const listing="https://www.startupnetworks.co.uk/links/link/31014-frontier-ai-sme-champions-phase-1/";
const official="https://apply-for-innovation-funding.service.gov.uk/competition/2584/overview/4c7afb5d-4572-4ef2-9507-73ef2dec8ec8";
assert.ok(isGrantAggregatorUrl(listing));
assert.equal(classifyGrantApplicationUrl(listing).quality,"rejected");
const corrected=resolveGrantSourceLinks({id:"c10e491028ac6ce7ca05b7331cd2ca943",detailUrl:listing,applicationUrl:listing,applicationUrlQuality:"verified_direct",directApplicationUrl:listing});
assert.equal(corrected.sourceUrl,official);assert.equal(corrected.applicationUrl,null);assert.equal(corrected.discoveryUrl,listing);assert.equal(corrected.label,"View official grant page");
const known=resolveGrantSourceLinks({detailUrl:listing,applicationUrl:official});
assert.equal(known.sourceUrl,official);assert.equal(known.applicationUrl,null,"guidance page is not automatically a verified application form");
assert.equal(resolveGrantSourceLinks({detailUrl:listing,applicationUrl:"https://forms.office.com/r/abc",directApplicationUrl:"https://forms.office.com/r/abc",applicationUrlQuality:"verified_direct"}).sourceUrl,"https://forms.office.com/r/abc");
assert.equal(resolveGrantSourceLinks({detailUrl:"https://funder.example/programme",applicationUrl:listing}).sourceUrl,"https://funder.example/programme");
assert.equal(resolveGrantSourceLinks({detailUrl:listing}).label,"View discovery listing");
assert.equal(resolveGrantSourceLinks({detailUrl:listing}).sourceUrl,null);
for(const url of ["javascript:alert(1)","https://example.org/screenshot.png","https://example.org/photo.webp?x=1","https://www.grantscopilot.com/grants/abc","https://user:secret@example.org/grant"])assert.equal(grantWebPage(url),null);
assert.equal(resolveGrantSourceLinks({detailUrl:"https://apply-for-innovation-funding.service.gov.uk.evil.example/grant"}).isOfficial,false);
async function main(){
 const old={sourceVersion:"old",sourceUrl:listing,criteria:[],workload:[]};
 const db={from(){return{select(){return this},async in(){return{error:null,data:[{grant_id:"c10e491028ac6ce7ca05b7331cd2ca943",document:old}]}}}}};
 assert.equal((await loadReviewedGrantDocuments(db as never,["c10e491028ac6ce7ca05b7331cd2ca943"])).documents.size,0,"old directory review must not substitute for official source review");
 console.log("Official source correction, source preference, directory labelling, unsafe/image URLs, host spoofing and old-review invalidation passed");
}main().catch(e=>{console.error(e);process.exitCode=1});

// Users are never sent to a third-party grants site, a broker, a blog or a social post.
{
  assert.equal(safeExternalGrantUrl("https://www.gov.uk/guidance/general-export-facility"), "https://www.gov.uk/guidance/general-export-facility");
  assert.equal(safeExternalGrantUrl("https://www.enterprisenation.com/poweringlocalbusinesses/cash-grant/"), "https://www.enterprisenation.com/poweringlocalbusinesses/cash-grant/");
  for (const blocked of [
    "https://govowed.uk/business-grants",
    "https://www.grantup.co.uk/current-grant-opportunities",
    "https://www.fundingagent.co.uk/form?flow=grants",
    "https://granttree.co.uk/startup-business-grants-uk/",
    "https://capitalise.com/gb/insights/business-growth/government-grants",
    "https://www.linkedin.com/pulse/january-2026-new-funding-opportunities",
    "https://lnkd.in/eRzfdwgz",
    "https://www.grantsonline.org.uk/news/20619.html",
    "https://www.grantscopilot.com/grants/abc",
    "not a url",
    "",
    null,
  ]) {
    assert.equal(safeExternalGrantUrl(blocked), null, `${blocked} must not be opened for a user`);
  }
  console.log("direct funder link guard tests passed");
}

// Only the funder's own website is ever opened for a user.
{
  assert.equal(isDirectFunderUrl("https://labs.uk.barclays/digital-growth-grant", "Barclays Eagle Labs"), true);
  assert.equal(isDirectFunderUrl("https://www.british-business-bank.co.uk/finance-options/start-up-loans", "British Business Bank"), true);
  assert.equal(isDirectFunderUrl("https://www.enterprisenation.com/poweringlocalbusinesses/cash-grant/", "Enterprise Nation"), true);
  assert.equal(isDirectFunderUrl("https://www.bristol.gov.uk/business/grants", "Bristol City Council"), true);
  assert.equal(isDirectFunderUrl("https://apply-for-innovation-funding.service.gov.uk/competition/2584/overview", "Innovate UK"), true);
  assert.equal(isDirectFunderUrl("https://www.growthco.uk/what-we-do/innovate-uk-business-growth", "Innovate UK"), false, "A third party describing the funder's scheme is not the funder.");
  assert.equal(isDirectFunderUrl("https://www.healthinnovationoxford.org/news/funding-opportunities", "Innovate UK"), false);
  assert.equal(isDirectFunderUrl("https://govowed.uk/business-grants", "Invest Northern Ireland"), false);
  assert.equal(isDirectFunderUrl("https://www.linkedin.com/pulse/innovate-uk-funding", "Innovate UK"), false);
  assert.equal(isDirectFunderUrl("https://example.com/grants", "Unspecified"), false);
  assert.equal(isDirectFunderUrl("https://example.com/grants", ""), false);

  const viaThirdParty = resolveGrantSourceLinks({
    applicationUrl: "https://www.growthco.uk/what-we-do/innovate-uk-business-growth",
    funder: "Innovate UK",
  });
  assert.equal(viaThirdParty.directUrl, null, "A non-funder page is never offered as an outbound link.");
  const viaFunder = resolveGrantSourceLinks({
    applicationUrl: "https://labs.uk.barclays/digital-growth-grant",
    funder: "Barclays Eagle Labs",
  });
  assert.equal(viaFunder.directUrl, "https://labs.uk.barclays/digital-growth-grant");
  console.log("funder's-own-site link tests passed");
}
