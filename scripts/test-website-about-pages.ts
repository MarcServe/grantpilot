import assert from "node:assert/strict";
import { aboutPageLinks } from "../lib/website-intelligence";
import { resolveGrantCurrency } from "../lib/grant-currency";

const html = `<a href="/">Home</a><a href="/about-us/">About</a><a href="https://shop.test/services">Services</a>
<a href="/blog/about-our-trip-to-leeds-and-back-again">Post</a><a href="https://other.test/about">Other</a>
<a href="/contact">Contact</a><a href="/about.pdf">PDF</a><a href="/what-we-do">What we do</a>`;
assert.deepEqual(aboutPageLinks(html, "https://shop.test/"), ["https://shop.test/about-us", "https://shop.test/services"]);
assert.deepEqual(aboutPageLinks("<a href='/contact'>x</a>", "https://shop.test/"), []);
assert.deepEqual(aboutPageLinks(html, "not a url"), []);

// Currency: the funder's own area is the last resort, and only when it is one currency area.
assert.equal(resolveGrantCurrency({ funderLocations: ["UK"] }), "GBP");
assert.equal(resolveGrantCurrency({ funderLocations: ["EU"] }), "EUR");
assert.equal(resolveGrantCurrency({ funderLocations: ["UK", "EU", "Global"] }), null);
assert.equal(resolveGrantCurrency({ funderLocations: [] }), null);
assert.equal(resolveGrantCurrency({ funderLocations: ["UK"], description: "Awards of up to €50,000" }), "EUR");
assert.equal(resolveGrantCurrency({ funderLocations: ["UK"], description: "£10,000 or €12,000" }), null);
assert.equal(resolveGrantCurrency({ funderLocations: ["US", "UK", "EU", "Global"], regions: ["England", "Wales"] }), "GBP");
assert.equal(resolveGrantCurrency({ funderLocations: ["US", "UK", "EU"], regions: ["Bristol"], funderSiteHost: "bristolbid.co.uk" }), "GBP");
assert.equal(resolveGrantCurrency({ applicationUrl: "https://ec.europa.eu/info/funding-tenders/x", regions: ["EU", "UK"] }), "EUR");
assert.equal(resolveGrantCurrency({ funderSiteHost: "ukri.org", regions: ["Global"] }), null);
assert.equal(resolveGrantCurrency({ funderSiteHost: "example.co.uk", regions: ["EU"] }), null);
console.log("website about pages and funder currency: ok");
