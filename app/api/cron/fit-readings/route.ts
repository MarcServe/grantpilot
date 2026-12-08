import { NextResponse } from "next/server";

import { runWithCronLog } from "@/lib/cron-run-log";
import { runFitReadingQueue } from "@/lib/fit-readings-job";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/cron/fit-readings
 * Reads the funder's page for a small batch of grants that have no reading yet.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const limit = Math.max(1, Math.min(30, Number(process.env.FIT_READINGS_BATCH_SIZE ?? 12)));
    const result = await runWithCronLog(
      { jobName: "Funder Page Fit Readings", route: "/api/cron/fit-readings", trigger: "vercel" },
      async () => {
        const run = await runFitReadingQueue(getSupabaseAdmin(), { limit });
        // The log keeps counts and outcomes, not the readings themselves.
        return { checked: run.checked, fetched: run.fetched, read: run.read, notes: run.notes, grants: run.outcomes.filter((outcome) => outcome.note !== "page needs scripts to read").map((outcome) => ({ id: outcome.grantId, note: outcome.note })) };
      },
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/fit-readings]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Fit readings failed" }, { status: 500 });
  }
}
