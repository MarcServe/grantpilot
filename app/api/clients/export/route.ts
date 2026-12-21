import { NextResponse } from "next/server";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { homeMembership } from "@/lib/account-type";
import { clientsCsv, loadAdviserClients, sortClients } from "@/lib/adviser-clients";

export const dynamic = "force-dynamic";

/** GET /api/clients/export?cohort= — the adviser's client list as CSV, for reporting. */
export async function GET(req: Request) {
  try {
    const { user } = await getActiveOrg();
    const own = homeMembership(user.memberships);
    if (!own?.organisationId) return NextResponse.json({ error: "We couldn't find your account." }, { status: 400 });
    const advised = (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
    const cohort = new URL(req.url).searchParams.get("cohort");
    let rows = sortClients(await loadAdviserClients(String(own.organisationId), advised), "name");
    if (cohort) rows = rows.filter((row) => row.cohort === cohort);
    const date = new Date().toISOString().slice(0, 10);
    const file = `grantscopilot-clients${cohort ? `-${cohort.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}` : ""}-${date}.csv`;
    // A byte-order mark so Excel reads £ and accents correctly.
    return new NextResponse(`\uFEFF${clientsCsv(rows)}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const signIn = signInErrorResponse(error, "export your clients");
    if (signIn) return signIn;
    console.error("[clients/export]", error);
    return NextResponse.json({ error: "Could not export your clients." }, { status: 500 });
  }
}
