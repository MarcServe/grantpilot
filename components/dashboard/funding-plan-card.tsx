import Link from "next/link";
import { ArrowRight, BarChart3, CheckCircle2, Coins, Users } from "lucide-react";
import { CIRCUMSTANCES, getBlockerCounts, type FundingRoute } from "@/lib/blocker-counts";
import { checklistFor } from "@/lib/circumstances";
import type { FundingSituation } from "@/lib/funding-situation";

const ROUTES: Array<{ key: FundingRoute; label: string; icon: typeof Coins }> = [
  { key: "grant", label: "Grant funding", icon: Coins },
  { key: "finance", label: "Alternative finance", icon: BarChart3 },
  { key: "support", label: "Business support", icon: Users },
];

/**
 * "Your funding plan": the situation the business described when it signed up, the routes that
 * stay open to it (live counts), and what to check first. Shown only when a situation is saved.
 */
export async function FundingPlanCard({ situation }: { situation: FundingSituation }) {
  const counts = await getBlockerCounts().catch(() => null);
  if (!counts || situation.circumstances.length === 0) return null;
  const groups = situation.circumstances.map((id) => ({
    id,
    label: CIRCUMSTANCES.find((item) => item.id === id)?.label ?? id,
    ...counts.byCircumstance[id],
  }));

  return (
    <section aria-labelledby="funding-plan" className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="funding-plan" className="text-lg font-bold tracking-tight text-[#071a3a]">Your funding plan</h2>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {groups.length} {groups.length === 1 ? "circumstance" : "circumstances"}
        </span>
      </div>
      {situation.text && <p className="mt-1 text-sm text-muted-foreground">&ldquo;{situation.text}&rdquo;</p>}
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.id} className="overflow-hidden rounded-xl border">
              <div className="flex items-center justify-between gap-3 bg-emerald-50 px-3 py-2">
                <span className="font-bold text-[#071a3a]">{group.label}</span>
                <span className="text-xs font-bold text-emerald-800">{group.total.toLocaleString("en-GB")} open options</span>
              </div>
              <ul className="divide-y">
                {ROUTES.filter((route) => group.routes[route.key] > 0).map((route) => (
                  <li key={route.key}>
                    <Link href="/grants/eligible" className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-blue-50/70">
                      <route.icon className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                      <span className="flex-1 font-semibold">{route.label}</span>
                      <span className="text-muted-foreground">{group.routes[route.key].toLocaleString("en-GB")}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#071a3a]">Check first</h3>
          <ul className="mt-2 space-y-2">
            {checklistFor(situation.circumstances).map((item) => (
              <li key={item} className="flex gap-2 text-sm">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          <Link href="/grants/eligible" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
            See your matches <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
