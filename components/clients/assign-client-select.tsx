"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { assignClient } from "@/app/(dashboard)/settings/team-actions";

/** Owners and admins assign a client to a colleague (or nobody). */
export function AssignClientSelect({ profileId, assignedUserId, members }: { profileId: string; assignedUserId: string | null; members: Array<{ userId: string; name: string }> }) {
  const router = useRouter();
  const [value, setValue] = useState(assignedUserId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function change(next: string) {
    const previous = value;
    setValue(next);
    setBusy(true);
    setError(null);
    const result = await assignClient(profileId, next || null).catch(() => ({ error: "Could not assign. Please try again." }));
    setBusy(false);
    if ("error" in result && result.error) {
      setValue(previous);
      setError(result.error);
    } else router.refresh();
  }
  return (
    <span className="block">
      <label className="sr-only" htmlFor={`assign-${profileId}`}>Assigned adviser</label>
      <select id={`assign-${profileId}`} value={value} disabled={busy} onChange={(e) => change(e.target.value)} className="min-h-9 max-w-[11rem] rounded-lg border bg-white px-2 text-xs">
        <option value="">Unassigned</option>
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>{m.name}</option>
        ))}
      </select>
      {error && <span role="alert" className="block text-xs font-semibold text-red-700">{error}</span>}
    </span>
  );
}
