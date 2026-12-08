import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Answers to fit checks share the criteria answers table, under their own prefix. */
const PREFIX = "fit:";

const schema = z.object({
  key: z.string().regex(/^[a-z0-9]{1,16}$/),
  /** true = this is fine for us, false = it rules us out, null = clear my answer. */
  ok: z.boolean().nullable(),
  /** The check as the user saw it, kept so the answer can be read back later. */
  text: z.string().trim().max(600).optional(),
});

/**
 * POST /api/grants/[id]/fit-answer
 * Records the business's own answer to one fit check on one grant ("this rule is true for us").
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: grantId } = await params;
    const { orgId, activeProfileId, org } = await getActiveOrg();
    const profileId = activeProfileId ?? org.profiles?.[0]?.id;
    if (!profileId) return NextResponse.json({ error: "Complete your Business DNA first." }, { status: 400 });

    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Invalid answer" }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: grant } = await db.from("Grant").select("id").eq("id", grantId).maybeSingle();
    if (!grant) return NextResponse.json({ error: "Grant not found" }, { status: 404 });

    const row = { organisation_id: orgId, profile_id: profileId, grant_id: grantId, criterion_id: `${PREFIX}${parsed.data.key}` };
    if (parsed.data.ok == null) {
      const { error } = await db.from("grant_criteria_answers").delete().match(row);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await db.from("grant_criteria_answers").upsert(
        { ...row, answer: { ok: parsed.data.ok, text: parsed.data.text ?? null, source: "user" }, updated_at: new Date().toISOString() },
        { onConflict: "organisation_id,profile_id,grant_id,criterion_id" },
      );
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const signIn = signInErrorResponse(error, "save your answer");
    if (signIn) return signIn;
    console.error("[FIT_ANSWER]", error);
    return NextResponse.json({ error: "We could not save your answer. Please try again." }, { status: 500 });
  }
}
