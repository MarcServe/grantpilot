import { NextResponse } from "next/server";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { canAct } from "@/lib/permissions";
import { isMissingColumn } from "@/lib/client-profiles";
import { BRANDING_BUCKET, MAX_LOGO_BYTES, cleanBrandName, loadPartnerBrand, logoBytesMatch, logoExtension } from "@/lib/partner-branding";

const LOGO_PATHS = (orgId: string) => ["png", "jpg", "svg"].map((ext) => `branding/${orgId}/logo.${ext}`);

async function authorise() {
  const { orgId, role } = await getActiveOrg();
  if (!canAct(role, "manage_people")) return { error: NextResponse.json({ error: "Only the account owner or an admin can change branding." }, { status: 403 }) } as const;
  const brand = await loadPartnerBrand(orgId);
  if (!brand.supported) return { error: NextResponse.json({ error: "Branding is being switched on. Please try again shortly." }, { status: 503 }) } as const;
  return { orgId, brand } as const;
}

async function saveRow(orgId: string, brandName: string | null, brandLogoUrl: string | null) {
  const { error } = await getSupabaseAdmin().from("Organisation").update({ brandName, brandLogoUrl }).eq("id", orgId);
  if (!error) return null;
  if (isMissingColumn(error, "brandName") || isMissingColumn(error, "brandLogoUrl")) return "Branding is being switched on. Please try again shortly.";
  return "Could not save your branding. Please try again.";
}

/** Save the display name and, optionally, a new logo (PNG, JPG or SVG, up to 1 MB). */
export async function POST(request: Request) {
  try {
    const auth = await authorise();
    if ("error" in auth) return auth.error;
    const { orgId, brand } = auth;

    const form = await request.formData();
    const brandName = cleanBrandName(form.get("brandName"));
    let brandLogoUrl = brand.brandLogoUrl;

    const logo = form.get("logo");
    if (logo instanceof File && logo.size > 0) {
      const ext = logoExtension(logo.type);
      if (!ext) return NextResponse.json({ error: "Upload a PNG, JPG or SVG logo." }, { status: 400 });
      if (logo.size > MAX_LOGO_BYTES) return NextResponse.json({ error: "Logo must be 1 MB or smaller." }, { status: 400 });
      const bytes = new Uint8Array(await logo.arrayBuffer());
      if (!logoBytesMatch(ext, bytes)) return NextResponse.json({ error: "That file doesn't look like a PNG, JPG or SVG image." }, { status: 400 });

      const storage = getSupabaseAdmin().storage.from(BRANDING_BUCKET);
      const path = `branding/${orgId}/logo.${ext}`;
      const others = LOGO_PATHS(orgId).filter((p) => p !== path);
      const { error: uploadError } = await storage.upload(path, bytes, { contentType: ext === "svg" ? "image/svg+xml" : ext === "png" ? "image/png" : "image/jpeg", upsert: true });
      if (uploadError) {
        console.error("[settings/branding] Storage error:", uploadError);
        return NextResponse.json({ error: "The logo could not be uploaded. Please try again." }, { status: 502 });
      }
      await storage.remove(others).catch(() => undefined);
      // The path stays the same across uploads, so a version stops caches showing the old logo.
      brandLogoUrl = `${storage.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    }

    const problem = await saveRow(orgId, brandName, brandLogoUrl);
    if (problem) return NextResponse.json({ error: problem }, { status: 500 });
    return NextResponse.json({ brandName, brandLogoUrl });
  } catch (error) {
    console.error("[settings/branding] Save failed:", error);
    return NextResponse.json({ error: "Could not save your branding. Please try again." }, { status: 500 });
  }
}

/** Remove the branding: the name, the logo and the stored logo file. */
export async function DELETE() {
  try {
    const auth = await authorise();
    if ("error" in auth) return auth.error;
    const problem = await saveRow(auth.orgId, null, null);
    if (problem) return NextResponse.json({ error: problem }, { status: 500 });
    await getSupabaseAdmin().storage.from(BRANDING_BUCKET).remove(LOGO_PATHS(auth.orgId)).catch(() => undefined);
    return NextResponse.json({ brandName: null, brandLogoUrl: null });
  } catch (error) {
    console.error("[settings/branding] Remove failed:", error);
    return NextResponse.json({ error: "Could not remove your branding. Please try again." }, { status: 500 });
  }
}
