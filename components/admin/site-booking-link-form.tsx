"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BOOKING_PROVIDER_NAMES } from "@/lib/booking-links";
import { saveSiteBookingUrl } from "@/app/admin/site-settings/actions";

/** Admin: GrantsCopilot's own booking or meeting link, used by "Book a call" across the site. */
export function SiteBookingLinkForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function save(next: string) {
    setBusy(true);
    setError(null);
    setSaved(null);
    const result = await saveSiteBookingUrl(next).catch(() => ({ error: "Could not save. Please try again." }) as { error?: string; url?: string });
    setBusy(false);
    if (result.error) return setError(result.error);
    setValue(result.url ?? "");
    setSaved(result.url ? "Saved. Book a call now opens this link." : "Cleared. Book a call shows the call request form.");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(value);
      }}
      className="space-y-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="site-booking-url">GrantsCopilot booking or meeting link</Label>
        <Input
          id="site-booking-url"
          type="url"
          inputMode="url"
          value={value}
          maxLength={500}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(null);
          }}
          placeholder="https://calendly.com/grantscopilot/30min"
        />
        <p className="text-xs text-muted-foreground">A link from {BOOKING_PROVIDER_NAMES}.</p>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {saved && !error && <p role="status" className="text-sm font-semibold text-emerald-700">{saved}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} className="min-h-11">
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          Save link
        </Button>
        {initial && (
          <Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => void save("")}>
            Remove link
          </Button>
        )}
      </div>
    </form>
  );
}
