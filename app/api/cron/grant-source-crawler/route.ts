import { NextResponse } from "next/server";
import { runDueGrantSources } from "@/lib/grant-sources";
import { runWithCronLog } from "@/lib/cron-run-log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Sources crawled per hourly run: about 200 are due a day, at roughly 5 seconds each. */
function cronSourceLimit(): number {
  const raw = Number(process.env.GRANT_SOURCE_CRON_LIMIT ?? 12);
  return Number.isFinite(raw) && raw > 0 ? Math.min(30, Math.max(1, Math.floor(raw))) : 12;
}

/** Stop starting new sources after this long, leaving time to finish the one in progress. */
const TIME_BUDGET_MS = 220_000;

/**
 * GET /api/cron/grant-source-crawler (hourly, Vercel Cron)
 * Crawls due grant_sources here, inside this request. It used to send one background event
 * per source, from this route and from a second hourly Inngest schedule, which used most of
 * the Inngest plan's monthly runs.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runWithCronLog(
      { jobName: "Grant Source Registry Crawler", route: "/api/cron/grant-source-crawler", trigger: "vercel" },
      async () => {
        const run = await runDueGrantSources({ limit: cronSourceLimit(), timeBudgetMs: TIME_BUDGET_MS });
        // Counts only: the per-source results can be long.
        return { dueCount: run.dueCount, attempted: run.attempted, synced: run.synced, created: run.created, updated: run.updated, failed: run.failed };
      },
    );
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    console.error("[cron/grant-source-crawler]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Grant source crawl failed" }, { status: 500 });
  }
}
