import Link from "next/link";
import { CalendarClock, CircleAlert, FileCheck2, Mail, Star } from "lucide-react";
import type { ClientRow } from "@/lib/adviser-clients";
import { OpenClientButton } from "@/components/clients/open-client-button";
import { ClientNotesEditor } from "@/components/clients/client-notes-editor";
import { AssignClientSelect } from "@/components/clients/assign-client-select";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

function daysUntil(iso: string | null, now: number): number | null {
  return iso ? Math.ceil((Date.parse(iso) - now) / 86_400_000) : null;
}

function Waiting({ row }: { row: ClientRow }) {
  if (row.waitingOn === "you") return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Waiting on you</span>;
  if (row.waitingOn === "client") return <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900">Waiting on client</span>;
  return <span className="text-xs text-muted-foreground">Nothing open</span>;
}

function Invite({ row }: { row: ClientRow }) {
  if (row.invite.status === "joined") return <span className="text-xs font-semibold text-emerald-700">Joined</span>;
  if (row.invite.status === "invited") return <span className="text-xs text-[#51627d]">Invited {day(row.invite.sentAt)}</span>;
  return <span className="text-xs text-muted-foreground">Not invited</span>;
}

/** Every client: a table on wide screens, a card each on a phone. */
export type TeamContext = { members: Array<{ userId: string; name: string }>; canAssign: boolean };

export function ClientsTable({ rows, ownOrganisationId, now, cohorts = [], team = null }: { rows: ClientRow[]; ownOrganisationId: string; now: number; cohorts?: string[]; team?: TeamContext | null }) {
  const nameOf = (userId: string | null | undefined) => (userId ? team?.members.find((m) => m.userId === userId)?.name ?? "A colleague" : "Unassigned");
  const adviserCell = (row: ClientRow) =>
    team ? (team.canAssign ? <AssignClientSelect profileId={row.profileId} assignedUserId={row.assignedUserId ?? null} members={team.members} /> : <span className="text-xs">{nameOf(row.assignedUserId)}</span>) : null;
  const open = (row: ClientRow, to: string, label: string, variant: "primary" | "link" = "link") => (
    <OpenClientButton location={row.location} profileId={row.profileId} organisationId={row.organisationId} ownOrganisationId={ownOrganisationId} to={to} label={label} variant={variant} />
  );
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border bg-card md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-[#51627d]">
            <tr>
              <th scope="col" className="px-4 py-3">Client</th>
              <th scope="col" className="px-3 py-3">Matches</th>
              <th scope="col" className="px-3 py-3">Next deadline</th>
              <th scope="col" className="px-3 py-3">Applications</th>
              <th scope="col" className="px-3 py-3">Documents</th>
              <th scope="col" className="px-3 py-3">Records</th>
              <th scope="col" className="px-3 py-3">Invite</th>
              {team && <th scope="col" className="px-3 py-3">Adviser</th>}
              <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => {
              const left = daysUntil(row.nextDeadline, now);
              return (
                <tr key={row.profileId} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#071a3a]">{row.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[row.companyNumber, row.location === "workspace" ? "Their workspace" : "Your client profile"].filter(Boolean).join(" · ")}
                    </p>
                    {row.cohort && <span className="mt-1 inline-block rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">{row.cohort}</span>}
                    <ClientNotesEditor profileId={row.profileId} cohort={row.cohort} notes={row.notes} cohorts={cohorts} />
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-semibold">{row.strongMatches} strong</p>
                    <p className="text-xs text-muted-foreground">{row.withinReach} within reach</p>
                  </td>
                  <td className="px-3 py-3">
                    <p className={left != null && left <= 14 ? "font-semibold text-red-700" : ""}>{day(row.nextDeadline)}</p>
                    {left != null && <p className="text-xs text-muted-foreground">{left <= 0 ? "today" : `${left} day${left === 1 ? "" : "s"}`}</p>}
                  </td>
                  <td className="px-3 py-3">
                    <Waiting row={row} />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {row.applications.inProgress} in progress · {row.applications.awaitingReview} to review · {row.applications.submitted} submitted
                    </p>
                  </td>
                  <td className="px-3 py-3 text-xs">{row.documents.total ? `${row.documents.ready} of ${row.documents.total} ready` : "—"}</td>
                  <td className="px-3 py-3 text-xs">
                    {row.risks ? (
                      <span>
                        {row.risks.red > 0 && <span className="font-semibold text-red-700">{row.risks.red} risk{row.risks.red === 1 ? "" : "s"} </span>}
                        <span className="text-amber-800">{row.risks.amber} to check</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-3"><Invite row={row} /></td>
                  {team && <td className="px-3 py-3">{adviserCell(row)}</td>}
                  <td className="px-3 py-3">
                    <div className="flex flex-col items-start gap-0.5">
                      {open(row, "/dashboard", "Open", "primary")}
                      {open(row, "/grants/eligible", "Matches")}
                      {open(row, "/applications", "Applications")}
                      {row.location === "profile" && row.invite.status !== "joined" && open(row, "/profile", row.invite.status === "invited" ? "Invite status" : "Invite")}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {rows.map((row) => {
          const left = daysUntil(row.nextDeadline, now);
          return (
            <li key={row.profileId} className="rounded-2xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{row.name}</p>
                  <p className="text-xs text-muted-foreground">{row.location === "workspace" ? "Their workspace" : "Your client profile"}</p>
                  {row.cohort && <span className="mt-1 inline-block rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">{row.cohort}</span>}
                  <ClientNotesEditor profileId={row.profileId} cohort={row.cohort} notes={row.notes} cohorts={cohorts} />
                </div>
                <Waiting row={row} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" /><dt className="sr-only">Matches</dt><dd>{row.strongMatches} strong · {row.withinReach} within reach</dd></div>
                <div className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" /><dt className="sr-only">Next deadline</dt><dd className={left != null && left <= 14 ? "font-semibold text-red-700" : ""}>{row.nextDeadline ? day(row.nextDeadline) : "No deadline"}</dd></div>
                <div className="flex items-center gap-1"><FileCheck2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" /><dt className="sr-only">Documents</dt><dd>{row.documents.total ? `${row.documents.ready}/${row.documents.total} documents` : "No documents listed"}</dd></div>
                <div className="flex items-center gap-1"><Mail className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" /><dt className="sr-only">Invite</dt><dd><Invite row={row} /></dd></div>
                {team && (
                  <div className="col-span-2 flex items-center gap-1"><dt className="text-muted-foreground">Adviser:</dt><dd>{adviserCell(row)}</dd></div>
                )}
                {row.risks && (
                  <div className="col-span-2 flex items-center gap-1"><CircleAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" /><dt className="sr-only">Records</dt><dd>{row.risks.red} risk{row.risks.red === 1 ? "" : "s"}, {row.risks.amber} to check</dd></div>
                )}
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {open(row, "/dashboard", "Open", "primary")}
                {open(row, "/grants/eligible", "Matches")}
                {open(row, "/applications", "Applications")}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="sr-only"><Link href="/business-check/clients">Add a client</Link></p>
    </>
  );
}
