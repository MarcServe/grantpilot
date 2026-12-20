import { getSupabaseAdmin } from "@/lib/supabase";
import { isMissingColumn } from "@/lib/client-profiles";

/** Logos live in the same public bucket as profile documents, under branding/<orgId>/. */
export const BRANDING_BUCKET = "documents";
export const MAX_LOGO_BYTES = 1024 * 1024;
export const MAX_BRAND_NAME = 80;

export type PartnerBrand = { supported: boolean; brandName: string | null; brandLogoUrl: string | null };

const LOGO_TYPES: Record<string, "png" | "jpg" | "svg"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/svg+xml": "svg",
};

/** The file extension for an accepted logo type, or null for anything else. */
export function logoExtension(mimeType: string): "png" | "jpg" | "svg" | null {
  return LOGO_TYPES[mimeType.toLowerCase()] ?? null;
}

/** Whether the file's first bytes really are the image type it claims to be. */
export function logoBytesMatch(ext: "png" | "jpg" | "svg", bytes: Uint8Array): boolean {
  if (ext === "png") return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (ext === "jpg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const head = new TextDecoder().decode(bytes.slice(0, 2048)).toLowerCase();
  return head.includes("<svg");
}

/** A display name as typed, trimmed and with inner whitespace collapsed; null when empty. */
export function cleanBrandName(value: unknown): string | null {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  return name ? name.slice(0, MAX_BRAND_NAME) : null;
}

/** Only http(s) logo URLs are ever rendered. */
export function safeLogoUrl(value: unknown): string | null {
  const url = String(value ?? "").trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

/** An organisation's branding. supported is false until migration 082 has run. */
export async function loadPartnerBrand(organisationId: string): Promise<PartnerBrand> {
  const { data, error } = await getSupabaseAdmin().from("Organisation").select("brandName, brandLogoUrl").eq("id", organisationId).maybeSingle();
  if (error && (isMissingColumn(error, "brandName") || isMissingColumn(error, "brandLogoUrl"))) {
    return { supported: false, brandName: null, brandLogoUrl: null };
  }
  const row = (data ?? {}) as { brandName?: string | null; brandLogoUrl?: string | null };
  return { supported: !error, brandName: cleanBrandName(row.brandName), brandLogoUrl: safeLogoUrl(row.brandLogoUrl) };
}
