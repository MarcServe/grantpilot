"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Loader2, UserRoundPen } from "lucide-react";
import { applyBusinessCheckUpdates } from "@/app/(dashboard)/profile/actions";
import type { ProfileFill } from "@/lib/business-check/profile-fill";

const show = (value: string | number | null) => (value == null ? "—" : typeof value === "number" ? value.toLocaleString("en-GB") : value);

/** Fill the Business DNA from the check: empty fields at once, differences only where chosen. */
export function ProfileFillPanel({ checkId, fill, differs }: { checkId: string; fill: ProfileFill[]; differs: ProfileFill[] }) {
  const router = useRouter();
  const [replace, setReplace] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const response = await applyBusinessCheckUpdates(checkId, [...replace]);
      if ("error" in response && response.error) setResult({ ok: false, text: response.error });
      else {
        const count = "updated" in response ? response.updated ?? 0 : 0;
        setResult({ ok: true, text: count === 1 ? "1 field updated in your Business DNA." : `${count} fields updated in your Business DNA.` });
        startTransition(() => router.refresh());
      }
    } catch {
      setResult({ ok: false, text: "We could not update your profile. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  const toggle = (field: string) =>
    setReplace((current) => {
      const next = new Set(current);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });

  const nothingChosen = fill.length === 0 && replace.size === 0;

  return (
    <section data-print-hidden className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 dark:border-blue-900 dark:bg-blue-950/30">
      <h2 className="flex items-center gap-2 text-base font-bold text-[#071a3a] dark:text-blue-50">
        <UserRoundPen className="h-5 w-5 text-blue-600" aria-hidden="true" /> Update your Business DNA from public records
      </h2>
      <p className="mt-1 text-sm text-[#243a5a] dark:text-blue-100">
        Save typing: we can fill in what Companies House, your filed accounts and UKRI already show.
      </p>

      {fill.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-semibold text-[#071a3a] dark:text-blue-50">
            {fill.length === 1 ? "1 empty field will be filled" : `${fill.length} empty fields will be filled`}
          </p>
          <ul className="mt-1.5 space-y-1 text-sm">
            {fill.map((item) => (
              <li key={item.field} className="flex flex-wrap gap-x-2">
                <span className="font-medium text-[#071a3a] dark:text-blue-50">{item.label}:</span>
                <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{show(item.value)}</span>
                <span className="text-xs text-muted-foreground">({item.source})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {differs.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-[#071a3a] dark:text-blue-50">Your profile says something different. Keep it, or replace it?</p>
          <ul className="mt-2 space-y-2">
            {differs.map((item) => {
              const chosen = replace.has(item.field);
              return (
                <li key={item.field} className="rounded-xl border bg-card p-3 text-sm">
                  <p className="font-medium text-[#071a3a]">{item.label}</p>
                  <div className="mt-1 grid gap-1 sm:grid-cols-2">
                    <p className="min-w-0 [overflow-wrap:anywhere]"><span className="text-xs text-muted-foreground">Your profile: </span>{show(item.current)}</p>
                    <p className="min-w-0 [overflow-wrap:anywhere]"><span className="text-xs text-muted-foreground">{item.source}: </span>{show(item.value)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${item.label}: keep or replace`}>
                    {[false, true].map((option) => (
                      <button
                        key={String(option)}
                        type="button"
                        role="radio"
                        aria-checked={chosen === option}
                        onClick={() => chosen !== option && toggle(item.field)}
                        className={`min-h-10 rounded-lg border px-3 text-xs font-bold ${chosen === option ? "border-blue-600 bg-blue-600 text-white" : "bg-white text-[#243a5a] hover:bg-slate-50"}`}
                      >
                        {option ? "Replace with public record" : "Keep mine"}
                      </button>
                    ))}
                    <Link href={`/profile?step=${item.step}&field=${item.field}`} className="inline-flex min-h-10 items-center px-2 text-xs font-semibold text-blue-700 hover:underline">
                      Edit it myself
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving || pending || nothingChosen}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {saving || pending ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          Update my profile
        </button>
        {nothingChosen && <span className="text-xs text-muted-foreground">Choose “Replace” on any difference you want to update.</span>}
        {result && (
          <span role={result.ok ? "status" : "alert"} className={`text-sm font-semibold ${result.ok ? "text-emerald-700" : "text-red-700"}`}>
            {result.text}
          </span>
        )}
      </div>
    </section>
  );
}
