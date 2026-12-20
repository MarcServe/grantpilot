"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Loader2, Palette, Trash2, Upload } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/brand/brand-mark";

const MAX_BYTES = 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/svg+xml"];

/** Settings → Your branding: the name and logo clients see beside GrantsCopilot's on an invite. */
export function BrandingSettings({ brandName, brandLogoUrl }: { brandName: string | null; brandLogoUrl: string | null }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(brandName ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function pick(next: File | null) {
    setError(null);
    setSaved(false);
    if (preview) URL.revokeObjectURL(preview);
    if (next && !TYPES.includes(next.type)) {
      setError("Upload a PNG, JPG or SVG logo.");
      next = null;
    } else if (next && next.size > MAX_BYTES) {
      setError("Logo must be 1 MB or smaller.");
      next = null;
    }
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
    if (!next && fileRef.current) fileRef.current.value = "";
  }

  async function save() {
    setBusy("save");
    setError(null);
    setSaved(false);
    const body = new FormData();
    body.set("brandName", name);
    if (file) body.set("logo", file);
    const res = await fetch("/api/settings/branding", { method: "POST", body }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok) return setError(json.error ?? "Could not save your branding. Please try again.");
    pick(null);
    setSaved(true);
    router.refresh();
  }

  async function remove() {
    setBusy("remove");
    setError(null);
    setSaved(false);
    const res = await fetch("/api/settings/branding", { method: "DELETE" }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok) return setError(json.error ?? "Could not remove your branding. Please try again.");
    setName("");
    pick(null);
    router.refresh();
  }

  const shownLogo = preview ?? brandLogoUrl;
  const hasBranding = Boolean(brandName || brandLogoUrl);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Palette className="h-4 w-4" />
          Your branding
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">Clients you invite see your name and logo beside GrantsCopilot’s on the invite email and page.</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="brand-name">Display name</Label>
            <Input id="brand-name" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setSaved(false); }} placeholder="e.g. Northfield Growth Hub" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="brand-logo">Logo</Label>
            <input
              ref={fileRef}
              id="brand-logo"
              type="file"
              accept="image/png,image/jpeg,image/svg+xml"
              className="sr-only"
              onChange={(e) => pick(e.target.files?.[0] ?? null)}
            />
            <Button type="button" variant="outline" className="min-h-11 w-full justify-start" onClick={() => fileRef.current?.click()}>
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              <span className="truncate">{file ? file.name : brandLogoUrl ? "Replace logo" : "Upload logo"}</span>
            </Button>
            <p className="text-xs text-muted-foreground">PNG, JPG or SVG, up to 1 MB. PNG shows best in email.</p>
          </div>
        </div>

        <div className="rounded-xl border bg-[#f5f8fd] p-4">
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">What your clients see</p>
          <BrandMark linked={false} partnerName={name.trim() || null} partnerLogoUrl={shownLogo} className="justify-center" />
        </div>

        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {saved && !error && <p role="status" className="text-sm font-semibold text-emerald-700">Branding saved.</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="button" className="min-h-11" onClick={save} disabled={busy !== null || (!file && name.trim() === (brandName ?? ""))}>
            {busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Save branding
          </Button>
          {hasBranding && (
            <Button type="button" variant="outline" className="min-h-11 text-red-700 hover:bg-red-50" onClick={remove} disabled={busy !== null}>
              {busy === "remove" ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />}
              Remove
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
