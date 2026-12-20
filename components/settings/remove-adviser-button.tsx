"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, UserMinus } from "lucide-react";
import { removeAdviser } from "@/app/(dashboard)/business-check/client-actions";

export function RemoveAdviserButton({ memberId, email }: { memberId: string; email: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true);
    setError(null);
    const result = await removeAdviser(memberId).catch(() => ({ error: "Could not remove access. Please try again." }));
    setBusy(false);
    if ("error" in result && result.error) setError(result.error);
    else router.refresh();
  }
  return (
    <span className="flex flex-col items-end gap-1">
      {confirming ? (
        <span className="flex flex-wrap items-center justify-end gap-2 text-xs">
          <span>Remove {email}’s access?</span>
          <button type="button" onClick={remove} disabled={busy} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-red-600 px-3 font-bold text-white hover:bg-red-700 disabled:opacity-60">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Remove
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="min-h-9 rounded-lg border px-3 font-bold hover:bg-slate-50">Keep</button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-bold text-red-700 hover:bg-red-50">
          <UserMinus className="h-3.5 w-3.5" aria-hidden="true" /> Remove access
        </button>
      )}
      {error && <span role="alert" className="text-xs font-semibold text-red-700">{error}</span>}
    </span>
  );
}
