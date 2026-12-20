import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { checkUsageLimit, recordUsage } from "@/lib/plan-check";
import { normaliseCompanyNumber } from "@/lib/company-record";
import { BusinessCheckError, runBusinessCheck } from "@/lib/business-check/run";
import { isFresh, isMissingCheckTable, latestCheck, saveCheck } from "@/lib/business-check/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const schema = z.object({
  companyNumber: z.string().trim().max(20).optional(),
  audience: z.enum(["self", "adviser"]).default("self"),
  /** Run again even when a recent check exists (counts against the monthly limit). */
  refresh: z.boolean().optional(),
});

/**
 * POST /api/business-check
 * Runs the "before you apply" business check from public records. "self" checks the business's
 * own company (its Business DNA company number); "adviser" checks any company number.
 * A recent check of the same company is returned instead of running again.
 */
export async function POST(req: Request) {
  try {
    const { orgId, profile, user } = await getActiveOrg();
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Check the company number and try again." }, { status: 400 });
    const { audience, refresh } = parsed.data;
    const profileId = audience === "self" ? (profile as { id?: string } | null)?.id ?? null : null;

    const rawNumber =
      parsed.data.companyNumber ||
      (audience === "self" ? String((profile as { registrationNumber?: string | null } | null)?.registrationNumber ?? "") : "");
    const companyNumber = normaliseCompanyNumber(rawNumber);
    if (!companyNumber) {
      return NextResponse.json(
        { error: audience === "self" ? "Add your Companies House number to your Business DNA first." : "Enter a valid Companies House number." },
        { status: 400 },
      );
    }

    // Reuse a recent check of the same company: no new run, no usage.
    const recent = await latestCheck(orgId, { companyNumber, audience, profileId: profileId ?? undefined });
    if (recent && isFresh(recent) && !refresh) return NextResponse.json({ check: recent, reused: true });

    const usage = await checkUsageLimit(orgId, "business_check");
    if (!usage.allowed) {
      return NextResponse.json(
        { error: "You've used this month's business checks on your plan. Upgrade for more, or wait until next month.", code: "LIMIT_REACHED", upgradeHref: "/billing" },
        { status: 402 },
      );
    }

    const result = await runBusinessCheck(companyNumber, audience);
    let check;
    try {
      check = await saveCheck(result, { organisationId: orgId, profileId, createdById: (user as { id?: string } | null)?.id ?? null });
    } catch (error) {
      if (isMissingCheckTable(error as { code?: string; message?: string })) {
        return NextResponse.json({ error: "The business check isn't switched on yet. Please try again later." }, { status: 503 });
      }
      throw error;
    }
    await recordUsage(orgId, "business_check");
    return NextResponse.json({ check, reused: false, remaining: Number.isFinite(usage.remaining) ? usage.remaining - 1 : null });
  } catch (error) {
    if (error instanceof BusinessCheckError) {
      return NextResponse.json({ error: error.message }, { status: error.code === "not_found" ? 404 : 400 });
    }
    const authResponse = signInErrorResponse(error, "run a business check");
    if (authResponse) return authResponse;
    console.error("[BUSINESS_CHECK]", error);
    return NextResponse.json({ error: "We couldn't finish the check just now. Please try again." }, { status: 500 });
  }
}
