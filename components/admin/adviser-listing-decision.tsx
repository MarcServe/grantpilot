"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { decideAdviserListing } from "@/app/admin/adviser-listings/actions";

/** Approve or decline buttons for one adviser listing, with an optional note sent to the adviser. */
export function AdviserListingDecision({ organisationId, status }: { organisationId: string; status: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function decide(decision: "approved" | "rejected") {
    setBusy(decision);
    setMessage(null);
    const result: { error?: string; emailed?: number } = await decideAdviserListing(organisationId, decision, reason).catch(() => ({ error: "Something went wrong." }));
    setBusy(null);
    setMessage(result.error ?? `Done. Emailed ${result.emailed ?? 0} ${(result.emailed ?? 0) === 1 ? "person" : "people"}.`);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {status !== "approved" && (
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={400} placeholder="Note to the adviser if you decline (optional)" className="w-full rounded-md border p-2 text-sm" />
      )}
      <div className="flex flex-wrap gap-2">
        {status !== "approved" && (
          <button type="button" onClick={() => decide("approved")} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
            {busy === "approved" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Approve
          </button>
        )}
        {status !== "rejected" && (
          <button type="button" onClick={() => decide("rejected")} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">
            {busy === "rejected" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} {status === "approved" ? "Take down" : "Decline"}
          </button>
        )}
      </div>
      {message && <p role="status" className="text-xs font-semibold text-[#243a5a]">{message}</p>}
    </div>
  );
}
