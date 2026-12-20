import { NextResponse } from "next/server";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { cleanFundingSituation, isMissingSituationColumn } from "@/lib/funding-situation";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * POST /api/profile/funding-situation
 * Saves the situation a visitor described on a landing page ("poor credit, trading 6 years")
 * to their Business DNA after they sign up. Never overwrites one that is already saved.
 */
export async function POST(req: Request) {
  try {
    const { org } = await getActiveOrg();
    const profileId = (org.profiles?.[0] as { id?: string } | undefined)?.id;
    if (!profileId) return NextResponse.json({ saved: false, reason: "no_profile" });
    const situation = cleanFundingSituation(await req.json().catch(() => null));
    if (!situation) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: existing, error: readError } = await db.from("BusinessProfile").select("fundingSituation").eq("id", profileId).maybeSingle();
    if (readError) {
      if (isMissingSituationColumn(readError)) return NextResponse.json({ saved: false, reason: "not_ready" });
      throw readError;
    }
    if ((existing as { fundingSituation?: unknown } | null)?.fundingSituation) return NextResponse.json({ saved: false, reason: "already_saved" });

    const { error } = await db.from("BusinessProfile").update({ fundingSituation: situation }).eq("id", profileId);
    if (error) throw error;
    return NextResponse.json({ saved: true });
  } catch (error) {
    const authResponse = signInErrorResponse(error, "save your situation");
    if (authResponse) return authResponse;
    console.error("[FUNDING_SITUATION]", error);
    return NextResponse.json({ error: "Could not save just now." }, { status: 500 });
  }
}
