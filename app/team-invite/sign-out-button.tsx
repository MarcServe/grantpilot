"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/** Signs out, then opens sign-in so the invited person comes straight back to this invite. */
export function SignOutAndReturnButton({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    await createClient().auth.signOut().catch(() => undefined);
    router.push(`/sign-in?redirect=${encodeURIComponent(returnTo)}`);
    router.refresh();
  }
  return (
    <button
      type="button"
      onClick={signOut}
      disabled={busy}
      className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border px-5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
      Sign out and use the invited email
    </button>
  );
}
