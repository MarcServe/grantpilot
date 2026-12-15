import { Activity } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseAdmin } from "@/lib/supabase";

/** The Hobby plan's monthly executions. Set INNGEST_MONTHLY_RUN_LIMIT after a plan change. */
function monthlyLimit(): number {
  const raw = Number(process.env.INNGEST_MONTHLY_RUN_LIMIT ?? 50_000);
  return Number.isFinite(raw) && raw > 0 ? raw : 50_000;
}

/**
 * Admin: Inngest runs this calendar month, from our own run log (every Inngest job writes to it),
 * against the plan limit, with the jobs using the most. An early warning, not Inngest's own meter,
 * whose billing cycle may start on a different day.
 */
export async function InngestUsage() {
  const db = getSupabaseAdmin();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const counts = new Map<string, number>();
  let total = 0;
  let failed = false;
  for (let from = 0; from < 200_000; from += 1000) {
    const { data, error } = await db.from("CronRunLog").select("job_name").eq("trigger", "inngest").gte("started_at", monthStart).range(from, from + 999);
    if (error) { failed = true; break; }
    for (const row of data ?? []) {
      counts.set(row.job_name, (counts.get(row.job_name) ?? 0) + 1);
      total++;
    }
    if (!data || data.length < 1000) break;
  }
  const limit = monthlyLimit();
  const day = now.getUTCDate();
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const projected = Math.round((total / Math.max(day, 1)) * daysInMonth);
  const share = Math.round((projected / limit) * 100);
  const tone = share >= 90 ? "border-red-200 bg-red-50/60" : share >= 70 ? "border-amber-200 bg-amber-50/60" : "";
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <Card className={`min-w-0 overflow-hidden ${tone}`}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Activity className="h-4 w-4 text-blue-600" />
          Background job usage (Inngest)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {failed ? (
          <p className="text-muted-foreground">Could not read the run log.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div><div className="text-2xl font-bold">{total.toLocaleString("en-GB")}</div><div className="text-xs text-muted-foreground">runs this month so far</div></div>
              <div><div className="text-2xl font-bold">{share}%</div><div className="text-xs text-muted-foreground">projected {projected.toLocaleString("en-GB")} of {limit.toLocaleString("en-GB")}</div></div>
            </div>
            {share >= 70 && <p className="font-medium text-amber-800">On course to pass {share >= 90 ? "the" : "70% of the"} monthly limit. Check the jobs below.</p>}
            <ul className="space-y-1 text-xs">
              {top.map(([job, runs]) => (
                <li key={job} className="flex justify-between gap-2"><span className="truncate">{job}</span><span className="font-semibold">{runs.toLocaleString("en-GB")}</span></li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">From our own job log; Inngest&apos;s billing cycle may start on a different day.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
