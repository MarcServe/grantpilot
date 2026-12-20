import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { signInErrorResponse } from "@/lib/api-auth-errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import { MAX_NOTE, MAX_TITLE, bestDocumentMatch, type NamedDocument } from "@/lib/custom-documents";

export const dynamic = "force-dynamic";

const TABLE = "grant_custom_documents";
const noStore = { headers: { "Cache-Control": "no-store" } };

type Row = { id: string; title: string; note: string | null; status: "needed" | "have"; document_id: string | null; created_at: string };

const toItem = (row: Row) => ({ id: row.id, title: row.title, note: row.note, status: row.status, documentId: row.document_id });
const missingTable = (error: { message?: string; code?: string } | null) => Boolean(error && (error.code === "42P01" || /grant_custom_documents/.test(error.message ?? "")));

async function scope(params: Promise<{ id: string }>) {
  const { id: grantId } = await params;
  const { orgId, activeProfileId, org, user } = await getActiveOrg();
  const profileId = activeProfileId ?? org.profiles?.[0]?.id ?? null;
  return { grantId, orgId, profileId, userId: (user as { id?: string }).id ?? null };
}

async function profileDocuments(profileId: string): Promise<NamedDocument[]> {
  const { data } = await getSupabaseAdmin().from("Document").select("*").eq("profileId", profileId).order("createdAt", { ascending: false });
  return ((data ?? []) as Array<Record<string, unknown>>).map((doc) => ({
    id: String(doc.id),
    name: String(doc.name ?? "Document"),
    label: typeof doc.label === "string" ? doc.label : null,
    createdAt: typeof doc.createdAt === "string" ? doc.createdAt : null,
  }));
}

/** GET: this grant's documents the business added, and the documents it already holds. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { grantId, orgId, profileId } = await scope(params);
    if (!profileId) return NextResponse.json({ items: [], documents: [], available: true }, noStore);
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select("id, title, note, status, document_id, created_at")
      .eq("organisation_id", orgId)
      .eq("profile_id", profileId)
      .eq("grant_id", grantId)
      .order("created_at", { ascending: true });
    if (missingTable(error)) return NextResponse.json({ items: [], documents: [], available: false }, noStore);
    if (error) throw new Error(error.message);
    return NextResponse.json({ items: ((data ?? []) as Row[]).map(toItem), documents: await profileDocuments(profileId), available: true }, noStore);
  } catch (error) {
    const signIn = signInErrorResponse(error, "see this grant's documents");
    if (signIn) return signIn;
    console.error("[custom-documents] GET", error);
    return NextResponse.json({ error: "Could not load documents." }, { status: 500 });
  }
}

const addSchema = z.object({ title: z.string().trim().min(2).max(MAX_TITLE), note: z.string().trim().max(MAX_NOTE).optional() });

/** POST: add a document this funder asks for. One the business already has is linked straight away. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { grantId, orgId, profileId, userId } = await scope(params);
    if (!profileId) return NextResponse.json({ error: "Complete your Business DNA first." }, { status: 400 });
    const parsed = addSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Name the document in a few words." }, { status: 400 });
    const match = bestDocumentMatch(parsed.data.title, await profileDocuments(profileId));
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .insert({
        organisation_id: orgId,
        profile_id: profileId,
        grant_id: grantId,
        title: parsed.data.title,
        note: parsed.data.note || null,
        document_id: match?.id ?? null,
        status: match ? "have" : "needed",
        created_by: userId,
      })
      .select("id, title, note, status, document_id, created_at")
      .single();
    if (missingTable(error)) return NextResponse.json({ error: "Custom documents are being switched on. Please try again shortly." }, { status: 503 });
    if (error || !data) throw new Error(error?.message ?? "insert failed");
    return NextResponse.json({ item: toItem(data as Row), matched: match ? match.label || match.name : null }, noStore);
  } catch (error) {
    const signIn = signInErrorResponse(error, "add a document");
    if (signIn) return signIn;
    console.error("[custom-documents] POST", error);
    return NextResponse.json({ error: "Could not add the document." }, { status: 500 });
  }
}

const updateSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2).max(MAX_TITLE).optional(),
  note: z.string().trim().max(MAX_NOTE).nullable().optional(),
  status: z.enum(["needed", "have"]).optional(),
  /** A document of this profile, or null to unlink. */
  documentId: z.string().min(1).nullable().optional(),
});

/** PATCH: rename, add a note, tick, or link/unlink one of the business's documents. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { grantId, orgId, profileId } = await scope(params);
    if (!profileId) return NextResponse.json({ error: "Complete your Business DNA first." }, { status: 400 });
    const parsed = updateSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Check the document details." }, { status: 400 });
    const { id, title, note, status, documentId } = parsed.data;
    const db = getSupabaseAdmin();
    if (documentId) {
      const { data: doc } = await db.from("Document").select("id").eq("id", documentId).eq("profileId", profileId).maybeSingle();
      if (!doc) return NextResponse.json({ error: "That document isn't in this business's documents." }, { status: 400 });
    }
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (title !== undefined) update.title = title;
    if (note !== undefined) update.note = note || null;
    if (documentId !== undefined) {
      update.document_id = documentId;
      // Linking a document means you have it; unlinking leaves the tick as it was unless told.
      if (documentId) update.status = "have";
    }
    if (status !== undefined) update.status = status;
    const { data, error } = await db
      .from(TABLE)
      .update(update)
      .eq("id", id)
      .eq("organisation_id", orgId)
      .eq("profile_id", profileId)
      .eq("grant_id", grantId)
      .select("id, title, note, status, document_id, created_at")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "That document was not found." }, { status: 404 });
    return NextResponse.json({ item: toItem(data as Row) }, noStore);
  } catch (error) {
    const signIn = signInErrorResponse(error, "update a document");
    if (signIn) return signIn;
    console.error("[custom-documents] PATCH", error);
    return NextResponse.json({ error: "Could not update the document." }, { status: 500 });
  }
}

/** DELETE ?item=: remove a document from this grant's list (the uploaded file is kept). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { grantId, orgId, profileId } = await scope(params);
    const id = new URL(req.url).searchParams.get("item");
    if (!profileId || !id) return NextResponse.json({ error: "Nothing to remove." }, { status: 400 });
    const { error } = await getSupabaseAdmin().from(TABLE).delete().eq("id", id).eq("organisation_id", orgId).eq("profile_id", profileId).eq("grant_id", grantId);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true }, noStore);
  } catch (error) {
    const signIn = signInErrorResponse(error, "remove a document");
    if (signIn) return signIn;
    console.error("[custom-documents] DELETE", error);
    return NextResponse.json({ error: "Could not remove the document." }, { status: 500 });
  }
}
