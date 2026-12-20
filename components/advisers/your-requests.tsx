"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { BusinessRequest } from "@/lib/adviser-requests";
import { withdrawAdviserRequest } from "@/app/(dashboard)/grants/advisers/request-actions";

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting for reply", tone: "bg-amber-100 text-amber-900" },
  accepted: { label: "Accepted", tone: "bg-emerald-100 text-emerald-800" },
  declined: { label: "Declined", tone: "bg-slate-100 text-slate-700" },
  withdrawn: { label: "Withdrawn", tone: "bg-slate-100 text-slate-700" },
  expired: { label: "No reply", tone: "bg-slate-100 text-slate-700" },
};

function dateText(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** The business's requests to advisers, with withdraw for the ones still waiting. */
export function YourRequests({ requests }: { requests: BusinessRequest[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (requests.length === 0) return null;

  async function withdraw(id: string) {
    setBusy(id);
    setError(null);
    const result: { error?: string } = await withdrawAdviserRequest(id).catch(() => ({ error: "Could not withdraw the request. Please try again." }));
    setBusy(null);
    if (result.error) setError(result.error);
    router.refresh();
  }

  return (
    <section aria-labelledby="your-requests" className="space-y-2 rounded-2xl border bg-white p-4">
      <h2 id="your-requests" className="text-base font-bold text-[#071a3a]">Your requests</h2>
      <ul className="divide-y">
        {requests.slice(0, 8).map((r) => {
          const status = STATUS[r.status] ?? STATUS.expired;
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-semibold text-[#071a3a]">{r.adviserName}</span>
                {r.grantName && <span className="text-muted-foreground"> · {r.grantName}</span>}
                <span className="block text-xs text-muted-foreground">
                  Sent {dateText(r.createdAt)}
                  {r.status === "pending" && ` · closes ${dateText(r.expiresAt)}`}
                  {r.status === "declined" && r.declineReason && ` · “${r.declineReason}”`}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
                {r.status === "pending" && (
                  <button type="button" onClick={() => withdraw(r.id)} disabled={busy !== null} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50 disabled:opacity-60">
                    {busy === r.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />} Withdraw
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
    </section>
  );
}
