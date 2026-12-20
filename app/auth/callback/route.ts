import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signInNoticeUrl } from "@/lib/auth-notices";

/**
 * Where the email confirmation link lands. Supabase has already confirmed the email by the
 * time it sends people here with a code; this only turns that code into a session.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next") ?? "";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/dashboard";

  // Supabase reports a used or expired link here (for example when an email scanner opened it first).
  if (searchParams.get("error") || searchParams.get("error_code")) {
    return NextResponse.redirect(signInNoticeUrl(origin, "link_expired", next));
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    // The link was opened in a different browser or app from the one used to sign up (a phone's
    // mail app, say), so the sign-in hand-off can't finish here. The email is already
    // confirmed, so all that's left is to log in.
    if (error.code === "pkce_code_verifier_not_found") {
      return NextResponse.redirect(signInNoticeUrl(origin, "confirmed", next));
    }
    console.warn("[auth/callback] code exchange failed", { code: error.code, status: error.status });
  }

  return NextResponse.redirect(signInNoticeUrl(origin, "link_failed", next));
}
