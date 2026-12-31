import assert from "node:assert/strict";
import { calendlyLink, normaliseWebsite } from "@/components/marketing/book-call-form";

assert.equal(normaliseWebsite("yourbusiness.co.uk"), "https://yourbusiness.co.uk/");
assert.equal(normaliseWebsite("  http://example.com/about "), "http://example.com/about");
assert.equal(normaliseWebsite(""), null);
assert.equal(normaliseWebsite("not a site"), null, "spaces aren't a website");
assert.equal(normaliseWebsite("localhost"), null, "needs a real domain");
assert.equal(
  calendlyLink("https://calendly.com/example/30min", "https://yourbusiness.co.uk/"),
  "https://calendly.com/example/30min?a1=https%3A%2F%2Fyourbusiness.co.uk%2F",
);
assert.match(calendlyLink("https://calendly.com/example/30min?hide_gdpr_banner=1", "https://a.co.uk/"), /hide_gdpr_banner=1&a1=/, "keeps existing options");
console.log("book a call: ok");
