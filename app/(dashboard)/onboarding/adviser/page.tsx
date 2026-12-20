import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { ownMembership } from "@/lib/account-type";
import { AccountTypeForm } from "@/components/clients/account-type-form";

export const metadata: Metadata = { title: "Set up your adviser account | GrantsCopilot" };
export const dynamic = "force-dynamic";

/** After signing up as an adviser, incubator or partner: name the organisation, then go to Clients. */
export default async function AdviserOnboardingPage() {
  const { user } = await getActiveOrg();
  const own = ownMembership(user.memberships) as { organisation?: { name?: string } } | undefined;
  const email = String((user as { email?: string }).email ?? "");
  // A new account is named after the email; don't offer that as the organisation's name.
  const name = own?.organisation?.name && own.organisation.name !== email.split("@")[0] ? own.organisation.name : "";
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#071a3a]">
          <Users className="h-7 w-7 text-blue-600" aria-hidden="true" /> Set up your adviser account
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your home page will be your clients: their best grants, what’s due, and who each next step waits on.
        </p>
      </header>
      <section className="rounded-2xl border bg-card p-5">
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-[#243a5a]">
          <li>Check a client’s company from its Companies House number.</li>
          <li>Press “Find grants for this client” to keep them in your Clients list with their matches.</li>
          <li>Prepare applications with them, and invite them to take over their workspace when they’re ready.</li>
        </ol>
        <AccountTypeForm current="adviser" defaultName={name} onboarding />
      </section>
      <p className="text-sm text-muted-foreground">
        Running a business yourself? <Link href="/dashboard?own=1" className="font-semibold text-blue-700 hover:underline">Skip this and use GrantsCopilot as a business</Link>.
      </p>
    </div>
  );
}
