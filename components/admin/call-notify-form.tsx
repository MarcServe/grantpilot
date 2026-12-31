"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveCallNotifyEmails } from "@/app/admin/site-settings/actions";

/** Admin: extra addresses that get the "Call booking started" heads-up, such as the default adviser. */
export function CallNotifyForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(null);
    const result = await saveCallNotifyEmails(value).catch(() => ({ error: "Could not save. Please try again." }) as { error?: string; emails?: string[] });
    setBusy(false);
    if (result.error) return setError(result.error);
    const emails = result.emails ?? [];
    setValue(emails.join(", "));
    setSaved(emails.length ? `Saved. Heads-ups also go to ${emails.join(", ")}.` : "Cleared. Heads-ups go only to the team address.");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="call-notify">Also send Book a call heads-ups to</Label>
        <Textarea
          id="call-notify"
          rows={2}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(null);
          }}
          placeholder="adviser@example.com"
        />
        <p className="text-xs text-muted-foreground">Up to 5 addresses, separated by commas. Each gets its own email with the visitor&apos;s website.</p>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {saved && !error && <p role="status" className="text-sm font-semibold text-emerald-700">{saved}</p>}
      <Button type="submit" disabled={busy} className="min-h-11">
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        Save addresses
      </Button>
    </form>
  );
}
