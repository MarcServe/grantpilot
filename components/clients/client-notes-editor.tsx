"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Loader2, Tag } from "lucide-react";
import { saveClientNotes } from "@/app/(dashboard)/clients/actions";

/** Set a client's cohort and a private note (only your account sees them). */
export function ClientNotesEditor({ profileId, cohort, notes, cohorts }: { profileId: string; cohort: string | null; notes: string | null; cohorts: string[] }) {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(cohort ?? "");
  const [note, setNote] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const result = await saveClientNotes(profileId, value, note).catch(() => ({ error: "Could not save. Please try again." }));
    setBusy(false);
    if ("error" in result && result.error) setError(result.error);
    else {
      setOpen(false);
      router.refresh();
    }
  }

  if (!open) {
    return (
      <span className="block">
        {notes && <span className="mt-1 block max-w-xs text-xs italic text-[#51627d] [overflow-wrap:anywhere]">{notes}</span>}
        <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
          <Tag className="h-3.5 w-3.5" aria-hidden="true" /> {cohort || notes ? "Edit cohort or note" : "Add cohort or note"}
        </button>
      </span>
    );
  }
  return (
    <div className="mt-2 grid max-w-xs gap-2 rounded-lg border bg-white p-2 text-xs">
      <label className="font-semibold">
        Cohort
        <input value={value} onChange={(e) => setValue(e.target.value)} list={listId} maxLength={60} placeholder="e.g. Spring 2027 accelerator" className="mt-1 w-full rounded border px-2 py-1.5 text-sm font-normal" />
        <datalist id={listId}>{cohorts.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className="font-semibold">
        Private note
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} className="mt-1 w-full rounded border px-2 py-1.5 text-sm font-normal" placeholder="Only your account sees this" />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={busy} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 font-bold text-white hover:bg-blue-700 disabled:opacity-60">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Save
        </button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-9 rounded-lg border px-3 font-bold hover:bg-slate-50">Cancel</button>
      </div>
      {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
    </div>
  );
}
