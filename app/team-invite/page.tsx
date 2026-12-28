import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashInviteToken, isInviteUsable, sameEmail } from "@/lib/client-invites";
import { BrandMark } from "@/components/brand/brand-mark";
import { AcceptTeamInviteButton } from "./accept-button";
import { SignOutAndReturnButton } from "./sign-out-button";

export const metadata: Metadata = { title: "Join your team | GrantsCopilot", robots: { index: false } };
export const dynamic = "force-dynamic";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f5f8fd] p-4">
      <BrandMark className="mb-6" />
      <div className="w-full max-w-lg rounded-2xl border bg-white p-6 shadow-sm">{children}</div>
    </main>
  );
}

/** A colleague opens their team invite: sign up or in, then join the adviser account. */
export default async function TeamInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const db = getSupabaseAdmin();
  const { data: invite } = token
    ? await db.from("TeamInvite").select("id, email, role, status, expiresAt, organisationId").eq("tokenHash", hashInviteToken(token)).maybeSingle()
    : { data: null };
  if (!invite || !isInviteUsable(invite)) {
    return (
      <Shell>
        <h1 className="text-xl font-bold text-[#071a3a]">This invite can’t be used</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {invite?.status === "accepted" ? "It has already been accepted. Sign in to open the team’s clients." : "It may have expired or been replaced. Ask your colleague to send a new one."}
        </p>
        <Link href="/sign-in?redirect=%2Fclients" className="mt-4 inline-block text-sm font-semibold text-blue-700 hover:underline">Sign in to GrantsCopilot</Link>
      </Shell>
    );
  }
  const { data: org } = await db.from("Organisation").select("name").eq("id", invite.organisationId).maybeSingle();
  const team = String(org?.name ?? "the team");
  const here = `/team-invite?token=${encodeURIComponent(token)}`;
  const user = await getCurrentUser().catch(() => null);
  return (
    <Shell>
      <h1 className="text-xl font-bold text-[#071a3a]">Join {team} on GrantsCopilot</h1>
      <p className="mt-2 text-sm text-[#243a5a]">
        You’ve been invited as {invite.role === "ADMIN" ? "an admin" : "a team member"}. You’ll see the team’s clients, their best grants, deadlines and applications,
        and can prepare applications with them.
      </p>
      <div className="mt-5">
        {!user ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/sign-up?redirect=${encodeURIComponent(here)}`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700">Create your account</Link>
            <Link href={`/sign-in?redirect=${encodeURIComponent(here)}`} className="inline-flex min-h-11 items-center rounded-lg border px-5 text-sm font-semibold hover:bg-slate-50">I already have one</Link>
          </div>
        ) : !sameEmail(String(user.email ?? ""), invite.email) ? (
          <div>
            <p className="text-sm text-[#071a3a]">
              This invite was sent to <strong>{invite.email}</strong>, but you’re signed in as <strong>{String(user.email ?? "")}</strong>. Sign out, then sign in with the invited email.
            </p>
            <SignOutAndReturnButton returnTo={here} />
          </div>
        ) : (
          <AcceptTeamInviteButton token={token} />
        )}
      </div>
    </Shell>
  );
}
