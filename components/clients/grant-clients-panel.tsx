"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Play, Users } from "lucide-react";
import type { GrantClient } from "@/lib/grant-clients";
import { startDraftApplications } from "@/app/(dashboard)/clients/grant-actions";
import { OpenClientButton } from "@/components/clients/open-client-button";

const BAND: Record<string, { label: string; tone: string }> = {
  strong: { label: "Strong fit", tone: "bg-emerald-100 text-emerald-800" },
  within_reach: { label: "Within reach", tone: "bg-amber-100 text-amber-900" },
  weak: { label: "Weak fit", tone: "bg-slate-100 text-slate-700" },
};

/** On a grant page, for advisers: which clients fit it, and draft applications for several at once. */
export function GrantClientsPanel({ grantId, clients, ownOrganisationId, canBulkStart = true }: { grantId: string; clients: GrantClient[]; ownOrganisationId: string; canBulkStart?: boolean }) {
  const router = useRouter();
  const startable = clients.filter((c) => !c.applicationId && c.band && c.band !== "weak");
  const [chosen, setChosen] = useState<Set<string>>(new Set(startable.filter((c) => c.band === "strong").map((c) => c.profileId)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function start() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await startDraftApplications(grantId, [...chosen]);
      if ("error" in result && result.error) setMessage({ ok: false, text: result.error });
      else {
        const started = result.started ?? [];
        const already = result.alreadyApplied ?? [];
        const failed = result.failed ?? [];
        const parts = [`Started ${started.length} draft${started.length === 1 ? "" : "s"}`];
        if (already.length) parts.push(`${already.length} already had an application`);
        if (result.overLimit) parts.push(`${result.overLimit} left for next time (${result.max} at once)`);
        const failures = failed.map((f) => `${f.name}: ${f.reason}`).join(" · ");
        setMessage({ ok: failed.length === 0, text: `${parts.join(", ")}.${failures ? ` Not started: ${failures}` : ""}` });
        setChosen(new Set());
        router.refresh();
      }
    } catch {
      setMessage({ ok: false, text: "Could not start the drafts. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section id="your-clients" aria-labelledby="your-clients-title" className="mt-4 rounded-2xl border border-violet-200 bg-violet-50/40 p-4 sm:p-5">
      <h3 id="your-clients-title" className="flex items-center gap-2 text-base font-bold text-[#071a3a]">
        <Users className="h-5 w-5 text-violet-700" aria-hidden="true" /> Which of your clients fit?
      </h3>
      {clients.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No client has been scored for this grant yet.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-[#51627d]">
            {canBulkStart
              ? "Start draft applications for the clients you choose. Nothing is submitted: each client reviews and submits their own."
              : "Open a client to start their application from their grant page."}
          </p>
          <ul className="mt-3 divide-y rounded-xl border bg-white">
            {clients.map((c) => {
              const canStart = !c.applicationId && c.band !== null && c.band !== "weak";
              return (
                <li key={c.profileId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  {canBulkStart && <input
                    type="checkbox"
                    aria-label={`Start a draft for ${c.name}`}
                    disabled={!canStart || busy}
                    checked={chosen.has(c.profileId)}
                    onChange={() => toggle(c.profileId)}
                    className="h-5 w-5 accent-blue-600 disabled:opacity-40"
                  />}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{c.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.score == null ? "Not scored yet" : `${Math.round(c.score)}% fit`}
                      {c.applicationId && " · Application started"}
                      {c.location === "workspace" && " · Their workspace"}
                    </span>
                  </span>
                  <span className={`flex basis-full items-center gap-3 sm:basis-auto ${canBulkStart ? "pl-8 sm:pl-0" : ""}`}>
                  {c.band && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${BAND[c.band].tone}`}>{BAND[c.band].label}</span>}
                  <OpenClientButton
                    location={c.location}
                    profileId={c.profileId}
                    organisationId={c.organisationId}
                    ownOrganisationId={ownOrganisationId}
                    to={c.applicationId ? `/applications/${c.applicationId}` : `/grants/${grantId}?from=clients`}
                    label={c.applicationId ? "Open application" : "Open"}
                    variant="link"
                  />
                  </span>
                </li>
              );
            })}
          </ul>
          {!canBulkStart ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Starting drafts for several clients at once is on Pro and Business.{" "}
              <Link href="/billing" className="font-semibold text-blue-700 hover:underline">See plans</Link>
            </p>
          ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={start} disabled={busy || chosen.size === 0} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              Start draft applications ({chosen.size})
            </button>
            <span className="text-xs text-muted-foreground">Each draft uses one of the account’s monthly application preps.</span>
          </div>
          )}
          {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-sm font-semibold ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
        </>
      )}
    </section>
  );
}
