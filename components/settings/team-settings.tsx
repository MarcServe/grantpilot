"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Mail, UserMinus, Users } from "lucide-react";
import type { TeamInviteRow, TeamMember } from "@/lib/adviser-team";
import { inviteTeammate, removeTeamMember, revokeTeamInvite, setTeamMemberRole } from "@/app/(dashboard)/settings/team-actions";

/** Settings → Team, for an adviser account's owners and admins. */
export function TeamSettings({ members, invites, currentUserId, defaultName, seats }: { members: TeamMember[]; invites: TeamInviteRow[]; currentUserId: string; defaultName: string; seats?: { used: number; total: number; message?: string } }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"MEMBER" | "ADMIN">("MEMBER");
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(key: string, work: () => Promise<{ error?: string; success?: boolean }>, done?: string) {
    setBusy(key);
    setMessage(null);
    const result = await work().catch(() => ({ error: "Something went wrong. Please try again." }));
    setBusy(null);
    if (result.error) setMessage({ ok: false, text: result.error });
    else {
      if (done) setMessage({ ok: true, text: done });
      router.refresh();
    }
  }
  const full = seats ? seats.used >= seats.total : false;
  const spin = <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  const input = "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal";

  return (
    <div className="space-y-4 text-sm">
      <ul className="divide-y rounded-xl border">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <span className="min-w-0">
              <span className="block font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{m.email}{m.userId === currentUserId && " (you)"}</span>
              <span className="text-xs text-muted-foreground">{m.role === "OWNER" ? "Owner" : m.role === "ADMIN" ? "Admin" : "Team member"}</span>
            </span>
            {m.role !== "OWNER" && m.userId !== currentUserId && (
              <span className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`role-${m.id}`}>Role for {m.email}</label>
                <select
                  id={`role-${m.id}`}
                  value={m.role === "ADMIN" ? "ADMIN" : "MEMBER"}
                  disabled={busy != null}
                  onChange={(e) => run(`role:${m.id}`, () => setTeamMemberRole(m.id, e.target.value as "MEMBER" | "ADMIN"))}
                  className="min-h-9 rounded-lg border bg-white px-2 text-xs"
                >
                  <option value="MEMBER">Team member</option>
                  <option value="ADMIN">Admin</option>
                </select>
                <button type="button" disabled={busy != null} onClick={() => run(`remove:${m.id}`, () => removeTeamMember(m.id), `${m.email} removed.`)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">
                  {busy === `remove:${m.id}` ? spin : <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />} Remove
                </button>
              </span>
            )}
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 p-3">
            <span className="min-w-0">
              <span className="block font-medium text-[#071a3a] [overflow-wrap:anywhere]">{i.email}</span>
              <span className="text-xs text-muted-foreground">
                Invited as {i.role === "ADMIN" ? "admin" : "team member"} on {new Date(i.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, waiting to accept
              </span>
            </span>
            <button type="button" disabled={busy != null} onClick={() => run(`revoke:${i.id}`, () => revokeTeamInvite(i.id))} className="min-h-9 rounded-lg border px-3 text-xs font-bold hover:bg-slate-100 disabled:opacity-60">
              Cancel invite
            </button>
          </li>
        ))}
      </ul>

      <div className="rounded-xl border p-3">
        <p className="flex items-center gap-1.5 font-semibold text-[#071a3a]"><Users className="h-4 w-4 text-blue-600" aria-hidden="true" /> Invite a colleague</p>
        {seats && (
          <p className="mt-1 text-xs text-muted-foreground">
            {seats.total === 0 ? "Your plan doesn’t include colleagues." : `${seats.used} of ${seats.total} colleague ${seats.total === 1 ? "seat" : "seats"} used, including invites waiting to be accepted.`}
          </p>
        )}
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
          <label className="text-xs font-semibold">
            Their email
            <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="colleague@yourfirm.co.uk" />
          </label>
          <label className="text-xs font-semibold">
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as "MEMBER" | "ADMIN")} className={`${input} min-h-[38px]`}>
              <option value="MEMBER">Team member</option>
              <option value="ADMIN">Admin</option>
            </select>
          </label>
          <label className="text-xs font-semibold sm:col-span-2">
            Your name, as they know you
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={input} />
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Team members see all your clients and can prepare applications. Admins can also manage the team and assign clients.</p>
        {full ? (
          <p className="mt-2 text-xs font-semibold text-[#071a3a]">
            {seats?.message}{" "}
            <Link href="/billing" className="text-blue-700 hover:underline">See plans</Link>
          </p>
        ) : (
        <button
          type="button"
          disabled={busy != null || !email.trim()}
          onClick={() => run("invite", () => inviteTeammate(email, role, name), `Invite sent to ${email.trim()}.`).then(() => setEmail(""))}
          className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {busy === "invite" ? spin : <Mail className="h-4 w-4" aria-hidden="true" />} Send invite
        </button>
        )}
      </div>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm font-semibold ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
    </div>
  );
}
