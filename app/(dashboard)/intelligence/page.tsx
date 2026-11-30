import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg } from "@/lib/auth";
import { getProfileMatchWindow } from "@/lib/profile-matches";
import { EligibilityNotificationPreferences } from "@/components/profile/eligibility-notification-preferences";

const DAY = 86_400_000;

function Panel({ title, action, children }: { title: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight text-[#071a3a]">{title}</h2>
        {action && (
          <Link href={action.href} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
            {action.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Horizontal bars that share one scale, each labelled with its value. */
function BarList({ rows, max }: { rows: Array<{ label: string; value: number; colour: string; note?: string }>; max?: number }) {
  const scale = Math.max(max ?? 0, ...rows.map((row) => row.value), 1);
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-[#243a5a]">{row.label}</span>
            <span className="font-bold tabular-nums text-[#071a3a]">
              {row.value.toLocaleString("en-GB")}
              {row.note && <span className="ml-1.5 font-normal text-muted-foreground">{row.note}</span>}
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#e6edf8]" aria-hidden="true">
            <div className={`h-full rounded-full ${row.colour}`} style={{ width: `${row.value > 0 ? Math.max((row.value / scale) * 100, 2) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ring({ segments, centre, label }: { segments: Array<{ value: number; colour: string }>; centre: string; label: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label={`${label}: ${centre}`}>
      <circle cx="70" cy="70" r={radius} fill="none" stroke="#e6edf8" strokeWidth="14" />
      {total > 0 &&
        segments.map((segment, index) => {
          const length = (segment.value / total) * circumference;
          const node = (
            <circle key={index} cx="70" cy="70" r={radius} fill="none" stroke={segment.colour} strokeWidth="14" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
          );
          offset += length;
          return length > 0 ? node : null;
        })}
      <text x="70" y="68" textAnchor="middle" className="fill-[#071a3a] text-[26px] font-bold">{centre}</text>
      <text x="70" y="87" textAnchor="middle" className="fill-[#51627d] text-[11px] font-medium">{label}</text>
    </svg>
  );
}

function Legend({ items }: { items: Array<{ label: string; value: number | string; dot: string }> }) {
  return (
    <ul className="min-w-0 flex-1 space-y-2">
      {items.map((item) => (
        <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
          <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[#243a5a]">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dot}`} aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </span>
          <span className="font-bold tabular-nums text-[#071a3a]">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Matched grants whose deadline falls between `from` and `days` days from now. */
function closingWithin(grants: Array<{ deadline: string | null }>, days: number, from: number): number {
  const now = Date.now();
  return grants.filter((grant) => {
    const time = grant.deadline ? Date.parse(grant.deadline) : NaN;
    return Number.isFinite(time) && time - now > from * DAY && time - now <= days * DAY;
  }).length;
}

async function scoreBands(supabase: ReturnType<typeof getSupabaseAdmin>, orgId: string, profileId: string) {
  const band = async (min: number, max: number) => {
    const { count } = await supabase
      .from("EligibilityAssessment")
      .select("grant_id", { count: "exact", head: true })
      .eq("organisation_id", orgId)
      .eq("profile_id", profileId)
      .gte("score", min)
      .lte("score", max);
    return count ?? 0;
  };
  const [strong, close, possible, weak] = await Promise.all([band(85, 100), band(70, 84), band(50, 69), band(0, 49)]);
  return { strong, close, possible, weak, total: strong + close + possible + weak };
}

export default async function IntelligencePage() {
  const { orgId, profile: activeProfile } = await getActiveOrg();
  const supabase = getSupabaseAdmin();
  const profileId = activeProfile?.id ?? "";

  const [bands, preview, profileResult, outcomesResult, totalApps, submittedApps] = await Promise.all([
    profileId ? scoreBands(supabase, orgId, profileId) : Promise.resolve({ strong: 0, close: 0, possible: 0, weak: 0, total: 0 }),
    profileId ? getProfileMatchWindow(orgId, profileId, 0).catch(() => null) : Promise.resolve(null),
    supabase
      .from("BusinessProfile")
      .select("completionScore, websiteIntelligence, innovationCapabilities, socialImpact, keyAchievements, teamExpertise")
      .eq("id", profileId)
      .eq("organisationId", orgId)
      .maybeSingle(),
    supabase.from("ApplicationOutcome").select("outcome, awardedAmount").eq("organisationId", orgId).limit(200),
    supabase.from("Application").select("id", { count: "exact", head: true }).eq("organisationId", orgId),
    supabase.from("Application").select("id", { count: "exact", head: true }).eq("organisationId", orgId).in("status", ["SUBMITTED", "APPROVED"]),
  ]);

  const matched = preview ? [...preview.sections.suggested, ...preview.sections.within_reach] : [];
  const shown = matched.filter((grant) => grant.deadline || grant.openAllYear);
  const allChecks = shown.filter((grant) => grant.fitChecks?.metCount === 3).length;
  const applications = totalApps.count ?? 0;
  const submitted = submittedApps.count ?? 0;

  const outcomes = (outcomesResult.data ?? []) as Array<{ outcome?: string | null; awardedAmount?: number | null }>;
  const awarded = outcomes.filter((row) => row.outcome === "awarded").length;
  const shortlisted = outcomes.filter((row) => row.outcome === "shortlisted").length;
  const rejected = outcomes.filter((row) => row.outcome === "rejected").length;
  const waiting = Math.max(submitted - awarded - shortlisted - rejected, 0);
  const awardedTotal = outcomes.reduce((sum, row) => sum + (row.outcome === "awarded" ? Number(row.awardedAmount ?? 0) : 0), 0);

  const closing = (days: number, from = 0) => closingWithin(shown, days, from);
  const openAllYear = shown.filter((grant) => !grant.deadline && grant.openAllYear).length;

  const profile = profileResult.data as Record<string, unknown> | null;
  const dnaItems = [
    { label: "Website read", done: Boolean(String(profile?.websiteIntelligence ?? "").trim()) },
    { label: "Innovation", done: Boolean(String(profile?.innovationCapabilities ?? "").trim()) },
    { label: "Social impact", done: Boolean(String(profile?.socialImpact ?? "").trim()) },
    { label: "Achievements", done: Boolean(String(profile?.keyAchievements ?? "").trim()) },
    { label: "Team expertise", done: Boolean(String(profile?.teamExpertise ?? "").trim()) },
  ];
  const completion = Math.round(Number(profile?.completionScore ?? 0));

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:space-y-5 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[#071a3a]">Intelligence</h1>
        <p className="mt-1 text-muted-foreground">Your funding picture in numbers.</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="From search to submitted" action={{ href: "/grants/eligible", label: "Grant matches" }}>
          <BarList
            max={bands.total}
            rows={[
              { label: "Grants searched", value: bands.total, colour: "bg-[#93b4f5]" },
              { label: "Matched to you", value: shown.length, colour: "bg-[#2f6df0]", note: preview?.scannedCount === 80 ? "in your top results" : undefined },
              { label: "Pass all three checks", value: allChecks, colour: "bg-emerald-500" },
              { label: "Applications started", value: applications, colour: "bg-amber-500" },
              { label: "Submitted", value: submitted, colour: "bg-violet-500" },
            ]}
          />
        </Panel>

        <Panel title="How every grant scored">
          <BarList
            rows={[
              { label: "Strong fit (85% and over)", value: bands.strong, colour: "bg-emerald-500" },
              { label: "Close (70 to 84%)", value: bands.close, colour: "bg-[#2f6df0]" },
              { label: "Possible (50 to 69%)", value: bands.possible, colour: "bg-amber-500" },
              { label: "Not a fit (under 50%)", value: bands.weak, colour: "bg-slate-300" },
            ]}
          />
          <p className="mt-3 text-xs text-muted-foreground">Purpose fit only, before the deadline, funder and fit checks that decide what you are shown.</p>
        </Panel>

        <Panel title="Application results" action={{ href: "/applications/outcomes", label: "Record a result" }}>
          <div className="flex flex-wrap items-center gap-5">
            <Ring
              label="Submitted"
              centre={String(submitted)}
              segments={[
                { value: awarded, colour: "#10b981" },
                { value: shortlisted, colour: "#2f6df0" },
                { value: waiting, colour: "#f59e0b" },
                { value: rejected, colour: "#cbd5e1" },
              ]}
            />
            <Legend
              items={[
                { label: "Awarded", value: awarded, dot: "bg-emerald-500" },
                { label: "Shortlisted", value: shortlisted, dot: "bg-[#2f6df0]" },
                { label: "Waiting to hear", value: waiting, dot: "bg-amber-500" },
                { label: "Not successful", value: rejected, dot: "bg-slate-300" },
              ]}
            />
          </div>
          {awardedTotal > 0 && (
            <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
              £{Math.round(awardedTotal).toLocaleString("en-GB")} awarded so far
            </p>
          )}
        </Panel>

        <Panel title="Deadlines ahead" action={{ href: "/grants/eligible", label: "See them" }}>
          <BarList
            rows={[
              { label: "Closing in 7 days", value: closing(7), colour: "bg-red-500" },
              { label: "Closing in 8 to 30 days", value: closing(30, 7), colour: "bg-amber-500" },
              { label: "Closing in 31 to 90 days", value: closing(90, 30), colour: "bg-[#2f6df0]" },
              { label: "Open all year", value: openAllYear, colour: "bg-emerald-500" },
            ]}
          />
        </Panel>

        <Panel title="Business DNA strength" action={{ href: "/profile", label: "Improve" }}>
          <div className="flex flex-wrap items-center gap-5">
            <Ring label="Complete" centre={`${completion}%`} segments={[{ value: completion, colour: "#2f6df0" }, { value: Math.max(100 - completion, 0), colour: "#e6edf8" }]} />
            <ul className="min-w-0 flex-1 space-y-2">
              {dnaItems.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-[#243a5a]">{item.label}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${item.done ? "bg-emerald-50 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                    {item.done ? "In place" : "Add this"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        <section className="min-w-0 rounded-2xl border bg-card shadow-sm">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-4 text-lg font-bold tracking-tight text-[#071a3a] hover:bg-muted/60 sm:px-5 [&::-webkit-details-marker]:hidden">
              Match alert settings
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="border-t">
              <EligibilityNotificationPreferences />
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
