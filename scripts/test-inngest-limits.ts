import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { INNGEST_PLAN_CONCURRENCY_LIMIT, inngestJobsEnabled, withinInngestPlan } from "../lib/inngest-limits";

assert.equal(withinInngestPlan(25), 5);
assert.equal(withinInngestPlan(3), 3);
assert.equal(withinInngestPlan(0), 1);
assert.equal(withinInngestPlan(Number.NaN), 1);

// No function may declare a literal concurrency above the plan limit: one is enough for
// Inngest to reject the sync of every function in the app.
const dir = path.join(process.cwd(), "inngest");
for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".ts"))) {
  const source = fs.readFileSync(path.join(dir, file), "utf8");
  for (const match of source.matchAll(/concurrency:\s*(?:\{\s*limit:\s*)?(\d+)/g)) {
    assert.ok(Number(match[1]) <= INNGEST_PLAN_CONCURRENCY_LIMIT, `${file} declares concurrency ${match[1]}`);
  }
  for (const match of source.matchAll(/_CONCURRENCY\s*=\s*([^;]+);/g)) {
    assert.ok(match[1].trim().startsWith("withinInngestPlan("), `${file}: concurrency constant is not capped: ${match[1].slice(0, 60)}`);
  }
}
// Only production and a developer's machine register jobs; previews share the live database.
assert.equal(inngestJobsEnabled("production"), true);
assert.equal(inngestJobsEnabled(undefined), true);
assert.equal(inngestJobsEnabled(""), true);
assert.equal(inngestJobsEnabled("preview"), false);
assert.equal(inngestJobsEnabled("development"), false);
assert.match(fs.readFileSync(path.join(process.cwd(), "app/api/inngest/route.ts"), "utf8"), /functions: !inngestJobsEnabled\(\) \? \[\] :/);
console.log("inngest limits: ok");
