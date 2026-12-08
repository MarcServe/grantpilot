import { DEADLINE_EXPORT_DAY_OPTIONS, deadlineExportEnd } from "@/lib/deadline-export-options";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { carouselHeadline, createCarouselCover, createCarouselEndSlide, createCarouselGrantSlide, createDeadlinePost } from "@/lib/deadline-social-image";
import { carouselCaption, carouselGroups, socialGrantDetails, socialDetailsCsv, CAROUSEL_SIZE, SOCIAL_EXPORT_LIMIT, SOCIAL_PLAN_LIMIT, type SocialGrant } from "@/lib/deadline-social-bundle";
import { collapseDuplicates } from "@/lib/grant-duplicates";
import { isUkGrant } from "@/lib/fit-readings-job";
import { createZip } from "@/lib/zip-archive";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * The deadline social pack, in three kinds of request so no single request runs too long:
 *   step "plan"    -> the grants in the window (UK only by default), as JSON
 *   step "images"  -> one batch of at most SOCIAL_EXPORT_LIMIT grants: feed images and carousels
 *   step "details" -> captions, CSV, JSON and README for every grant (no images, fast)
 * The admin page joins the ZIPs into one download.
 */
const schema = z.object({
  step: z.enum(["plan", "images", "details"]),
  deadlineDays: z.number().int().refine(value => (DEADLINE_EXPORT_DAY_OPTIONS as readonly number[]).includes(value)).default(7),
  region: z.enum(["uk", "all"]).default("uk"),
  grantIds: z.array(z.string().min(1).max(200)).max(SOCIAL_PLAN_LIMIT).default([]),
  format: z.enum(["square", "portrait", "both", "details"]).default("both"),
  carousels: z.boolean().default(true),
  /** Number of the first carousel in this batch, and how many the whole pack has. */
  carouselStart: z.number().int().min(1).default(1),
  carouselTotal: z.number().int().min(1).default(1),
});
const COLUMNS = "id,name,funder,deadline,description,eligibility,objectives,applicationUrl,detailUrl,funderSiteHost,funderLocations,amount,fundingValueType,applicantMaxAmount,applicantTypicalAmount,programmeTotalAmount,fundingValueEvidence,regions,sectors,applicantTypes,url_status";
type Row = SocialGrant & { url_status?: string | null; detailUrl?: string | null; funderSiteHost?: string | null; funderLocations?: string[] | null };

function zipResponse(files: Record<string, string | Buffer>, filename: string, headers: Record<string, string> = {}) {
  return new NextResponse(new Uint8Array(createZip(files)), { headers: {
    "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", ...headers,
  } });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid deadline window and export format." }, { status: 400 });
  const input = parsed.data;
  if (input.step !== "plan" && !input.grantIds.length) return NextResponse.json({ error: "Select at least one grant." }, { status: 400 });
  if (input.step === "images" && input.grantIds.length > SOCIAL_EXPORT_LIMIT) return NextResponse.json({ error: `Images are drawn ${SOCIAL_EXPORT_LIMIT} grants at a time.` }, { status: 400 });
  try {
    const now = new Date();
    const end = deadlineExportEnd(input.deadlineDays, now);
    const db = getSupabaseAdmin({ timeoutMs: 10000 });

    if (input.step === "plan") {
      const result = await db.from("Grant").select(COLUMNS)
        .gte("deadline", now.toISOString()).lte("deadline", end.toISOString())
        .not("url_status", "in", "(dead,expired)")
        .order("deadline", { ascending: true }).order("id").limit(1000);
      if (result.error) throw new Error("Could not load deadlines.");
      const rows = (result.data ?? []) as unknown as Row[];
      // UK grants by default: most followers are UK businesses. Copies of one scheme are posted once.
      const inRegion = input.region === "all" ? rows : rows.filter(row => isUkGrant(row, row.applicationUrl ?? row.detailUrl ?? ""));
      const grants = collapseDuplicates(inRegion).slice(0, SOCIAL_PLAN_LIMIT);
      return NextResponse.json({ grants: grants.map(grant => ({ id: grant.id, name: grant.name, deadline: grant.deadline })), total: grants.length, allRegions: rows.length, capped: collapseDuplicates(inRegion).length > SOCIAL_PLAN_LIMIT });
    }

    const result = await db.from("Grant").select(COLUMNS).in("id", input.grantIds);
    if (result.error) throw new Error("Could not load deadline details.");
    // Keep the order the plan gave (closing date first).
    const byId = new Map(((result.data ?? []) as unknown as Row[]).map(row => [row.id, row]));
    const grants = input.grantIds.map(id => byId.get(id)).filter((row): row is Row => Boolean(row?.deadline));
    if (!grants.length) return NextResponse.json({ error: "No upcoming deadlines found for this selection." }, { status: 404 });
    const rows = grants.map(socialGrantDetails);
    const stamp = now.toISOString().slice(0, 10);

    if (input.step === "details") {
      const groups = carouselGroups(rows);
      const files: Record<string, string | Buffer> = {
        "grant-details.csv": socialDetailsCsv(rows),
        "grant-details.json": JSON.stringify(rows, null, 2),
        "all-captions.txt": rows.map(row => row.caption).join("\n\n--------------------\n\n"),
      };
      for (const row of rows) files[`captions/${row.filename}.txt`] = row.caption;
      if (input.carousels) groups.forEach((group, index) => {
        const headline = carouselHeadline({ count: group.length, uk: input.region === "uk", deadlines: group.map(row => row.deadline) });
        files[`carousels/carousel-${String(index + 1).padStart(2, "0")}/caption.txt`] = carouselCaption(group, headline);
      });
      files["README.txt"] = [
        "GrantsCopilot deadline social pack",
        `Generated: ${now.toISOString()}`,
        `Deadline window: next ${input.deadlineDays} days (to ${end.toISOString().slice(0, 10)})`,
        `Grants: ${rows.length}${input.region === "uk" ? " (UK grants only)" : " (all countries)"}`,
        "",
        input.carousels ? [
          "READY-TO-POST CAROUSELS",
          `carousels/ holds ${groups.length} slideshow${groups.length === 1 ? "" : "s"} of up to ${CAROUSEL_SIZE} grants each, already in order:`,
          "01-cover.png, one slide per grant, then the closing slide. Each folder has caption.txt for the post text.",
          "Instagram, LinkedIn and Facebook: start a new post, choose multiple photos, select all the images in one",
          "carousel folder (they sort in the right order), and paste caption.txt.",
          "",
        ].join("\n") : "",
        "SINGLE POSTS",
        "images/ holds one post image per grant (square and/or portrait); captions/ holds its text.",
        "",
        "Each caption includes Powered by GrantsCopilot and https://www.grantscopilot.com.",
        "Review all details and confirm eligibility, funding terms and closing times with the funder before publishing.",
        "No posts have been published automatically. Dates are shown in UK time; original timestamps are in the CSV/JSON.",
      ].join("\n");
      return zipResponse(files, `grantscopilot-deadlines-${stamp}.zip`, { "X-Export-Count": String(rows.length) });
    }

    // step "images": feed images, then this batch's carousels.
    const files: Record<string, string | Buffer> = {};
    const skipped: string[] = [];
    const formats = input.format === "both" ? ["square", "portrait"] as const : input.format === "details" ? [] : [input.format];
    // Render sequentially to bound PNG memory and CPU usage in serverless functions.
    for (const row of rows) {
      for (const format of formats) {
        try {
          files[`images/${row.filename}-${format}.png`] = Buffer.from(await createDeadlinePost(row, format).arrayBuffer());
        } catch { skipped.push(`${row.name} (${format})`); }
      }
    }
    if (input.carousels) {
      const groups = carouselGroups(rows);
      for (const [index, group] of groups.entries()) {
        const number = input.carouselStart + index;
        const folder = `carousels/carousel-${String(number).padStart(2, "0")}`;
        const slide = (n: number) => `${folder}/${String(n).padStart(2, "0")}`;
        try {
          files[`${slide(1)}-cover.png`] = Buffer.from(await createCarouselCover({ count: group.length, uk: input.region === "uk", deadlines: group.map(row => row.deadline), carousel: number, carousels: input.carouselTotal }).arrayBuffer());
          for (const [position, row] of group.entries()) {
            files[`${slide(position + 2)}-${row.filename.slice(0, 50)}.png`] = Buffer.from(await createCarouselGrantSlide(row, position + 1, group.length).arrayBuffer());
          }
          files[`${slide(group.length + 2)}-grantscopilot.png`] = Buffer.from(await createCarouselEndSlide().arrayBuffer());
        } catch { skipped.push(`carousel ${number}`); }
      }
    }
    if (skipped.length) files[`images-not-drawn-${input.carouselStart}.txt`] = `Images that could not be drawn (captions and details are included):\n${skipped.join("\n")}`;
    return zipResponse(files, `grantscopilot-deadline-images-${input.carouselStart}.zip`, { "X-Export-Count": String(rows.length), "X-Export-Skipped-Images": String(skipped.length) });
  } catch (error) {
    console.error("[deadline-social-bundle]", error instanceof Error ? error.message : "Export failed");
    return NextResponse.json({ error: "Could not prepare the social pack. Try a shorter window or details-only export." }, { status: 502 });
  }
}
