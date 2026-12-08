import assert from "node:assert/strict";
import { defaultGrantRegions, funderOutsideUk } from "../lib/constants";
import { resolveGrantCurrency } from "../lib/grant-currency";
import { isUkGrant } from "../lib/fit-readings-job";

// A grant that arrives without regions keeps the UK default only when its funder is not elsewhere.
assert.deepEqual(defaultGrantRegions([]), ["England"]);
assert.deepEqual(defaultGrantRegions(undefined), ["England"]);
assert.deepEqual(defaultGrantRegions(["UK"]), ["England"]);
assert.deepEqual(defaultGrantRegions(["Global"]), ["England"]);
assert.deepEqual(defaultGrantRegions(["US"]), ["United States"]);
assert.deepEqual(defaultGrantRegions(["EU"]), ["Europe (EU)"]);
assert.deepEqual(defaultGrantRegions(["US", "UK"]), ["England"]);

assert.equal(funderOutsideUk(["US"]), true);
assert.equal(funderOutsideUk(["United States"]), true);
assert.equal(funderOutsideUk(["UK"]), false);
assert.equal(funderOutsideUk(["US", "Global"]), false);
assert.equal(funderOutsideUk([]), false);
assert.equal(funderOutsideUk(null), false);

// A US grant left with the old "England" region is neither a UK grant nor paid in pounds.
const oldUsGrant = { regions: ["England"], funderLocations: ["US"], description: "Awards of up to 500,000." };
assert.equal(isUkGrant(oldUsGrant, "https://www.grants.gov/search-results-detail/1"), false);
assert.equal(resolveGrantCurrency(oldUsGrant), null);
// UK grants are unchanged.
assert.equal(resolveGrantCurrency({ regions: ["England"], funderLocations: [], description: "Awards of up to 50,000." }), "GBP");
assert.equal(resolveGrantCurrency({ regions: ["England"], funderLocations: ["UK"] }), "GBP");
assert.equal(isUkGrant({ regions: ["England"], funderLocations: [] }, "https://www.ukri.org/opportunity/x"), true);
// A .uk funder page is UK whatever the record says.
assert.equal(isUkGrant({ funderLocations: ["US"] }, "https://www.gov.uk/guidance/x"), true);

console.log("grant location defaults: ok");
