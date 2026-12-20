import Link from "next/link";
import { getSupabaseAdmin } from "@/lib/supabase";
import { InviteClientCard } from "@/components/business-check/invite-client-card";
import { GrantSection } from "@/components/grants/grant-summary";
import { criteriaProfileCompletionScore } from "@/lib/profile-completion";
import { getProfile } from "./actions";
import { getActiveOrg } from "@/lib/auth";
import { ProfileForm } from "@/components/profile/profile-form";
import { NotificationPreferences } from "@/components/profile/notification-preferences";
import { BusinessProfilesManager } from "@/components/profile/business-profiles-manager";
import {
  planAllowsForOrg,
  resolveEffectivePlanForOrg,
} from "@/lib/plan-features";
import { PLAN_LIMITS, planNotifyDisplayName } from "@/lib/plans";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; grantId?: string }>;
}) {
  const sp = await searchParams;
  const stepParam = sp.step != null ? parseInt(String(sp.step), 10) : NaN;
  const stepFromQuery =
    Number.isFinite(stepParam) && stepParam >= 1 && stepParam <= 7
      ? stepParam
      : null;

  const activeOrg = await getActiveOrg();
  const profile = await getProfile();
  // A client profile's open invite, if one is waiting to be accepted.
  const pendingInvite = (profile as { isClient?: unknown }).isClient === true
    ? await getSupabaseAdmin()
        .from("ClientInvite")
        .select("id, email, createdAt, expiresAt")
        .eq("profileId", String((profile as { id?: unknown }).id))
        .eq("status", "pending")
        .gt("expiresAt", new Date().toISOString())
        .order("createdAt", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => (data as { id: string; email: string; createdAt: string; expiresAt: string } | null) ?? null, () => null)
    : null;
  const plan = resolveEffectivePlanForOrg(activeOrg.org);
  const profileLimit = PLAN_LIMITS[plan].profiles;
  const rawProfiles = activeOrg.org.profiles?.length
    ? activeOrg.org.profiles
    : [profile];
  const businessProfiles = rawProfiles.map((item) => ({
    id: item.id,
    businessName: item.businessName ?? null,
    location: typeof item.location === "string" ? item.location : null,
    sector: typeof item.sector === "string" ? item.sector : null,
    completionScore: criteriaProfileCompletionScore(item),
    isClient: (item as { isClient?: unknown }).isClient === true,
  }));
  const companyDnaAutofillEnabled = planAllowsForOrg(
    activeOrg.org,
    "website_intelligence_refresh",
  );
  const whatsappAlertsEnabled = planAllowsForOrg(
    activeOrg.org,
    "whatsapp_opportunity_alerts",
  );

  const userRow = activeOrg.user as {
    phoneNumber?: string | null;
    whatsappOptIn?: boolean;
  };
  const phoneNumber = userRow.phoneNumber ?? null;
  const whatsappOptIn = Boolean(userRow.whatsappOptIn);

  const initialStep = stepFromQuery ?? 1;

  const completion = Math.max(0, Math.min(100, Math.round(criteriaProfileCompletionScore(profile))));
  const ring = 2 * Math.PI * 26;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-0 sm:space-y-5 sm:px-2">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="min-w-0">
          {sp.grantId && (
            <Link className="mb-1 inline-block text-sm font-semibold text-blue-700 hover:underline" href={`/grants/${encodeURIComponent(sp.grantId)}`}>
              ← Back to the grant
            </Link>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-[#071a3a]">Business DNA</h1>
          <p className="mt-1 text-muted-foreground">The facts we match you on. The more you add, the better your matches.</p>
        </div>
        <div className="flex items-center gap-4">
          <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" role="img" aria-label={`Business DNA ${completion}% complete`}>
            <circle cx="32" cy="32" r="26" fill="none" stroke="#e6edf8" strokeWidth="7" />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke={completion >= 80 ? "#10b981" : completion >= 50 ? "#2f6df0" : "#f59e0b"}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${(completion / 100) * ring} ${ring}`}
              transform="rotate(-90 32 32)"
            />
            <text x="32" y="37" textAnchor="middle" className="fill-[#071a3a] text-[15px] font-bold">{completion}%</text>
          </svg>
          <Link href="/grants/eligible" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            See my matches
          </Link>
        </div>
      </header>

      {(profile as { isClient?: unknown }).isClient === true && (
        <div role="note" className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-[#071a3a] dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-50">
          <p className="font-semibold">You’re working on a client’s profile: {String((profile as { businessName?: unknown }).businessName ?? "your client")}</p>
          <p className="mt-0.5 text-[#243a5a] dark:text-blue-100">
            Filled from public records. Add what they want funding for and how much (step 4), then see their matches. Switch back to your own business from your
            account menu.
          </p>
          <Link href="/grants/eligible" className="mt-1 inline-block font-semibold text-blue-700 hover:underline">See this client’s matches →</Link>
          {activeOrg.role !== "ADVISER" && (
            <InviteClientCard
              profileId={String((profile as { id?: unknown }).id)}
              businessName={String((profile as { businessName?: unknown }).businessName ?? "your client")}
              defaultName={String((activeOrg.org as { name?: unknown }).name ?? "")}
              pending={pendingInvite}
            />
          )}
        </div>
      )}

      <ProfileForm profile={profile} initialStep={initialStep} companyDnaAutofillEnabled={companyDnaAutofillEnabled} />

      <GrantSection title="Business profiles" hint="Switch between businesses, or add another">
        <BusinessProfilesManager
          profiles={businessProfiles}
          activeProfileId={activeOrg.activeProfileId ?? profile.id}
          profileLimit={profileLimit}
          planName={planNotifyDisplayName(plan)}
        />
      </GrantSection>

      <NotificationPreferences defaultValues={{ phoneNumber, whatsappOptIn }} whatsappAlertsEnabled={whatsappAlertsEnabled} />
    </div>
  );
}
