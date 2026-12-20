"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { CheckCircle2, Info, Loader2 } from "lucide-react";
import { SIGN_IN_NOTICES, isSignInNotice, type SignInNotice } from "@/lib/auth-notices";

/**
 * Supabase puts an expired or already-used link's error after the # in the address, which the
 * server never sees. Read it once on the client (kept, since the address is tidied afterwards).
 */
let hashErrorAtLoad: boolean | null = null;
function hashHasAuthError(): boolean {
  if (hashErrorAtLoad === null) {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    hashErrorAtLoad = Boolean(hash.get("error_code") || hash.get("error"));
  }
  return hashErrorAtLoad;
}
const noSubscribe = () => () => {};

/** Supabase's sign-in errors, in plain words. */
function friendlySignInError(message: string): { text: string; unconfirmed: boolean } {
  const lower = message.toLowerCase();
  if (lower.includes("email not confirmed")) {
    return { text: "Your email isn't confirmed yet. Open the link we emailed you, or send a new one below.", unconfirmed: true };
  }
  if (lower.includes("invalid login credentials")) {
    return { text: "That email and password don't match an account. Check them and try again.", unconfirmed: false };
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return { text: "Too many attempts. Wait a minute, then try again.", unconfirmed: false };
  }
  return { text: message, unconfirmed: false };
}

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Only same-site paths are followed after sign-in.
  const requested = searchParams?.get("redirect") ?? "";
  const hasRedirect = requested.startsWith("/") && !requested.startsWith("//");
  const redirect = hasRedirect ? requested : "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const noticeParam = searchParams?.get("notice");
  // false while server-rendering and hydrating, so both render the same thing.
  const linkErrorInHash = useSyncExternalStore(noSubscribe, hashHasAuthError, () => false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const notice: SignInNotice | null = noticeDismissed
    ? null
    : isSignInNotice(noticeParam)
      ? noticeParam
      : linkErrorInHash
        ? "link_expired"
        : null;

  // Tidy the error out of the address bar once it has been read.
  useEffect(() => {
    if (linkErrorInHash && window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, [linkErrorInHash]);

  async function handleResend() {
    if (!email) return;
    setResendState("sending");
    const supabase = createClient();
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: hasRedirect
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirect)}`
          : `${window.location.origin}/auth/callback`,
      },
    });
    setResendState(resendError ? "failed" : "sent");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUnconfirmed(false);
    setResendState("idle");
    setLoading(true);

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      const friendly = friendlySignInError(signInError.message);
      setError(friendly.text);
      setUnconfirmed(friendly.unconfirmed);
      setNoticeDismissed(true);
      setLoading(false);
      return;
    }

    router.push(redirect);
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex justify-center mb-2">
            <Link
              href="/"
              className="relative flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              aria-label="Go to GrantsCopilot home"
            >
              <Image
                src="/logogc.png"
                alt="GrantsCopilot Logo"
                width={480}
                height={120}
                className="h-40 w-auto object-contain"
                priority
              />
            </Link>
          </div>
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your Grants-Copilot account</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <CardContent className="space-y-4">
            {notice && !error && (
              <div
                role="status"
                className={
                  SIGN_IN_NOTICES[notice].tone === "success"
                    ? "flex gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
                    : "flex gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900"
                }
              >
                {SIGN_IN_NOTICES[notice].tone === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{SIGN_IN_NOTICES[notice].text}</span>
              </div>
            )}
            {error && (
              <div role="alert" className="space-y-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <p>{error}</p>
                {unconfirmed && (
                  resendState === "sent" ? (
                    <p className="font-medium text-emerald-800">New link sent to {email}. Check your inbox and spam folder.</p>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={resendState === "sending"}
                      className="font-semibold underline underline-offset-2 disabled:opacity-60"
                    >
                      {resendState === "sending" ? "Sending…" : resendState === "failed" ? "Couldn't send. Try again" : "Send a new confirmation link"}
                    </button>
                  )
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-4">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sign In
            </Button>
            <p className="text-sm text-muted-foreground">
              Don&apos;t have an account?{" "}
              <Link href={hasRedirect ? `/sign-up?redirect=${encodeURIComponent(redirect)}` : "/sign-up"} className="font-medium text-primary hover:underline">
                Sign up
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
