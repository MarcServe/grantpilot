import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { ADVISER_BLOCKED_MESSAGE, canAct } from "@/lib/permissions";
import { getSupabaseAdmin } from "@/lib/supabase";
import { notifyOrgMembers } from "@/lib/notify";
import { markGrantUserState } from "@/lib/grant-user-state";

const submitSchema = z.object({
  applicationId: z.string().min(1),
  confirmed: z.literal(true),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { orgId, role } = await getActiveOrg();
    if (!canAct(role, "submit_application")) return NextResponse.json({ error: ADVISER_BLOCKED_MESSAGE }, { status: 403 });

    const body = await req.json();
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input. You must confirm the checkbox." },
        { status: 400 }
      );
    }

    const { applicationId } = parsed.data;

    const supabase = getSupabaseAdmin();

    let { data: application } = await supabase
      .from("Application")
      .select("id, status, grantId, profileId")
      .eq("id", applicationId)
      .eq("organisationId", orgId)
      .maybeSingle();

    if (!application) {
      const alt = await supabase
        .from("Application")
        .select("id, status, grantId, profileId")
        .eq("id", applicationId)
        .eq("organisation_id", orgId)
        .maybeSingle();
      application = alt.data ?? null;
    }

    if (!application) {
      return NextResponse.json(
        { error: "Application not found" },
        { status: 404 }
      );
    }

    if (application.status === "SUBMITTED") {
      return NextResponse.json(
        { error: "Application already submitted" },
        { status: 400 }
      );
    }
    const publicId = `grantapp_${applicationId}`;

    const { data: session } = await supabase
      .from("cu_sessions")
      .select("id, status")
      .eq("public_id", publicId)
      .single();

    if (!session) {
      return NextResponse.json(
        { error: "Execution session not found" },
        { status: 404 }
      );
    }

    const { data: appWithGrant } = await supabase
      .from("Application")
      .select("id, grantId, profileId, Grant(applicationUrl, name)")
      .eq("id", applicationId)
      .single();

    const grant = (appWithGrant as { Grant?: { applicationUrl?: string; name?: string } | { applicationUrl?: string; name?: string }[] } | null)?.Grant;
    const grantObj = Array.isArray(grant) ? grant[0] : grant;
    const grantUrl = grantObj?.applicationUrl ?? "";
    const grantName = grantObj?.name ?? "Grant";

    await supabase.from("cu_session_items").insert({
      session_id: session.id,
      task_type: "grant_application",
      action: "submit_application",
      status: "pending",
      grant_url: grantUrl || null,
      grant_name: grantName || null,
    });

    if (session.status === "completed") {
      await supabase
        .from("cu_sessions")
        .update({ status: "resumed" })
        .eq("id", session.id);
    }

    await supabase
      .from("Application")
      .update({ status: "APPROVED" })
      .eq("id", applicationId);

    const appMeta = appWithGrant as { grantId?: string | null; profileId?: string | null } | null;
    if (appMeta?.grantId && appMeta.profileId) {
      await markGrantUserState(supabase, {
        organisationId: orgId,
        profileId: appMeta.profileId,
        grantId: appMeta.grantId,
        status: "applied",
      }).catch((error) => {
        console.warn("[APPLICATION_SUBMIT] Could not mark grant applied", error instanceof Error ? error.message : error);
      });
    }

    notifyOrgMembers(orgId, "application_submitted", {
      grantName: grantName ?? "Grant",
      applicationId: applicationId,
    }).catch(console.error);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[APPLICATION_SUBMIT]", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
