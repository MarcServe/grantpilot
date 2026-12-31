import assert from "node:assert/strict";
import { MAX_CALL_NOTIFY_EMAILS, parseEmailList } from "@/lib/site-settings";

assert.deepEqual(parseEmailList(""), { emails: [] }, "empty clears");
assert.deepEqual(parseEmailList(" Adviser@Example.com , team@example.co.uk;adviser@example.com\nthird@x.io "), { emails: ["adviser@example.com", "team@example.co.uk", "third@x.io"] }, "separators, case and duplicates");
assert.match((parseEmailList("not-an-email") as { error: string }).error, /isn't an email/);
assert.match((parseEmailList("a@b") as { error: string }).error, /isn't an email/, "needs a domain");
assert.match((parseEmailList("x <a@b.com>") as { error: string }).error, /isn't an email/, "no display names");
const many = Array.from({ length: MAX_CALL_NOTIFY_EMAILS + 1 }, (_, i) => `p${i}@example.com`).join(",");
assert.match((parseEmailList(many) as { error: string }).error, /up to 5/);
console.log("site settings: ok");
