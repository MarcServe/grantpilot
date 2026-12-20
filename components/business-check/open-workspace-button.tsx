"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { switchWorkspace } from "@/app/(dashboard)/business-check/client-actions";

export function OpenWorkspaceButton({ organisationId }: { organisationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setError(null);
    const result = await switchWorkspace(organisationId).catch(() => ({ error: "Could not open the workspace." }));
    setBusy(false);
    if ("error" in result && result.error) setError(result.error);
    else {
      router.push("/dashboard");
      router.refresh();
    }
  }
  return (
    <span className="flex flex-col items-end">
      <button type="button" onClick={open} disabled={busy} className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null} Open <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
      {error && <span role="alert" className="text-xs font-semibold text-red-700">{error}</span>}
    </span>
  );
}
