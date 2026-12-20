"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Eye, Loader2, Mail, Send, X } from "lucide-react";
import { previewClientInvite, revokeClientInvite, sendClientInvite } from "@/app/(dashboard)/business-check/client-actions";

type Pending = { id: string; email: string; createdAt: string; expiresAt: string } | null;

/** Invite the client to take over their workspace: write, read the exact email, then send. */
export function InviteClientCard({ profileId, businessName, defaultName, pending }: { profileId: string; businessName: string; defaultName: string; pending: Pending }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [adviserName, setAdviserName] = useState(defaultName);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<{ to: string; subject: string; text: string } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"preview" | "send" | "cancel" | null>(null);
  const [, startTransition] = useTransition();
  const form = { profileId, email, adviserName, note };

  async function run(kind: "preview" | "send" | "cancel") {
    setBusy(kind);
    setMessage(null);
    try {
      if (kind === "preview") {
        const result = await previewClientInvite(form);
        if ("error" in result && result.error) setMessage({ ok: false, text: result.error });
        else if ("subject" in result) setPreview({ to: result.to!, subject: result.subject!, text: result.text! });
      } else if (kind === "send") {
        const result = await sendClientInvite(form);
        if ("error" in result && result.error) setMessage({ ok: false, text: result.error });
        else {
          setMessage({ ok: true, text: `Invite sent to ${email.trim()}.` });
          setPreview(null);
          setOpen(false);
          startTransition(() => router.refresh());
        }
      } else if (pending) {
        const result = await revokeClientInvite(pending.id);
        if ("error" in result && result.error) setMessage({ ok: false, text: result.error });
        else startTransition(() => router.refresh());
      }
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  const spinner = <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  const input = "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#071a3a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2167e8]";

  if (pending && !open) {
    return (
      <div className="mt-3 rounded-xl border bg-white p-3 text-sm text-[#071a3a]">
        <p>
          <Mail className="mr-1 inline h-4 w-4 text-blue-600" aria-hidden="true" />
          Invite sent to <strong>{pending.email}</strong> on {new Date(pending.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, waiting for them to accept
          (until {new Date(pending.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}).
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50">Send a new invite</button>
          <button type="button" onClick={() => run("cancel")} disabled={busy != null} className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">
            {busy === "cancel" ? spinner : <X className="h-3.5 w-3.5" aria-hidden="true" />} Cancel invite
          </button>
        </div>
        {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs font-semibold ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-3">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
          <Mail className="h-4 w-4" aria-hidden="true" /> Invite {businessName} to their workspace
        </button>
        {message && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700">{message.text}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border bg-white p-4 text-sm text-[#071a3a]">
      <p className="font-semibold">Invite {businessName} to take over this workspace</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        When they accept, the profile, matches and any draft applications move to their own account. You stay on as their adviser: you can prepare and review, but only
        they can submit, approve or pay, and they can remove you.
      </p>
      {preview ? (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground">To: {preview.to}</p>
          <p className="text-xs text-muted-foreground">Subject: {preview.subject}</p>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg border bg-slate-50 p-3 font-sans text-sm">{preview.text}</pre>
          <p className="mt-1 text-xs text-muted-foreground">The link in the real email is unique to this invite.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => run("send")} disabled={busy != null} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {busy === "send" ? spinner : <Send className="h-4 w-4" aria-hidden="true" />} Send invite
            </button>
            <button type="button" onClick={() => setPreview(null)} disabled={busy != null} className="min-h-10 rounded-lg border px-3 text-sm font-semibold hover:bg-slate-50">Edit</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-3">
          <label className="block text-xs font-semibold">
            Client’s email
            <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="founder@theirbusiness.co.uk" />
          </label>
          <label className="block text-xs font-semibold">
            Your name, as they know you
            <input value={adviserName} onChange={(e) => setAdviserName(e.target.value)} maxLength={80} className={input} />
          </label>
          <label className="block text-xs font-semibold">
            A short note (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className={input} placeholder="Great to meet you today. I've lined up the grants we talked about." />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => run("preview")} disabled={busy != null} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {busy === "preview" ? spinner : <Eye className="h-4 w-4" aria-hidden="true" />} Preview the email
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-10 rounded-lg border px-3 text-sm font-semibold hover:bg-slate-50">Not now</button>
          </div>
        </div>
      )}
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs font-semibold ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
    </div>
  );
}
