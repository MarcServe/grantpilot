import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashInviteToken, isInviteUsable, sameEmail } from "@/lib/client-invites";
import { AcceptInviteButton } from "./accept-button";
import { BrandMark } from "@/components/brand/brand-mark";
import { loadPartnerBrand } from "@/lib/partner-branding";

export const metadata: Metadata = { title: "Your GrantsCopilot workspace", robots: { index: false } };
export const dynamic = "force-dynamic";

function Shell({ children, partner }: { children: React.ReactNode; partner?: { name: string | null; logoUrl: string | null } }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f5f8fd] p-4">
      <BrandMark className="mb-6" partnerName={partner?.name} partnerLogoUrl={partner?.logoUrl} />
      <div className="w-full max-w-lg rounded-2xl border bg-white p-6 shadow-sm">{children}</div>
    </main>
  );
}

/** A client opens their adviser's invite: see what's shared, sign up or in, accept. */
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const db = getSupabaseAdmin();
  const { data: invite } = token
    ? await db.from("ClientInvite").select("id, email, note, adviserName, status, expiresAt, organisationId, profileId").eq("tokenHash", hashInviteToken(token)).maybeSingle()
    : { data: null };
  if (!invite || !isInviteUsable(invite)) {
    return (
      <Shell>
        <h1 className="text-xl font-bold text-[#071a3a]">This invite can’t be used</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {invite?.status === "accepted" ? "It has already been accepted. Sign in to open your workspace." : "It may have expired or been replaced by a newer one. Ask your adviser to send a new invite."}
        </p>
        <Link href="/sign-in" className="mt-4 inline-block text-sm font-semibold text-blue-700 hover:underline">Sign in to GrantsCopilot</Link>
      </Shell>
    );
  }

  const [{ data: profile }, { data: org }, { count: applications }, brand] = await Promise.all([
    db.from("BusinessProfile").select("businessName").eq("id", invite.profileId).maybeSingle(),
    db.from("Organisation").select("name").eq("id", invite.organisationId).maybeSingle(),
    db.from("Application").select("id", { count: "exact", head: true }).eq("profileId", invite.profileId),
    loadPartnerBrand(invite.organisationId),
  ]);
  const businessName = String(profile?.businessName ?? "your business");
  const adviser = String(invite.adviserName || org?.name || "Your adviser");
  const here = `/invite?token=${encodeURIComponent(token)}`;
  const user = await getCurrentUser().catch(() => null);

  const partner = brand.brandName || brand.brandLogoUrl ? { name: brand.brandName ?? (org?.name ? String(org.name) : null), logoUrl: brand.brandLogoUrl } : undefined;

  return (
    <Shell partner={partner}>
      <h1 className="mt-1 text-xl font-bold text-[#071a3a]">{adviser} has prepared a workspace for {businessName}</h1>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#243a5a]">
        <li>Your business profile, filled from your Companies House record and filed accounts</li>
        <li>The grants that fit you, with what each one asks for</li>
        {(applications ?? 0) > 0 && <li>{applications} draft application{applications === 1 ? "" : "s"}</li>}
      </ul>
      {invite.note && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-[#071a3a]">“{invite.note}”</p>}
      <p className="mt-3 text-sm text-muted-foreground">
        When you accept, the workspace becomes yours. {adviser} stays on as your adviser to help prepare applications; only you can submit, approve or pay, and you
        can remove their access in Settings at any time.
      </p>

      <div className="mt-5">
        {!user ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/sign-up?redirect=${encodeURIComponent(here)}`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700">
              Create your account
            </Link>
            <Link href={`/sign-in?redirect=${encodeURIComponent(here)}`} className="inline-flex min-h-11 items-center rounded-lg border px-5 text-sm font-semibold hover:bg-slate-50">
              I already have one
            </Link>
          </div>
        ) : !sameEmail(String(user.email ?? ""), invite.email) ? (
          <p className="text-sm text-[#071a3a]">
            This invite was sent to <strong>{invite.email}</strong>, but you’re signed in as <strong>{String(user.email ?? "")}</strong>. Sign out, then sign in or create an
            account with the invited email.
          </p>
        ) : (
          <AcceptInviteButton token={token} />
        )}
      </div>
    </Shell>
  );
}
