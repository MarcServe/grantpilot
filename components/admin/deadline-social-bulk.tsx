"use client";
import { useState } from "react";
import { DEADLINE_EXPORT_DAY_OPTIONS } from "@/lib/deadline-export-options";
import { joinStoredZips } from "@/lib/zip-merge";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";

/** Grants drawn per request (matches SOCIAL_EXPORT_LIMIT on the server). */
const BATCH = 16;
/** Grants per carousel (matches CAROUSEL_SIZE on the server). */
const CAROUSEL = 8;

type PlanGrant = { id: string; name: string; deadline: string | null };

async function post(body: Record<string, unknown>): Promise<Response> {
  const response = await fetch("/api/admin/grants/social-bundle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "Export failed");
  }
  return response;
}

export function DeadlineSocialBulk({ grants }: { grants: { id: string; name: string }[] }) {
  const [scope, setScope] = useState("upcoming:7");
  const [region, setRegion] = useState<"uk" | "all">("uk");
  const [format, setFormat] = useState("both");
  const [carousels, setCarousels] = useState(true);
  const [selected, setSelected] = useState<string[]>(grants.map(grant => grant.id));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  async function download() {
    setBusy(true);
    try {
      const days = scope === "selected" ? 90 : Number(scope.split(":")[1]);
      // 1. Which grants: every deadline in the window (UK only by default), or the ones ticked.
      setProgress("Finding deadlines…");
      let ids: string[];
      if (scope === "selected") ids = selected;
      else {
        const plan = await (await post({ step: "plan", deadlineDays: days, region })).json() as { grants: PlanGrant[]; total: number; capped: boolean };
        ids = plan.grants.map(grant => grant.id);
        if (plan.capped) toast.info(`Only the nearest ${plan.total} deadlines fit in one pack.`);
      }
      if (!ids.length) throw new Error(region === "uk" ? "No UK deadlines in this window. Try All countries or a longer window." : "No deadlines in this window.");

      // 2. Images and carousels, a batch at a time so no request runs too long.
      const archives: Uint8Array[] = [];
      const drawImages = format !== "details" || carousels;
      const batches = drawImages ? Math.ceil(ids.length / BATCH) : 0;
      const carouselTotal = Math.ceil(ids.length / CAROUSEL);
      let skipped = 0;
      for (let batch = 0; batch < batches; batch += 1) {
        setProgress(`Drawing images · batch ${batch + 1} of ${batches}`);
        const response = await post({
          step: "images", deadlineDays: days, region, format, carousels,
          grantIds: ids.slice(batch * BATCH, (batch + 1) * BATCH),
          carouselStart: (batch * BATCH) / CAROUSEL + 1, carouselTotal,
        });
        skipped += Number(response.headers.get("X-Export-Skipped-Images")) || 0;
        archives.push(new Uint8Array(await response.arrayBuffer()));
      }

      // 3. Captions, spreadsheet and README for every grant.
      setProgress("Writing captions and details…");
      archives.unshift(new Uint8Array(await (await post({ step: "details", deadlineDays: days, region, carousels, grantIds: ids })).arrayBuffer()));

      // 4. One ZIP.
      setProgress("Packing the ZIP…");
      const zip = joinStoredZips(archives);
      const objectUrl = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `grantscopilot-deadlines-${scope === "selected" ? "selected" : `${days}days`}-${region}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      const summary = `${ids.length} grants${carousels ? ` · ${carouselTotal} carousel${carouselTotal === 1 ? "" : "s"}` : ""}`;
      if (skipped) toast.warning(`Social pack downloaded: ${summary}. ${skipped} images could not be drawn; see the ZIP.`);
      else toast.success(`Social pack downloaded: ${summary}.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not download social pack"); }
    finally { setBusy(false); setProgress(""); }
  }

  return <details className="rounded-lg border bg-blue-50/50 p-3">
    <summary className="cursor-pointer font-semibold">Bulk social posts & grant details</summary>
    <p className="mt-2 text-xs text-muted-foreground">Download one ZIP with ready-to-post carousels, single post images, captions, a CSV spreadsheet and full grant details. Powered by GrantsCopilot and your website link are included automatically.</p>
    <label className="mt-3 block text-xs font-semibold">Grants to export<select value={scope} disabled={busy} onChange={event => setScope(event.target.value)} className="mt-1 w-full rounded-md border bg-white p-2 text-sm">{DEADLINE_EXPORT_DAY_OPTIONS.map(days => <option key={days} value={`upcoming:${days}`}>Every deadline in the next {days} days</option>)}<option value="selected">Choose from this page</option></select></label>
    {scope !== "selected" && <label className="mt-3 block text-xs font-semibold">Country<select value={region} disabled={busy} onChange={event => setRegion(event.target.value as "uk" | "all")} className="mt-1 w-full rounded-md border bg-white p-2 text-sm"><option value="uk">UK grants only</option><option value="all">All countries</option></select></label>}
    {scope === "selected" && <fieldset className="mt-2 max-h-48 space-y-2 overflow-y-auto"><legend className="text-xs">Select grants ({selected.length})</legend>{grants.map(grant => <label key={grant.id} className="flex gap-2 text-xs"><input type="checkbox" checked={selected.includes(grant.id)} disabled={busy} onChange={event => setSelected(current => event.target.checked ? [...current, grant.id] : current.filter(id => id !== grant.id))} />{grant.name}</label>)}</fieldset>}
    <label className="mt-3 flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={carousels} disabled={busy} onChange={event => setCarousels(event.target.checked)} /><span><span className="font-semibold">Ready-to-post carousels</span> · a cover, one slide per grant and a closing slide, {CAROUSEL} grants per carousel, with the post text</span></label>
    <label className="mt-3 block text-xs font-semibold">Single post images<select value={format} disabled={busy} onChange={event => setFormat(event.target.value)} className="mt-1 w-full rounded-md border bg-white p-2 text-sm"><option value="both">Square + portrait</option><option value="square">Square</option><option value="portrait">Portrait</option><option value="details">None · captions & details only</option></select></label>
    <Button className="mt-3 w-full gap-2" size="sm" disabled={busy || (scope === "selected" && !selected.length)} onClick={download}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{busy ? progress || "Preparing files…" : "Download social pack ZIP"}</Button>
    <p className="mt-2 text-xs text-muted-foreground">Review before posting. Carousel slides are 1080 × 1350; single posts are 1080 × 1080 and 1080 × 1350. This creates files; publishing stays under your control.</p>
  </details>;
}
