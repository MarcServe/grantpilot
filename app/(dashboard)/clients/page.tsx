import type { Metadata } from "next";
import Link from "next/link";
import { Download, Users, Plus, Trophy } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { homeMembership } from "@/lib/account-type";
import { colleagueName, loadTeam } from "@/lib/adviser-team";
import { canAct } from "@/lib/permissions";
import { deadlinesWithin, loadAdviserClients, pageNow, sortClients } from "@/lib/adviser-clients";
import { ClientsTable } from "@/components/clients/clients-table";
import { AdviserRequestsInbox } from "@/components/clients/adviser-requests-inbox";
import { WorkQueue } from "@/components/clients/work-queue";
import { NewGrantsForClients } from "@/components/clients/new-grants-for-clients";
import { newGrantsForClients } from "@/lib/grant-clients";
import { loadWorkQueue, yourItems } from "@/lib/adviser-queue";
import { canRespond, loadAdviserInbox } from "@/lib/adviser-requests";

export const metadata: Metadata = { title: "Clients | GrantsCopilot" };
export const dynamic = "force-dynamic";

type Search = Promise<{ sort?: string; cohort?: string; waiting?: string; view?: string; mine?: string }>;

/** The adviser's home: every client, what's next and who it waits on. */
export default async function ClientsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { user } = await getActiveOrg();
  type M = { organisationId?: string; role?: string };
  const memberships = user.memberships as M[];
  // Always the adviser's own account, even while working inside a client's workspace.
  const own = homeMembership(memberships) as M | undefined;
  const ownOrganisationId = String(own?.organisationId ?? "");
  const advised = memberships.filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
  const [all, inbox, queue, newGrants] = ownOrganisationId
    ? await Promise.all([
        loadAdviserClients(ownOrganisationId, advised),
        loadAdviserInbox(ownOrganisationId),
        loadWorkQueue(ownOrganisationId, advised),
        newGrantsForClients(ownOrganisationId, advised).catch(() => []),
      ])
    : [[], { supported: false, requests: [] }, [], []];

  const order = params.sort === "name" || params.sort === "matches" ? params.sort : "deadline";
  const cohorts = [...new Set(all.map((row) => row.cohort).filter((c): c is string => Boolean(c)))].sort();
  let rows = sortClients(all, order);
  if (params.cohort) rows = rows.filter((row) => row.cohort === params.cohort);
  if (params.waiting === "you") rows = rows.filter((row) => row.waitingOn === "you");
  // A team account: who each client is assigned to, and "My clients".
  const teamData = ownOrganisationId ? await loadTeam(ownOrganisationId).catch(() => null) : null;
  const userId = String((user as { id?: string }).id ?? "");
  const team =
    teamData && teamData.members.length > 1
      ? { members: teamData.members.map((m) => ({ userId: m.userId, name: m.userId === userId ? "Me" : colleagueName(m.email) })), canAssign: canAct(own?.role, "assign_clients") }
      : null;
  if (team && params.mine === "1") rows = rows.filter((row) => row.assignedUserId === userId);
  const now = pageNow();
  const soon = deadlinesWithin(all, 14, now);
  const href = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams(Object.entries({ sort: order === "deadline" ? undefined : order, cohort: params.cohort, waiting: params.waiting, mine: params.mine, ...next }).filter((e): e is [string, string] => Boolean(e[1])));
    const text = query.toString();
    return text ? `/clients?${text}` : "/clients";
  };
  const pill = (active: boolean) => `rounded-lg border px-3 py-1.5 text-sm ${active ? "border-blue-600 bg-blue-600 font-semibold text-white" : "bg-card font-medium hover:bg-muted"}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">
            <Users className="h-7 w-7 text-blue-600" aria-hidden="true" /> Clients
          </h1>
          <p className="text-sm text-muted-foreground">Every business you advise: their best grants, what’s due, and who the next step waits on.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {all.length > 0 && (
            <a
              href={`/api/clients/export${params.cohort ? `?cohort=${encodeURIComponent(params.cohort)}` : ""}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-muted"
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Export CSV{params.cohort ? ` (${params.cohort})` : ""}
            </a>
          )}
          {all.length > 0 && (
            <Link href="/clients/report" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-muted">
              <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" /> Results
            </Link>
          )}
          <Link href="/business-check/clients" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a client
          </Link>
        </div>
      </header>

      {all.length + inbox.requests.length > 0 && (
        <WorkQueue items={queue} ownOrganisationId={ownOrganisationId} showAll={params.view === "queue"} today={new Date(now).toISOString().slice(0, 10)} />
      )}

      {inbox.supported && <AdviserRequestsInbox requests={inbox.requests} canAnswer={canRespond(own?.role)} />}

      <NewGrantsForClients grants={newGrants} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          { label: "Clients", value: all.length, href: "/clients" },
          { label: "To do this week", value: yourItems(queue).length, href: "/clients?view=queue#work-queue-heading" },
          { label: "Deadlines in 14 days", value: soon, href: href({ sort: undefined }) },
          { label: "Invites pending", value: all.filter((row) => row.invite.status === "invited").length, href: "/clients" },
        ].map((tile) => (
          <Link key={tile.label} href={tile.href} className="rounded-2xl border bg-card p-3 transition-colors hover:border-blue-300 sm:p-4">
            <p className="text-xs font-medium text-muted-foreground sm:text-sm">{tile.label}</p>
            <p className="text-2xl font-bold text-[#071a3a]">{tile.value}</p>
          </Link>
        ))}
      </div>

      {all.length === 0 ? (
        <section className="rounded-2xl border border-dashed bg-card p-6">
          <h2 className="text-lg font-bold text-[#071a3a]">No clients yet</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Check a client’s company from its Companies House number, then press “Find grants for this client” to keep them here with their matches. Invite them when
            you’re ready to hand over.
          </p>
          <Link href="/business-check/clients" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
            Check your first client
          </Link>
        </section>
      ) : (
        <>
          <nav aria-label="Sort and filter clients" className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Sort</span>
            <Link href={href({ sort: undefined })} className={pill(order === "deadline")}>Next deadline</Link>
            <Link href={href({ sort: "matches" })} className={pill(order === "matches")}>Matches</Link>
            <Link href={href({ sort: "name" })} className={pill(order === "name")}>Name</Link>
            <Link href={href({ waiting: params.waiting === "you" ? undefined : "you" })} className={pill(params.waiting === "you")}>Waiting on you</Link>
            {team && <Link href={href({ mine: params.mine === "1" ? undefined : "1" })} className={pill(params.mine === "1")}>My clients</Link>}
            {cohorts.length > 0 && (
              <>
                <span className="ml-2 text-sm text-muted-foreground">Cohort</span>
                <Link href={href({ cohort: undefined })} className={pill(!params.cohort)}>All</Link>
                {cohorts.map((cohort) => (
                  <Link key={cohort} href={href({ cohort })} className={pill(params.cohort === cohort)}>{cohort}</Link>
                ))}
              </>
            )}
          </nav>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No clients match these filters.</p>
          ) : (
            <ClientsTable rows={rows} ownOrganisationId={ownOrganisationId} now={now} cohorts={cohorts} team={team} />
          )}
        </>
      )}
    </div>
  );
}
