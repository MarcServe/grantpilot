"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Loader2, RotateCcw, X } from "lucide-react";

/**
 * The two answers that settle a fit check the listing could not: it holds for this business,
 * or it does not. For a "not open to" rule the safe answer is "that's not us".
 */
export function FitAnswerButtons({
  grantId,
  itemKey,
  text,
  exclusion = false,
  answered = false,
  wording = "us",
  suggestion,
}: {
  grantId: string;
  itemKey: string;
  text: string;
  exclusion?: boolean;
  answered?: boolean;
  /**
   * "us": a fact about the business. "fits": what the money is for. "can": a condition to meet.
   * "confirm": the funder's written confirmation, which has only a yes.
   */
  wording?: "us" | "fits" | "can" | "confirm";
  /** The business's answer to the same check on another grant: shown, and saved here only on a tap. */
  suggestion?: { ok: boolean; grantId: string; grantName: string };
}) {
  const yes = exclusion ? "That's not us" : wording === "confirm" ? "Mark as confirmed in writing" : wording === "fits" ? "Yes, it fits" : wording === "can" ? "Yes, we can" : "Yes, that's us";
  const no = exclusion ? "That is us" : wording === "fits" ? "No, it doesn't" : wording === "can" ? "No, we can't" : "No, it isn't";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<"yes" | "no" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = saving != null || pending;

  async function answer(ok: boolean | null, which: "yes" | "no" | "clear") {
    setSaving(which);
    setError(null);
    try {
      const response = await fetch(`/api/grants/${grantId}/fit-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: itemKey, ok, text }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "We could not save your answer. Please try again.");
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("We could not save your answer. Please try again.");
    } finally {
      setSaving(null);
    }
  }

  const button = "inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 text-xs font-bold disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8]";
  const spinner = <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />;

  const offer = !answered && suggestion && (suggestion.ok || wording !== "confirm") ? suggestion : null;

  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {offer && (
        <span className="flex basis-full flex-wrap items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-[#243a5a] dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          <span>
            On{" "}
            <a href={`/grants/${offer.grantId}`} className="font-semibold underline underline-offset-2">
              {offer.grantName}
            </a>{" "}
            you answered &ldquo;{offer.ok ? yes : no}&rdquo;.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => answer(offer.ok, offer.ok ? "yes" : "no")}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-blue-600 bg-white px-2.5 font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:bg-transparent dark:text-blue-100"
          >
            {saving != null ? spinner : <Check className="h-3.5 w-3.5" aria-hidden="true" />} Use the same answer here
          </button>
        </span>
      )}
      {answered ? (
        <button type="button" disabled={busy} onClick={() => answer(null, "clear")} className={`${button} border-slate-300 bg-white text-[#243a5a] hover:bg-slate-50`}>
          {saving === "clear" ? spinner : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Change my answer
        </button>
      ) : (
        <>
          <button type="button" disabled={busy} onClick={() => answer(true, "yes")} className={`${button} border-emerald-600 bg-emerald-700 text-white hover:bg-emerald-800`}>
            {saving === "yes" ? spinner : <Check className="h-3.5 w-3.5" aria-hidden="true" />} {yes}
          </button>
          {wording !== "confirm" && <button type="button" disabled={busy} onClick={() => answer(false, "no")} className={`${button} border-slate-300 bg-white text-[#243a5a] hover:bg-slate-50`}>
            {saving === "no" ? spinner : <X className="h-3.5 w-3.5" aria-hidden="true" />} {no}
          </button>}
        </>
      )}
      {error && (
        <span role="alert" className="basis-full text-xs font-semibold text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
