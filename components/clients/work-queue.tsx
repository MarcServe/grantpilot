"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { AlertCircle, CalendarClock, CheckCheck, FileWarning, Inbox, ListChecks, MailQuestion, MessageCircleQuestion } from "lucide-react";
import type { QueueItem, QueueKind } from "@/lib/adviser-queue";
import { OpenClientButton } from "@/components/clients/open-client-button";

const ICON: Record<QueueKind, typeof CalendarClock> = {
  deadline: CalendarClock,
  answers: MessageCircleQuestion,
  review: ListChecks,
  documents: FileWarning,
  request: Inbox,
  invite: MailQuestion,
};

const SNOOZE_KEY = "grantscopilot.queue.snoozed";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
const readStore = () => {
  try {
    return window.localStorage.getItem(SNOOZE_KEY) ?? "{}";
  } catch {
    return "{}";
  }
};

/** Items snoozed today stay hidden until tomorrow, or until the work itself changes (a new key). */
function snoozedToday(stored: string, today: string): Set<string> {
  try {
    const entries = JSON.parse(stored) as Record<string, string>;
    return new Set(Object.entries(entries).filter(([, onDay]) => onDay === today).map(([key]) => key));
  } catch {
    return new Set();
  }
}

/** "This week": what to do across every client, most urgent first. */
export function WorkQueue({ items, ownOrganisationId, showAll, today }: { items: QueueItem[]; ownOrganisationId: string; showAll: boolean; today: string }) {
  // Read from the browser's storage; the server render shows everything.
  const stored = useSyncExternalStore(subscribe, readStore, () => "{}");
  const snoozed = useMemo(() => snoozedToday(stored, today), [stored, today]);
  const visible = useMemo(() => items.filter((item) => !snoozed.has(item.key)), [items, snoozed]);
  const shown = showAll ? visible : visible.slice(0, 8);

  function snooze(key: string) {
    try {
      const stored = JSON.parse(window.localStorage.getItem(SNOOZE_KEY) ?? "{}") as Record<string, string>;
      // Keep only today's entries, so the store never grows.
      const kept = Object.fromEntries(Object.entries(stored).filter(([, onDay]) => onDay === today));
      kept[key] = today;
      window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(kept));
    } catch {
      // Storage is optional.
    }
    listeners.forEach((listener) => listener());
  }

  return (
    <section aria-labelledby="work-queue-heading" className="rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="work-queue-heading" className="text-base font-bold text-[#071a3a]">This week</h2>
        <span className="text-xs text-muted-foreground">
          {visible.length === 0 ? "Nothing waiting" : `${visible.length} thing${visible.length === 1 ? "" : "s"} to do`}
        </span>
      </div>
      {visible.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-emerald-800">
          <CheckCheck className="h-4 w-4" aria-hidden="true" /> You’re up to date: no deadlines this fortnight, reviews or answers waiting on you.
        </p>
      ) : (
        <ul className="mt-3 divide-y">
          {shown.map((item) => {
            const Icon = ICON[item.kind];
            return (
              <li key={item.key} className="flex flex-wrap items-start gap-3 py-3">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${item.urgent ? "text-red-600" : item.waitingOn === "client" ? "text-slate-400" : "text-blue-600"}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#071a3a] [overflow-wrap:anywhere]">
                    {item.urgent && <span className="mr-1 inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 text-xs font-bold text-red-800"><AlertCircle className="h-3 w-3" aria-hidden="true" />Urgent</span>}
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    <span className="font-medium text-[#243a5a]">{item.clientName}</span> · {item.detail}
                    {item.waitingOn === "client" && " · Waiting on client"}
                  </p>
                </div>
                <div className="flex basis-full items-center gap-2 pl-8 sm:basis-auto sm:pl-0">
                  {item.profileId && item.organisationId && item.location ? (
                    <OpenClientButton location={item.location} profileId={item.profileId} organisationId={item.organisationId} ownOrganisationId={ownOrganisationId} to={item.to} label="Open" />
                  ) : (
                    <Link href={item.to} className="inline-flex min-h-10 items-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700">Open</Link>
                  )}
                  <button type="button" onClick={() => snooze(item.key)} className="min-h-10 rounded-lg border px-3 text-xs font-semibold text-[#243a5a] hover:bg-slate-50">
                    Done for now
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!showAll && visible.length > 8 && (
        <Link href="/clients?view=queue#work-queue-heading" className="mt-1 inline-block text-sm font-semibold text-blue-700 hover:underline">
          Show all ({visible.length})
        </Link>
      )}
    </section>
  );
}
