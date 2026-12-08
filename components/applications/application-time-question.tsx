"use client";

import { useState } from "react";
import { Loader2, Timer } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { TIME_BANDS, labelForBand, type TimeBand } from "@/lib/application-time";

/**
 * "How long did it take?" after an application is submitted. One tap, and the answer can be
 * changed. It is compared with the Time to apply estimate to make future estimates fairer.
 */
export function ApplicationTimeQuestion({ applicationId, answered }: { applicationId: string; answered: TimeBand | null }) {
  const [band, setBand] = useState<TimeBand | null>(answered);
  const [saving, setSaving] = useState<TimeBand | null>(null);
  const [editing, setEditing] = useState(!answered);

  async function choose(next: TimeBand) {
    setSaving(next);
    try {
      const response = await fetch(`/api/applications/${applicationId}/time-taken`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ band: next }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not save your answer.");
      setBand(next);
      setEditing(false);
      toast.success("Thanks. This helps us estimate application time for everyone.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save your answer.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card className="border-blue-100 bg-[#f4f8ff]">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-2">
          <Timer className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#071a3a]">How long did this application take?</p>
            <p className="text-sm text-muted-foreground">
              {band && !editing
                ? <>You said <span className="font-semibold text-[#071a3a]">{labelForBand(band)}</span>. Thanks, it helps keep our time estimates honest.</>
                : "Roughly, from starting to submitting. It helps keep our time estimates honest."}
            </p>
          </div>
        </div>
        {editing ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="How long the application took">
            {TIME_BANDS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => choose(option.key)}
                disabled={saving != null}
                aria-pressed={band === option.key}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${band === option.key ? "border-blue-600 bg-blue-600 text-white" : "bg-white hover:bg-blue-50"} disabled:opacity-60`}
              >
                {saving === option.key && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {option.label}
              </button>
            ))}
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-blue-700 underline-offset-2 hover:underline">
            Change my answer
          </button>
        )}
      </CardContent>
    </Card>
  );
}
