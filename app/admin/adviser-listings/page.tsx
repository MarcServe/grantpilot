import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isMissingColumn } from "@/lib/client-profiles";
import { regionLabel, specialismLabel } from "@/lib/adviser-specialisms";
import { AdviserListingDecision } from "@/components/admin/adviser-listing-decision";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string | null;
  brandName: string | null;
  adviserListingStatus: string;
  adviserSpecialisms: string[] | null;
  adviserRegions: string[] | null;
  adviserBio: string | null;
  adviserAcceptingClients: boolean | null;
  adviserListingReviewedAt: string | null;
  createdAt: string | null;
};

const ORDER: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };

/** Adviser listings waiting for approval, and those already decided. */
export default async function AdviserListingsPage() {
  if (!(await isAdmin())) redirect("/dashboard");
  const { data, error } = await getSupabaseAdmin()
    .from("Organisation")
    .select("id, name, brandName, adviserListingStatus, adviserSpecialisms, adviserRegions, adviserBio, adviserAcceptingClients, adviserListingReviewedAt, createdAt")
    .eq("type", "AGENCY")
    .not("adviserListingStatus", "is", null)
    .limit(300);
  const missing = error && (isMissingColumn(error, "adviserListingStatus") || isMissingColumn(error, "brandName"));
  const rows = ((data ?? []) as Row[]).sort((a, b) => (ORDER[a.adviserListingStatus] ?? 9) - (ORDER[b.adviserListingStatus] ?? 9) || String(a.name).localeCompare(String(b.name)));
  const pending = rows.filter((r) => r.adviserListingStatus === "pending").length;

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-6">
      <Link href="/admin" className="text-primary underline">← Admin</Link>
      <h1 className="text-2xl font-bold">Adviser listings</h1>
      <p>
        Adviser, incubator and partner accounts that asked to be listed. Businesses only see approved listings that are accepting clients. Check the organisation and its
        grant experience before approving. Approving or declining emails the account’s owners and admins.
      </p>
      {missing ? (
        <p className="rounded-lg bg-amber-50 p-3 text-sm">Run migration 083 to switch adviser listings on.</p>
      ) : error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm">Could not load listings: {error.message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No adviser has asked to be listed yet.</p>
      ) : (
        <>
          <p className="text-sm font-semibold">{pending} waiting for approval</p>
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="space-y-2 rounded-xl border bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#071a3a]">{row.brandName || row.name || "Unnamed"}</span>
                  {row.brandName && row.name && row.brandName !== row.name && <span className="text-xs text-muted-foreground">({row.name})</span>}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{row.adviserListingStatus}</span>
                  {row.adviserAcceptingClients === false && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">paused by adviser</span>}
                </div>
                <p className="whitespace-pre-line text-sm">{row.adviserBio}</p>
                <p className="text-xs text-muted-foreground">
                  Areas: {(row.adviserSpecialisms ?? []).map(specialismLabel).join(", ") || "none"} · Regions: {(row.adviserRegions ?? []).map(regionLabel).join(", ") || "none"}
                  {row.adviserListingReviewedAt && ` · Last decided ${new Date(row.adviserListingReviewedAt).toLocaleDateString("en-GB")}`}
                </p>
                <AdviserListingDecision organisationId={row.id} status={row.adviserListingStatus} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
