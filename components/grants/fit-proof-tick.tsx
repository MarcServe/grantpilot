"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckSquare, Loader2, Square } from "lucide-react";

/** "I have this": the business marks that it holds the evidence an area needs. */
export function FitProofTick({ grantId, itemKey, held, proof }: { grantId: string; itemKey: string; held: boolean; proof: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/grants/${grantId}/fit-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: itemKey, ok: held ? null : true, text: proof }),
      });
      if (!response.ok) {
        setError("We could not save that. Please try again.");
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("We could not save that. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const Icon = saving || pending ? Loader2 : held ? CheckSquare : Square;
  return (
    <span className="mt-1 block">
      <button
        type="button"
        role="checkbox"
        aria-checked={held}
        disabled={saving || pending}
        onClick={toggle}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-xs font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8] disabled:opacity-60 ${held ? "text-emerald-800" : "text-[#2167e8]"}`}
      >
        <Icon className={`h-4 w-4 ${saving || pending ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
        {held ? "You have this" : "I have this"}
      </button>
      {error && <span role="alert" className="block text-xs font-semibold text-red-700">{error}</span>}
    </span>
  );
}
