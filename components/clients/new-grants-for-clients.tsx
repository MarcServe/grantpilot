import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { NewGrantForClients } from "@/lib/grant-clients";

/** Grants added in the last fortnight that fit at least one client. */
export function NewGrantsForClients({ grants }: { grants: NewGrantForClients[] }) {
  if (grants.length === 0) return null;
  return (
    <section aria-labelledby="new-grants-heading" className="rounded-2xl border bg-card p-4 sm:p-5">
      <h2 id="new-grants-heading" className="flex items-center gap-2 text-base font-bold text-[#071a3a]">
        <Sparkles className="h-5 w-5 text-blue-600" aria-hidden="true" /> New grants for your clients
      </h2>
      <p className="text-xs text-muted-foreground">Added in the last 14 days, scoring 70% or more for at least one client.</p>
      <ul className="mt-2 divide-y">
        {grants.map((grant) => (
          <li key={grant.grantId}>
            <Link href={`/grants/${grant.grantId}?from=clients#your-clients`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-blue-50/50">
              <span className="min-w-0 font-semibold text-[#071a3a] [overflow-wrap:anywhere]">{grant.name}</span>
              <span className="text-xs text-[#51627d]">
                Fits {grant.clientCount} client{grant.clientCount === 1 ? "" : "s"}
                {grant.deadline && ` · closes ${new Date(grant.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
