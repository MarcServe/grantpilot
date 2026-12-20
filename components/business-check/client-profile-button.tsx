"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { createClientProfileFromCheck } from "@/app/(dashboard)/profile/actions";

/**
 * "Find grants for this client": makes (or opens) the client's profile in the adviser's account,
 * filled from the check, then asks for what public records can't say.
 */
export function ClientProfileButton({ checkId, hasProfile }: { checkId: string; hasProfile: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; upgrade: boolean } | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const result = await createClientProfileFromCheck(checkId);
      if ("error" in result && result.error) {
        setError({ text: result.error, upgrade: "code" in result && result.code === "LIMIT_REACHED" });
        return;
      }
      if ("href" in result && result.href) {
        router.push(result.href);
        router.refresh();
      }
    } catch {
      setError({ text: "We could not open the client profile. Please try again.", upgrade: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
        {hasProfile ? "Open client’s grants" : "Find grants for this client"}
      </button>
      {error && (
        <span role="alert" className="max-w-sm text-xs font-semibold text-red-700">
          {error.text}{" "}
          {error.upgrade && <Link href="/billing" className="underline">See plans</Link>}
        </span>
      )}
    </span>
  );
}
