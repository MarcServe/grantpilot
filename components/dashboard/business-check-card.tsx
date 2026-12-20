import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { latestCheck } from "@/lib/business-check/store";
import { RatingPill } from "@/components/business-check/check-report";

/**
 * "Your business check" on the dashboard: the top risks from the latest check of the business's
 * own public records, or an invitation to run one. The whole card opens the full check.
 */
export async function BusinessCheckCard({ organisationId, profileId }: { organisationId: string; profileId: string }) {
  const check = await latestCheck(organisationId, { profileId, audience: "self" }).catch(() => null);
  const top = check
    ? [...check.facts.filter((f) => f.rating === "red"), ...check.facts.filter((f) => f.rating === "amber")].slice(0, 3)
    : [];

  return (
    <section aria-labelledby="business-check-card" className="relative rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-blue-300">
      <div className="flex items-center justify-between gap-3">
        <h2 id="business-check-card" className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#071a3a]">
          <ClipboardCheck className="h-5 w-5 text-blue-600" aria-hidden="true" /> Your business check
        </h2>
        <Link
          href="/business-check"
          className="shrink-0 text-sm font-semibold text-blue-700 after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-600"
        >
          {check ? "See full check" : "Run it"}
        </Link>
      </div>
      {!check ? (
        <p className="mt-1 text-sm text-muted-foreground">
          See what funders will find in your public records (Companies House, filed accounts and past public grants) before you apply.
        </p>
      ) : top.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No risks found in your public records. Your filings and accounts look in order.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {top.map((fact) => (
            <li key={fact.id} className="flex items-start gap-2 text-sm">
              <RatingPill rating={fact.rating} />
              <span className="min-w-0">
                <span className="font-semibold text-[#071a3a]">{fact.label}:</span> <span className="text-muted-foreground">{fact.value}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {check && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
          Checked {new Date(check.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </p>
      )}
    </section>
  );
}
