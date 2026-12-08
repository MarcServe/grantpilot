import { Timer } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseAdmin } from "@/lib/supabase";
import { TIME_BANDS, isMissingTimeReportTable, labelForBand, summariseTimeReports, type TimeReportRow } from "@/lib/application-time";

/** Admin: the "Time to apply" estimate against what businesses reported after submitting. */
export async function TimeEstimateAccuracy() {
  const { data, error } = await getSupabaseAdmin()
    .from("ApplicationTimeReport")
    .select("reported_band, estimate_label")
    .order("created_at", { ascending: false })
    .limit(2000);
  const missing = isMissingTimeReportTable(error);
  const summary = summariseTimeReports((data ?? []) as TimeReportRow[]);
  const percent = (n: number) => (summary.compared ? Math.round((n / summary.compared) * 100) : 0);

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Timer className="h-4 w-4 text-blue-600" />
          Time to apply: estimate vs reality
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {missing ? (
          <p className="text-muted-foreground">Not set up yet: run migration 075 (ApplicationTimeReport) in Supabase.</p>
        ) : error ? (
          <p className="text-muted-foreground">Could not load time reports.</p>
        ) : summary.compared === 0 ? (
          <p className="text-muted-foreground">No reports yet. Businesses are asked how long an application took after they mark it submitted.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div><div className="text-2xl font-bold">{summary.compared}</div><div className="text-xs text-muted-foreground">reports</div></div>
              <div><div className="text-2xl font-bold">{percent(summary.withinOne)}%</div><div className="text-xs text-muted-foreground">within one band ({percent(summary.exact)}% exact)</div></div>
              <div>
                <div className="text-2xl font-bold">{summary.over > summary.under ? "Too high" : summary.under > summary.over ? "Too low" : "Balanced"}</div>
                <div className="text-xs text-muted-foreground">{summary.over} over · {summary.under} under</div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-2 font-medium">We said</th>
                    {TIME_BANDS.map((band) => <th key={band.key} className="px-1 py-1 text-center font-medium">{band.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {summary.matrix.map((row) => (
                    <tr key={row.estimate} className="border-t">
                      <td className="py-1 pr-2 font-medium">{labelForBand(row.estimate)} <span className="text-muted-foreground">({row.total})</span></td>
                      {TIME_BANDS.map((band) => (
                        <td key={band.key} className={`px-1 py-1 text-center ${band.key === row.estimate ? "font-bold text-green-700" : ""}`}>{row.counts[band.key] || ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">Rows are our estimate; columns are what businesses reported. Green is a match.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
