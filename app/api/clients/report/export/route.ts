import { NextResponse } from "next/server";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { homeMembership } from "@/lib/account-type";
import { loadImpactReport, presetPeriod, reportCsv } from "@/lib/adviser-report";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { PLAN_CAPABILITY_MESSAGES, planAllows } from "@/lib/plan-features";

export const dynamic = "force-dynamic";

/** GET /api/clients/report/export?period=&cohort= — the results report as CSV. */
export async function GET(req: Request) {
  try {
    const { user } = await getActiveOrg();
    const own = homeMembership(user.memberships);
    if (!own?.organisationId) return NextResponse.json({ error: "We couldn't find your account." }, { status: 400 });
    if (!planAllows(await getOrganisationPlanKey(String(own.organisationId)), "adviser_impact_report")) {
      return NextResponse.json({ error: PLAN_CAPABILITY_MESSAGES.adviser_impact_report }, { status: 403 });
    }
    const advised = (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
    const url = new URL(req.url);
    const period = presetPeriod(url.searchParams.get("period") ?? "this-year");
    const cohort = url.searchParams.get("cohort");
    const report = await loadImpactReport(String(own.organisationId), advised, period, cohort);
    const name = `grantscopilot-results-${period.label.replace(/\s+/g, "-").toLowerCase()}${cohort ? `-${cohort.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}` : ""}.csv`;
    return new NextResponse(`\uFEFF${reportCsv(report)}`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    const signIn = signInErrorResponse(error, "export your results");
    if (signIn) return signIn;
    console.error("[clients/report/export]", error);
    return NextResponse.json({ error: "Could not export the report." }, { status: 500 });
  }
}
