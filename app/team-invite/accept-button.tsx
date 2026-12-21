"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { acceptTeamInvite } from "./actions";

export function AcceptTeamInviteButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function accept() {
    setBusy(true);
    setError(null);
    const result = await acceptTeamInvite(token).catch(() => ({ error: "We couldn't accept the invite. Please try again." }));
    if ("error" in result && result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("href" in result && result.href ? result.href : "/clients");
    router.refresh();
  }
  return (
    <div>
      <button type="button" onClick={accept} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />} Join the team
      </button>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
