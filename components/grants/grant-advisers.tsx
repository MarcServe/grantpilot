import Link from "next/link";
import { advisersForGrant } from "@/lib/adviser-listing";
import { AdviserCard } from "@/components/advisers/adviser-card";
import { GrantSection } from "@/components/grants/grant-summary";
import { AskAdviserButton } from "@/components/advisers/ask-adviser-button";
import { loadAskContext } from "@/lib/adviser-ask-context";

type GrantForAdvisers = { id?: string; name?: string | null; sectors?: string[] | null; opportunityType?: string | null; description?: string | null; regions?: string[] | null };

/** Approved advisers who help with this kind of grant. Renders nothing when none match. */
export async function GrantAdvisers({ grant }: { grant: GrantForAdvisers }) {
  const { specialisms, advisers } = await advisersForGrant({ ...grant, title: grant.name }).catch(() => ({ specialisms: [], advisers: [] }));
  if (advisers.length === 0) return null;
  const ask = await loadAskContext().catch(() => null);
  return (
    <GrantSection title="Advisers who help with grants like this" hint={`${advisers.length} checked adviser${advisers.length === 1 ? "" : "s"} for this kind of grant`}>
      <div className="grid gap-3 sm:grid-cols-2">
        {advisers.map((adviser) => (
          <AdviserCard
            key={adviser.organisationId}
            adviser={adviser}
            highlight={specialisms}
            compact
            action={
              ask?.supported ? (
                <AskAdviserButton adviserOrganisationId={adviser.organisationId} adviserName={adviser.name} grantId={grant.id} grantName={grant.name} state={ask.stateFor(adviser.organisationId)} />
              ) : undefined
            }
          />
        ))}
      </div>
      <Link href={`/grants/advisers?specialism=${encodeURIComponent(specialisms[0])}`} className="mt-3 inline-flex min-h-10 items-center text-sm font-semibold text-blue-700 hover:underline">
        See all advisers for this kind of grant
      </Link>
    </GrantSection>
  );
}
