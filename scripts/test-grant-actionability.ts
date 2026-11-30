import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getGrantFreshnessStatus } from "../lib/grant-freshness";
import {
  getGrantActionabilityStatus,
  verifyGrantActionable,
  type GrantActionabilityInput,
} from "../lib/grant-actionability";
import { checkUrlHealth } from "../lib/url-health-check";

const now = new Date("2026-06-01T12:00:00Z");

const urlHealthSource = readFileSync("lib/url-health-check.ts", "utf8");
assert.match(
  urlHealthSource,
  /\.order\("url_checked_at", \{ ascending: true, nullsFirst: true \}\)/,
  "URL sweep should prioritize never-checked and oldest-checked grants."
);

function freshness(grant: GrantActionabilityInput) {
  return getGrantFreshnessStatus(grant, now);
}

assert.equal(
  freshness({
    name: "Archived grant",
    eligibility: "Deadline for applications is 16 January 2015.",
  }).usable,
  false,
  "past application deadline text should be stale"
);

assert.equal(
  freshness({
    name: "CareerTech Challenge Fund",
    eligibility:
      "Apply to the CareerTech Challenge Fund by 2pm 9th December 2019. Shortlisted applicants will be informed in January 2020 and successful applicants in late February 2020.",
  }).usable,
  false,
  "2019 CareerTech application window should be stale"
);

assert.equal(
  freshness({
    name: "Inclusive Technology Prize",
    eligibility:
      "The winner of the £50,000 contract will be announced in March 2016. Deadline for applications is 16 January 2015.",
  }).usable,
  false,
  "archived competition timing near an application deadline should be stale"
);

assert.equal(
  freshness({
    name: "Current UK grant",
    deadline: "2026-12-15",
    eligibility: "Open to UK registered SMEs.",
  }).usable,
  true,
  "future explicit deadline should stay usable"
);

const unknownNoDeadline = getGrantActionabilityStatus(
  {
    name: "Unknown deadline grant",
    applicationUrl: "https://example.com/grants/current",
    url_status: "unknown",
    eligibility: "Open to UK businesses.",
  },
  now
);
assert.equal(unknownNoDeadline.usable, true, "unknown deadline grants remain displayable before live verification");
assert.equal(unknownNoDeadline.requiresLiveVerification, true, "unknown deadline grants require notification preflight");

async function main() {
  let updatePayload: Record<string, unknown> | null = null;
  const mockSupabase = {
    from: () => ({
      update: (values: Record<string, unknown>) => {
        updatePayload = values;
        return {
          eq: async () => ({ error: null }),
        };
      },
    }),
  };

  const expiredAfterPreflight = await verifyGrantActionable(
    {
      id: "grant-1",
      name: "Unknown deadline grant",
      applicationUrl: "https://example.com/grants/archive",
      url_status: "unknown",
      eligibility: "Open to UK businesses.",
    },
    {
      now,
      supabase: mockSupabase,
      check: async () => ({
        status: "expired",
        httpStatus: 200,
        reason: "Programme appears closed/expired",
      }),
    }
  );
  assert.equal(expiredAfterPreflight.usable, false, "expired live preflight should block notification");
  assert.ok(updatePayload, "expired preflight should persist URL status");
  assert.equal((updatePayload as Record<string, unknown>).url_status, "expired", "expired preflight should persist URL status");

  let liveCheckCount = 0;
  const futureDeadline = await verifyGrantActionable(
    {
      id: "grant-2",
      name: "Future deadline grant",
      applicationUrl: "https://example.com/grants/open",
      deadline: "2026-12-15",
      url_status: "unknown",
      eligibility: "Open to UK businesses.",
    },
    {
      now,
      check: async () => {
        liveCheckCount += 1;
        return { status: "expired", httpStatus: 200, reason: "Should not run" };
      },
    }
  );
  assert.equal(futureDeadline.usable, true, "future deadline grant should stay actionable");
  assert.equal(liveCheckCount, 0, "future deadline grant should not spend live preflight");

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET").toUpperCase() === "HEAD") {
        return new Response("", { status: 200 });
      }
      const filler = " current guidance ".repeat(7000);
      return new Response(
        `<html><body>${filler}<main><h1>Technology Grants | Innovation & Development</h1><p>Apply to the Technology Grants: Innovation and Development fund by 5pm 9th December 2019. Applications are now closed.</p></main></body></html>`,
        { status: 200, headers: { "content-type": "text/html" } }
      );
    }) as typeof fetch;

    const deepExpiredPage = await checkUrlHealth("https://example.com/technology-grants", {
      name: "Technology Grants Innovation and Development",
      funder: "Example Funder",
      eligibility: "Open to UK technology SMEs.",
    });
    assert.equal(
      deepExpiredPage.status,
      "expired",
      "URL health should detect grant-specific expired wording even when it appears deep in the page and the title is not an exact string match."
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  try {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const response = new Response((init?.method ?? "GET").toUpperCase() === "HEAD" ? "" : "<html><body>Grant search results</body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
      Object.defineProperty(response, "url", {
        value: "https://www.grantsonline.org.uk/grants-search",
      });
      return response;
    }) as typeof fetch;

    const aggregatorRedirect = await checkUrlHealth("https://example-funder.org/redirected-grant", {
      name: "Redirected grant",
      funder: "Example Funder",
      eligibility: "Open to UK technology SMEs.",
    });
    assert.equal(
      aggregatorRedirect.status,
      "dead",
      "URL health should treat redirects to grant aggregators as non-actionable links."
    );
    assert.match(aggregatorRedirect.reason, /grant directory|funding finder/i);
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log("grant actionability checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

// A grant is only shown, matched or emailed when its closing date is known and still ahead.
{
  const { isGrantRecommendableNow } = require("../lib/grant-actionability") as typeof import("../lib/grant-actionability");
  const fixedNow = new Date("2026-11-30T12:00:00Z");
  const base = { name: "Regional Product Development Grant", applicationUrl: "https://example.org/grant", url_status: "live" };
  assert.equal(isGrantRecommendableNow({ ...base, deadline: "2026-12-15" }, fixedNow), true, "future deadline is recommendable");
  assert.equal(isGrantRecommendableNow({ ...base, deadline: "2026-11-30" }, fixedNow), true, "closing today is still recommendable");
  assert.equal(isGrantRecommendableNow({ ...base, deadline: null }, fixedNow), false, "no deadline is never recommendable");
  assert.equal(isGrantRecommendableNow({ ...base, deadline: "2026-11-01" }, fixedNow), false, "past deadline is never recommendable");
  assert.equal(isGrantRecommendableNow({ ...base, deadline: "2026-12-15", url_status: "dead" }, fixedNow), false, "a dead link is never recommendable");
  console.log("known-deadline rule tests passed");
}
