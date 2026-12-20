"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { setAccountType } from "@/app/(dashboard)/clients/actions";

/** Set up, or switch, the account as a business or as an adviser, incubator or partner. */
export function AccountTypeForm({ current, defaultName, onboarding = false }: { current: "business" | "adviser"; defaultName: string; onboarding?: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState<"business" | "adviser">(onboarding ? "adviser" : current);
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    const result = await setAccountType(kind, kind === "adviser" ? name : undefined).catch(() => ({ error: "Could not save. Please try again." }));
    if ("error" in result && result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("href" in result && result.href ? result.href : "/dashboard");
    router.refresh();
  }
  return (
    <div className="space-y-3 text-sm">
      {!onboarding && (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Account type">
          {([
            ["business", "A business", "Your own business's grants on your dashboard."],
            ["adviser", "An adviser, incubator or partner", "Your clients first, with their matches, deadlines and applications."],
          ] as const).map(([value, title, hint]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={`rounded-lg border p-3 text-left ${kind === value ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600" : "hover:bg-muted/50"}`}
            >
              <span className="block font-semibold">{title}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </button>
          ))}
        </div>
      )}
      {kind === "adviser" && (
        <label className="block text-xs font-semibold">
          Your organisation’s name, as clients know it
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="mt-1 w-full max-w-md rounded-lg border bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. Bristol Growth Partners" />
        </label>
      )}
      <button
        type="button"
        onClick={save}
        disabled={busy || (!onboarding && kind === current) || (kind === "adviser" && name.trim().length < 2)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {onboarding ? "Set up my adviser account" : "Save"}
      </button>
      {error && <p role="alert" className="text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
