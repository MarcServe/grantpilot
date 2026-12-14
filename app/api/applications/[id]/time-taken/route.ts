import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isMissingTimeReportTable, isTimeBand } from "@/lib/application-time";
import { GRANT_FIT_PREVIEW_SELECT_WITH_DECISION, getGrantFitPreviews, type GrantFitPreviewGrant } from "@/lib/grant-fit-preview";

export const dynamic = "force-dynamic";

const schema = z.object({ band: z.string().refine(isTimeBand, "Unknown time band") });

/**
 * POST /api/applications/[id]/time-taken
 * Records how long a submitted application really took, next to the "Time to apply" estimate
 * GrantsCopilot would show this business for that grant now.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { orgId } = await getActiveOrg();
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Choose how long it took." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: application } = await db
      .from("Application")
      .select("id, grantId, profileId, status")
      .eq("id", id)
      .eq("organisationId", orgId)
      .maybeSingle();
    if (!application?.grantId) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    if (application.status !== "SUBMITTED") return NextResponse.json({ error: "Mark the application submitted first." }, { status: 400 });

    // The estimate this business would see for this grant, worked out as the grant page does.
    let estimate: { label: string | null; minutes: number | null } = { label: null, minutes: null };
    const [{ data: grant }, { data: profile }] = await Promise.all([
      db.from("Grant").select(`${GRANT_FIT_PREVIEW_SELECT_WITH_DECISION}, deadlineType`).eq("id", application.grantId).maybeSingle(),
      application.profileId ? db.from("BusinessProfile").select("*").eq("id", application.profileId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (grant) {
      const previews = await getGrantFitPreviews({ supabase: db, organisationId: orgId, profile: profile as Record<string, unknown> | null, grants: [grant as unknown as GrantFitPreviewGrant] });
      const effort = previews[application.grantId]?.effort;
      estimate = { label: effort?.estimatedTimeLabel ?? null, minutes: effort?.workMinutes ?? null };
    }

    const now = new Date().toISOString();
    const { error } = await db.from("ApplicationTimeReport").upsert(
      {
        organisation_id: orgId,
        profile_id: application.profileId ?? null,
        grant_id: application.grantId,
        application_id: application.id,
        reported_band: parsed.data.band,
        estimate_label: estimate.label,
        estimate_minutes: estimate.minutes,
        updated_at: now,
      },
      { onConflict: "organisation_id,grant_id" },
    );
    if (error) {
      if (isMissingTimeReportTable(error)) return NextResponse.json({ error: "Time reports are not set up yet." }, { status: 503 });
      throw new Error(error.message);
    }
    return NextResponse.json({ ok: true, band: parsed.data.band, estimate: estimate.label });
  } catch (error) {
    const signIn = signInErrorResponse(error, "record how long it took");
    if (signIn) return signIn;
    console.error("[application-time-taken]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not save your answer." }, { status: 500 });
  }
}
