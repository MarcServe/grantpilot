"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Loader2, Users } from "lucide-react";
import { switchBusinessProfile } from "@/app/(dashboard)/profile/actions";
import { switchWorkspace } from "@/app/(dashboard)/business-check/client-actions";

/**
 * Shown on every page while you work on a client: whose business this is, and one click back to
 * your own. "profile" = a client profile in your account; "workspace" = a client's own workspace.
 */
export function ClientContextBar({ kind, clientName, ownOrganisationId, ownProfileId }: { kind: "profile" | "workspace"; clientName: string; ownOrganisationId: string; ownProfileId: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function back() {
    setBusy(true);
    try {
      await switchWorkspace(ownOrganisationId);
      if (ownProfileId) await switchBusinessProfile(ownProfileId);
      router.push("/clients");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="note" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950">
      <span className="flex min-w-0 items-center gap-2">
        <Users className="h-4 w-4 shrink-0 text-violet-700" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {kind === "workspace" ? "Working in your client’s workspace: " : "Working on your client: "}
          <strong>{clientName}</strong>
        </span>
      </span>
      <button type="button" onClick={back} disabled={busy} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-violet-300 bg-white px-3 text-xs font-bold text-violet-900 hover:bg-violet-100 disabled:opacity-60">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
        Back to your clients
      </button>
    </div>
  );
}
