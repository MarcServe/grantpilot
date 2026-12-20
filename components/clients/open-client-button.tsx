"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { switchBusinessProfile } from "@/app/(dashboard)/profile/actions";
import { switchWorkspace } from "@/app/(dashboard)/business-check/client-actions";

/** Open a client: their profile in your account, or their own workspace, then go to `to`. */
export function OpenClientButton({
  location,
  profileId,
  organisationId,
  ownOrganisationId,
  to = "/dashboard",
  label = "Open",
  variant = "primary",
}: {
  location: "profile" | "workspace";
  profileId: string;
  organisationId: string;
  ownOrganisationId: string;
  to?: string;
  label?: string;
  variant?: "primary" | "link";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setError(null);
    try {
      // A client profile lives in your own account: make sure that's the workspace, then pick it.
      const workspace = await switchWorkspace(location === "workspace" ? organisationId : ownOrganisationId);
      if (workspace.error) throw new Error(workspace.error);
      if (location === "profile") {
        const result = await switchBusinessProfile(profileId);
        if (result.error) throw new Error(result.error);
      }
      router.push(to);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this client.");
      setBusy(false);
    }
  }
  const style =
    variant === "primary"
      ? "inline-flex min-h-10 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      : "inline-flex min-h-10 items-center gap-1 px-1 text-sm font-semibold text-blue-700 hover:underline disabled:opacity-60";
  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={open} disabled={busy} className={style}>
        {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {label}
        {variant === "primary" && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </button>
      {error && <span role="alert" className="text-xs font-semibold text-red-700">{error}</span>}
    </span>
  );
}
