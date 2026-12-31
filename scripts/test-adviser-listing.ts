import assert from "node:assert/strict";
import {
  cleanListing,
  coversRegion,
  listingDecisionEmail,
  rankAdvisersForGrant,
  regionsForGrant,
  specialismsForGrant,
  statusAfterSave,
  type AdviserCard,
} from "../lib/adviser-specialisms";

const bio = "We help manufacturers win Innovate UK and Made Smarter funding, start to finish.";

// Cleaning a listing
{
  const ok = cleanListing({ specialisms: ["innovation", "innovation", "made_up", "manufacturing"], regions: ["west_midlands"], bio: `  ${bio}  `, acceptingClients: true });
  assert.ok("listing" in ok);
  if ("listing" in ok) {
    assert.deepEqual(ok.listing.specialisms, ["innovation", "manufacturing"], "duplicates and unknown areas dropped");
    assert.equal(ok.listing.bio, bio, "bio trimmed");
  }
  const uk = cleanListing({ specialisms: ["export"], regions: ["london", "uk"], bio, acceptingClients: undefined });
  assert.ok("listing" in uk && uk.listing.regions.length === 1 && uk.listing.regions[0] === "uk", "anywhere in the UK replaces individual regions");
  assert.ok("listing" in uk && uk.listing.acceptingClients === true, "accepting clients by default");
  assert.match((cleanListing({ specialisms: [], regions: ["uk"], bio, acceptingClients: true }) as { error: string }).error, /at least one grant area/);
  assert.match(
    (cleanListing({ specialisms: ["innovation", "net_zero", "export", "digital", "creative", "skills"], regions: ["uk"], bio, acceptingClients: true }) as { error: string }).error,
    /up to 5/
  );
  assert.match((cleanListing({ specialisms: ["export"], regions: [], bio, acceptingClients: true }) as { error: string }).error, /where you work/);
  assert.match((cleanListing({ specialisms: ["export"], regions: ["uk"], bio: "Short", acceptingClients: true }) as { error: string }).error, /at least 40/);
  assert.match((cleanListing({ specialisms: ["export"], regions: ["uk"], bio: "x".repeat(601), acceptingClients: true }) as { error: string }).error, /under 600/);
  console.log("clean listing: ok");
}

// Approval status
{
  assert.equal(statusAfterSave(null), "pending", "a first save goes for approval");
  assert.equal(statusAfterSave("rejected"), "pending", "a save after a decline goes for approval again");
  assert.equal(statusAfterSave("pending"), "pending");
  assert.equal(statusAfterSave("approved"), "approved", "an approved adviser stays listed when they edit");
  console.log("listing status: ok");
}

// Which grant areas a grant falls in
{
  assert.deepEqual(specialismsForGrant({ title: "Innovate UK Smart Grants", sectors: [], description: "" }).slice(0, 1), ["innovation"]);
  assert.ok(specialismsForGrant({ title: "Green Business Grant", sectors: ["Energy"], description: "Cut carbon emissions" }).includes("net_zero"));
  assert.ok(specialismsForGrant({ title: "Export Support Fund", sectors: [], description: "" }).includes("export"));
  assert.deepEqual(specialismsForGrant({ title: "Small Business Fund", sectors: [], description: "" }), [], "no area from a generic title");
  assert.ok(!specialismsForGrant({ title: "Scotland and England Business Fund", description: "" }).includes("agriculture"), "England/Scotland don't read as farming land");
  assert.ok(!specialismsForGrant({ title: "Careers Fund", description: "" }).includes("health"), "careers isn't health care");
  console.log("grant areas: ok");
}

// Regions
{
  assert.deepEqual(regionsForGrant(["Greater Manchester"]), ["north_west"]);
  assert.deepEqual(regionsForGrant(["Wales"]), ["wales"]);
  assert.deepEqual(regionsForGrant(["United Kingdom"]), [], "UK-wide grants have no specific region");
  assert.deepEqual(regionsForGrant(null), []);
  assert.equal(coversRegion(["uk"], ["wales"]), true, "UK-wide advisers cover everywhere");
  assert.equal(coversRegion(["london"], ["wales"]), false);
  assert.equal(coversRegion(["london"], []), true, "no region filter matches everyone");
  console.log("regions: ok");
}

// Ranking advisers for a grant
{
  const card = (name: string, specialisms: string[], regions: string[]): AdviserCard => ({ organisationId: name, name, logoUrl: null, bio, specialisms: specialisms as AdviserCard["specialisms"], regions: regions as AdviserCard["regions"], bookingUrl: null });
  const advisers = [
    card("Zeta UK", ["innovation"], ["uk"]),
    card("Alpha Wales", ["innovation", "manufacturing"], ["wales"]),
    card("Beta London", ["innovation"], ["london"]),
    card("Gamma Exports", ["export"], ["uk"]),
  ];
  const ranked = rankAdvisersForGrant(advisers, ["innovation", "manufacturing"], ["wales"]);
  assert.deepEqual(ranked.map((a) => a.name), ["Alpha Wales", "Zeta UK"], "most shared areas first; advisers outside the region and with no shared area left out");
  const local = rankAdvisersForGrant(advisers, ["innovation"], ["wales"]);
  assert.deepEqual(local.map((a) => a.name), ["Alpha Wales", "Zeta UK"], "a local adviser comes before a UK-wide one");
  assert.deepEqual(rankAdvisersForGrant(advisers, ["innovation"], [], 2).map((a) => a.name), ["Alpha Wales", "Beta London"], "limit and stable name order");
  assert.deepEqual(rankAdvisersForGrant(advisers, [], []), [], "no suggestions when the grant's area is unknown");
  console.log("adviser ranking: ok");
}

// Decision emails
{
  const approved = listingDecisionEmail({ decision: "approved", adviserName: "North & <Co>", appUrl: "https://www.grantscopilot.com/" });
  assert.equal(approved.subject, "Your GrantsCopilot adviser listing is live");
  assert.match(approved.html, /North &amp; &lt;Co&gt; is now listed/);
  assert.match(approved.html, /href="https:\/\/www\.grantscopilot\.com\/settings"/);
  const declined = listingDecisionEmail({ decision: "rejected", adviserName: "North", reason: "Please add <your> website", appUrl: "https://x" });
  assert.match(declined.html, /Our note: “Please add &lt;your&gt; website”/);
  assert.doesNotMatch(listingDecisionEmail({ decision: "rejected", adviserName: "North", reason: "  ", appUrl: "https://x" }).html, /Our note/);
  console.log("decision emails: ok");
}

console.log("adviser listing: all checks passed");
