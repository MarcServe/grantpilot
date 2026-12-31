"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Store } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ADVISER_REGIONS, MAX_BIO, MAX_SPECIALISMS, SPECIALISMS, type OwnListing } from "@/lib/adviser-specialisms";
import { saveAdviserListing } from "@/app/(dashboard)/settings/listing-actions";
import { Input } from "@/components/ui/input";
import { BOOKING_PROVIDER_NAMES } from "@/lib/booking-links";

const STATUS_TEXT: Record<string, { label: string; tone: string; detail: string }> = {
  none: { label: "Not listed", tone: "bg-slate-100 text-slate-700", detail: "Save your listing to send it to GrantsCopilot for approval." },
  pending: { label: "Waiting for approval", tone: "bg-amber-100 text-amber-900", detail: "GrantsCopilot checks every adviser before businesses can see them. We’ll email you when it’s live." },
  approved: { label: "Listed", tone: "bg-emerald-100 text-emerald-800", detail: "Businesses can find you on Find an adviser and on grant pages in your areas." },
  // Used both when a listing is declined and when an approved one is taken down.
  rejected: { label: "Not showing", tone: "bg-red-100 text-red-800", detail: "Businesses can’t see your listing: it wasn’t approved, or GrantsCopilot took it down. Update it and save to send it again, or reply to our email." },
};

function toggle<T extends string>(list: T[], key: T): T[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

/** Settings → Your adviser listing: the grant areas and regions an adviser account helps with. */
export function AdviserListingSettings({ listing }: { listing: OwnListing }) {
  const router = useRouter();
  const [specialisms, setSpecialisms] = useState<string[]>(listing.specialisms);
  const [regions, setRegions] = useState<string[]>(listing.regions);
  const [bio, setBio] = useState(listing.bio);
  const [accepting, setAccepting] = useState(listing.acceptingClients);
  const [bookingUrl, setBookingUrl] = useState(listing.bookingUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // The badge follows the latest save straight away, before the page itself refreshes.
  const [currentStatus, setCurrentStatus] = useState(listing.status);
  const status = STATUS_TEXT[currentStatus ?? "none"];

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(null);
    const result: { error?: string; status?: string } = await saveAdviserListing({ specialisms, regions, bio, acceptingClients: accepting, bookingUrl }).catch(() => ({ error: "Could not save your listing. Please try again." }));
    setBusy(false);
    if (result.error) return setError(result.error);
    setSaved(result.status === "approved" ? "Listing updated." : "Sent to GrantsCopilot for approval.");
    setCurrentStatus((result.status as typeof listing.status) ?? "pending");
    router.refresh();
  }

  function pickRegion(key: string) {
    setSaved(null);
    if (key === "uk") return setRegions((r) => (r.includes("uk") ? [] : ["uk"]));
    setRegions((r) => toggle(r.filter((k) => k !== "uk"), key));
  }

  const chip = (on: boolean) =>
    `inline-flex min-h-10 items-center rounded-full border px-3 text-sm font-medium transition-colors ${on ? "border-blue-600 bg-blue-600 text-white" : "bg-white text-[#243a5a] hover:bg-slate-50"}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Store className="h-4 w-4" />
          Your adviser listing
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <p className="text-muted-foreground">{status.detail}</p>

        <fieldset className="space-y-2">
          <legend className="font-semibold text-[#071a3a]">Grant areas you help with</legend>
          <p className="text-xs text-muted-foreground">Up to {MAX_SPECIALISMS}, the ones you’re strongest in. Grant pages suggest you for grants in these areas.</p>
          <div className="flex flex-wrap gap-2">
            {SPECIALISMS.map((s) => {
              const on = specialisms.includes(s.key);
              const full = !on && specialisms.length >= MAX_SPECIALISMS;
              return (
                <button key={s.key} type="button" aria-pressed={on} disabled={full} onClick={() => { setSaved(null); setSpecialisms((list) => toggle(list, s.key)); }} className={`${chip(on)} disabled:cursor-not-allowed disabled:opacity-40`}>
                  {s.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-semibold text-[#071a3a]">Where you work</legend>
          <div className="flex flex-wrap gap-2">
            {ADVISER_REGIONS.map((r) => (
              <button key={r.key} type="button" aria-pressed={regions.includes(r.key)} onClick={() => pickRegion(r.key)} className={chip(regions.includes(r.key))}>
                {r.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="adviser-bio">How you help businesses</Label>
          <Textarea
            id="adviser-bio"
            value={bio}
            maxLength={MAX_BIO}
            rows={4}
            onChange={(e) => { setBio(e.target.value); setSaved(null); }}
            placeholder="e.g. We help manufacturers in the Midlands win Innovate UK and Made Smarter funding, from first eligibility check to submitted bid."
          />
          <p className="text-right text-xs text-muted-foreground">{bio.trim().length}/{MAX_BIO}</p>
        </div>

        {listing.bookingSupported && (
          <div className="space-y-1.5">
            <Label htmlFor="adviser-booking">Your booking or meeting link (optional)</Label>
            <Input
              id="adviser-booking"
              type="url"
              inputMode="url"
              value={bookingUrl}
              maxLength={500}
              onChange={(e) => { setBookingUrl(e.target.value); setSaved(null); }}
              placeholder="https://calendly.com/your-name/30min"
            />
            <p className="text-xs text-muted-foreground">
              Businesses see a “Book a call” button on your listing. Use your own link from {BOOKING_PROVIDER_NAMES}.
            </p>
          </div>
        )}

        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={accepting} onChange={(e) => { setAccepting(e.target.checked); setSaved(null); }} className="h-5 w-5 accent-blue-600" />
          <span>
            <span className="font-semibold text-[#071a3a]">Accepting new clients</span>
            <span className="block text-xs text-muted-foreground">Untick to hide your listing for a while without losing it.</span>
          </span>
        </label>

        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {saved && !error && <p role="status" className="text-sm font-semibold text-emerald-700">{saved}</p>}

        <Button type="button" className="min-h-11" onClick={save} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {listing.status === "approved" ? "Save listing" : "Save and send for approval"}
        </Button>
      </CardContent>
    </Card>
  );
}
