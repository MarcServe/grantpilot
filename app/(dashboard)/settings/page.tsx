import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronDown, CreditCard, LockKeyhole, UserRound } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NotificationPreferences } from "@/components/profile/notification-preferences";
import { NotificationTimezone } from "@/components/billing/notification-timezone";
import { PortalCredentialsManager } from "@/components/settings/portal-credentials";
import { planAllowsForOrg, teamSeatCheck } from "@/lib/plan-features";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { getSupabaseAdmin } from "@/lib/supabase";
import { canAct } from "@/lib/permissions";
import { homeMembership } from "@/lib/account-type";
import { loadTeam } from "@/lib/adviser-team";
import { TeamSettings } from "@/components/settings/team-settings";
import { RemoveAdviserButton } from "@/components/settings/remove-adviser-button";
import { AccountTypeForm } from "@/components/clients/account-type-form";
import { BrandingSettings } from "@/components/settings/branding-settings";
import { loadPartnerBrand } from "@/lib/partner-branding";
import { AdviserListingSettings } from "@/components/settings/adviser-listing-settings";
import { loadOwnListing } from "@/lib/adviser-listing";

export default async function SettingsPage() {
  let active;
  try {
    active = await getActiveOrg();
  } catch {
    redirect("/sign-in");
  }

  const { user, org, role, orgId } = active;
  // Team management for the adviser account the user runs (owner or admin).
  const home = homeMembership(user.memberships) as { organisationId?: string; role?: string; organisation?: { name?: string; type?: string } } | undefined;
  const teamHome = home && String(home.organisation?.type ?? "").toUpperCase() === "AGENCY" && canAct(home.role, "manage_team") ? home : null;
  const team = teamHome?.organisationId ? await loadTeam(String(teamHome.organisationId)) : null;
  const teamSeats = team?.supported && teamHome?.organisationId
    ? teamSeatCheck(await getOrganisationPlanKey(String(teamHome.organisationId)), team.members, team.invites)
    : null;
  // Advisers the business invited in, for the owner to see and remove.
  const { data: adviserRows } = await getSupabaseAdmin()
    .from("OrganisationMember")
    .select("id, createdAt, User(email)")
    .eq("organisationId", orgId)
    .eq("role", "ADVISER");
  const advisers = ((adviserRows ?? []) as Array<{ id: string; createdAt: string; User?: { email?: string } | { email?: string }[] | null }>).map((row) => ({
    id: row.id,
    since: row.createdAt,
    email: (Array.isArray(row.User) ? row.User[0]?.email : row.User?.email) ?? "An adviser",
  }));
  const isAgency = String((org as { type?: string }).type ?? "").toUpperCase() === "AGENCY";
  // Partner branding: adviser, incubator and partner accounts, owners and admins only, hidden until migration 082 adds the columns.
  const brand = isAgency && canAct(role, "manage_people") ? await loadPartnerBrand(orgId) : null;
  // Adviser listing: adviser, incubator and partner accounts only, hidden until migration 083 runs.
  const listing = isAgency && canAct(role, "manage_people") ? await loadOwnListing(orgId) : null;
  const userRow = user as {
    email?: string | null;
    name?: string | null;
    phoneNumber?: string | null;
    phone_number?: string | null;
    whatsappOptIn?: boolean | null;
    whatsapp_opt_in?: boolean | null;
  };
  const orgRow = org as {
    name?: string | null;
    plan?: string | null;
    createdAt?: string | Date | null;
    created_at?: string | Date | null;
    preferredTimezone?: string | null;
    profiles?: { id?: string; completionScore?: number | null; businessName?: string | null }[];
  };
  const profile = orgRow.profiles?.[0];
  const phoneNumber = userRow.phoneNumber ?? userRow.phone_number ?? "";
  const whatsappOptIn = Boolean(userRow.whatsappOptIn ?? userRow.whatsapp_opt_in);
  const whatsappAlertsEnabled = planAllowsForOrg(
    orgRow,
    "whatsapp_opportunity_alerts"
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#071a3a]">Settings</h1>
        <p className="mt-1 text-muted-foreground">Your account, alerts and billing.</p>
      </div>

      {role !== "ADVISER" && canAct(role, "manage_people") && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="h-4 w-4" />
              Account type
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AccountTypeForm
              current={String((org as { type?: string }).type ?? "").toUpperCase() === "AGENCY" ? "adviser" : "business"}
              defaultName={String((org as { name?: string }).name ?? "")}
            />
          </CardContent>
        </Card>
      )}

      {teamHome && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="h-4 w-4" />
              Team
            </CardTitle>
          </CardHeader>
          <CardContent>
            {team?.supported ? (
              <TeamSettings members={team.members} invites={team.invites} currentUserId={String((user as { id?: string }).id ?? "")} defaultName={String(teamHome.organisation?.name ?? "")} seats={teamSeats ? { used: teamSeats.used, total: teamSeats.seats, message: teamSeats.message } : undefined} />
            ) : (
              <p className="text-sm text-muted-foreground">Team access is being switched on.</p>
            )}
          </CardContent>
        </Card>
      )}

      {(role === "ADVISER" || advisers.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="h-4 w-4" />
              People with access
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {role === "ADVISER" ? (
              <p className="text-muted-foreground">
                You’re working in {String((org as { name?: string }).name ?? "this business")}’s workspace as their adviser. You can prepare and review; only they can submit,
                approve, pay or change who has access. Switch back to your own account from the menu at the top right.
              </p>
            ) : (
              <>
                <p className="text-muted-foreground">Advisers you accepted an invite from. They can prepare and review with you, but only you can submit, approve or pay.</p>
                <ul className="divide-y rounded-xl border">
                  {advisers.map((adviser) => (
                    <li key={adviser.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                      <span>
                        <span className="font-semibold text-[#071a3a]">{adviser.email}</span>
                        <span className="block text-xs text-muted-foreground">
                          Adviser since {new Date(adviser.since).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                        </span>
                      </span>
                      {canAct(role, "manage_people") && <RemoveAdviserButton memberId={adviser.id} email={adviser.email} />}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4" />
            Account and profile
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
          <SettingRow label="Email" value={userRow.email ?? "Not set"} />
          <SettingRow label="Role" value={String(role ?? "Member")} />
          <SettingRow label="Organisation" value={orgRow.name ?? "My Organisation"} />
          <SettingRow label="Plan" value={String(orgRow.plan ?? "FREE_TRIAL").replace(/_/g, " ")} />
          <SettingRow label="Business profile" value={profile?.businessName ?? "Primary profile"} />
          <SettingRow label="Profile completion" value={`${Math.round(profile?.completionScore ?? 0)}%`} />
          <div className="sm:col-span-2">
            <Link href="/profile">
              <Button variant="outline" size="sm">Update profile</Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {brand?.supported && <BrandingSettings brandName={brand.brandName} brandLogoUrl={brand.brandLogoUrl} />}

      {listing?.supported && <AdviserListingSettings listing={listing} />}

      <NotificationPreferences
        defaultValues={{
          phoneNumber,
          whatsappOptIn,
        }}
        whatsappAlertsEnabled={whatsappAlertsEnabled}
      />

      <NotificationTimezone preferredTimezone={orgRow.preferredTimezone ?? null} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4" />
            Billing
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Review your plan, usage, and subscription status.
          </p>
          <Link href="/billing">
            <Button size="sm" variant="outline">Open billing</Button>
          </Link>
        </CardContent>
      </Card>

      <details className="group rounded-lg border bg-card text-card-foreground shadow-sm">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-3 p-4 sm:p-6">
          <span className="min-w-0">
            <span className="flex items-center gap-2 text-base font-semibold">
              <LockKeyhole className="h-4 w-4" />
              Version 2 portal automation
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">
              Optional saved credentials for future login-assisted workflows. Hidden by default for Version 1.
            </span>
          </span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">
          <PortalCredentialsManager />
        </div>
      </details>
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/30 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-medium text-foreground">{value}</p>
    </div>
  );
}
