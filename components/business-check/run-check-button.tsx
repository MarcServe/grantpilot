"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Search } from "lucide-react";

/**
 * Runs the business check. Asks for a company number when the Business DNA has none.
 * A recent check (under 30 days) is reused unless "refresh" is pressed.
 */
export function RunCheckButton({
  needsNumber,
  refresh = false,
  label,
  audience = "self",
  companyNumber,
}: {
  needsNumber?: boolean;
  refresh?: boolean;
  label?: string;
  /** "adviser": check a client's company and open the saved check. */
  audience?: "self" | "adviser";
  /** For "run again" on a saved client check. */
  companyNumber?: string;
}) {
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [state, setState] = useState<"idle" | "running">("idle");
  const [error, setError] = useState<{ text: string; upgrade?: string } | null>(null);

  async function run(event?: React.FormEvent) {
    event?.preventDefault();
    setError(null);
    setState("running");
    const res = await fetch("/api/business-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audience, refresh, companyNumber: needsNumber ? number : companyNumber }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setState("idle");
    if (!res?.ok) {
      setError({ text: data.error ?? "We couldn't finish the check just now. Please try again.", upgrade: data.upgradeHref });
      return;
    }
    if (audience === "adviser" && data.check?.id) {
      router.push(`/business-check/${data.check.id}`);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={run} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      {needsNumber && (
        <label className="flex flex-col text-sm font-semibold text-[#071a3a] sm:w-56">
          <span className="sr-only">Companies House number</span>
          <input
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            required
            inputMode="text"
            autoComplete="off"
            placeholder="Company number, e.g. 01234567"
            className="h-10 rounded-lg border px-3 font-normal"
          />
        </label>
      )}
      <button
        type="submit"
        disabled={state === "running"}
        className={
          refresh
            ? "inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60"
            : "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        }
      >
        {state === "running" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : refresh ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
        {state === "running" ? "Checking public records…" : label ?? (refresh ? "Run again" : audience === "adviser" ? "Check this company" : "Run my business check")}
      </button>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error.text}{" "}
          {error.upgrade && <Link href={error.upgrade} className="font-semibold underline">See plans</Link>}
        </p>
      )}
    </form>
  );
}
