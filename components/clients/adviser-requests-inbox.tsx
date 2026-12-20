"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Inbox, Loader2 } from "lucide-react";
import type { InboxRequest } from "@/lib/adviser-requests";
import { respondToAdviserRequest } from "@/app/(dashboard)/clients/request-actions";

function dateText(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const DONE: Record<string, string> = { accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn by the business", expired: "Closed without a reply" };

function RequestRow({ request, canAnswer }: { request: InboxRequest; canAnswer: boolean }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"accepted" | "declined" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(decision: "accepted" | "declined") {
    setBusy(decision);
    setError(null);
    const result: { error?: string } = await respondToAdviserRequest(request.id, decision, reason).catch(() => ({ error: "Could not save your answer. Please try again." }));
    setBusy(null);
    if (result.error) return setError(result.error);
    router.refresh();
  }

  const open = request.status === "pending";
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-[#071a3a]">{request.businessName}</p>
          <p className="text-xs text-muted-foreground">{[request.sector, request.location, `asked ${dateText(request.createdAt)}`].filter(Boolean).join(" · ")}</p>
          {request.grantName && <p className="mt-1 text-sm font-medium text-[#243a5a]">About: {request.grantName}</p>}
        </div>
        {open ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Closes {dateText(request.expiresAt)}</span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{DONE[request.status] ?? request.status}</span>
        )}
      </div>
      <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-[#071a3a]">“{request.message}”</p>
      {open && canAnswer && (
        <div className="space-y-2">
          {declining && (
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="A short note for the business (optional)" className="w-full rounded-md border p-2 text-sm" aria-label="Note for the business" />
          )}
          <div className="flex flex-wrap gap-2">
            {!declining ? (
              <>
                <button type="button" onClick={() => answer("accepted")} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                  {busy === "accepted" && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Accept and join their workspace
                </button>
                <button type="button" onClick={() => setDeclining(true)} disabled={busy !== null} className="min-h-11 rounded-lg border px-4 text-sm font-bold hover:bg-slate-50">Decline</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => answer("declined")} disabled={busy !== null} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                  {busy === "declined" && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Send decline
                </button>
                <button type="button" onClick={() => setDeclining(false)} disabled={busy !== null} className="min-h-11 rounded-lg border px-4 text-sm font-bold hover:bg-slate-50">Back</button>
              </>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
    </li>
  );
}

/** Requests from businesses that found this adviser on GrantsCopilot. */
export function AdviserRequestsInbox({ requests, canAnswer }: { requests: InboxRequest[]; canAnswer: boolean }) {
  if (requests.length === 0) return null;
  const waiting = requests.filter((r) => r.status === "pending").length;
  return (
    <section id="requests" aria-labelledby="requests-heading" className="scroll-mt-20 overflow-hidden rounded-2xl border bg-card">
      <div className="border-b px-4 py-3">
        <h2 id="requests-heading" className="flex items-center gap-2 text-base font-bold text-[#071a3a]">
          <Inbox className="h-4 w-4 text-blue-600" aria-hidden="true" /> Requests from businesses
          {waiting > 0 && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">{waiting} waiting</span>}
        </h2>
        <p className="text-xs text-muted-foreground">Accepting adds you to their workspace as their adviser and they appear in your clients below. Requests close after 7 days.</p>
      </div>
      <ul className="divide-y">
        {requests.map((r) => (
          <RequestRow key={r.id} request={r} canAnswer={canAnswer} />
        ))}
      </ul>
    </section>
  );
}
