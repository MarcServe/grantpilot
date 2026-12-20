import { NextResponse } from "next/server";
import { runWithCronLog } from "@/lib/cron-run-log";
import { sweepAdviserRequests } from "@/lib/adviser-requests";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/cron/adviser-requests (hourly)
 * Reminds advisers about requests unanswered for 3 days, and closes requests after 7 days.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runWithCronLog({ jobName: "Adviser Requests", route: "/api/cron/adviser-requests", trigger: "vercel" }, () => sweepAdviserRequests());
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/adviser-requests]", error);
    return NextResponse.json({ ok: false, error: "Adviser request sweep failed" }, { status: 500 });
  }
}
