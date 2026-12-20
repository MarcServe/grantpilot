"use client";

import Image from "next/image";
import { Suspense } from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { normaliseCommunitySlug, partnerNameFromSlug } from "@/lib/community-access-shared";

function SignUpForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const communitySlug = normaliseCommunitySlug(searchParams?.get("community") ?? "");
  const communityCode = searchParams?.get("code")?.trim() ?? "";
  const hasCommunityAccess = Boolean(communitySlug && communityCode);
  const partnerName = hasCommunityAccess ? partnerNameFromSlug(communitySlug) : "";
  // Where to send the user after they confirm their email. Only same-site paths are accepted.
  const requestedPath = searchParams?.get("redirect") ?? "";
  const safeRedirect = requestedPath.startsWith("/") && !requestedPath.startsWith("//") ? requestedPath : null;
  const claimPath = hasCommunityAccess
    ? `/community/claim?community=${encodeURIComponent(communitySlug)}&code=${encodeURIComponent(communityCode)}`
    : (safeRedirect ?? "/dashboard");
  const signInHref = hasCommunityAccess || safeRedirect
    ? `/sign-in?redirect=${encodeURIComponent(claimPath)}`
    : "/sign-in";
  // A business or an adviser/incubator/partner account. Invites and community links are always businesses.
  const askKind = !hasCommunityAccess && !safeRedirect;
  const [accountKind, setAccountKind] = useState<"business" | "adviser">(searchParams?.get("as") === "adviser" ? "adviser" : "business");
  const destination = askKind && accountKind === "adviser" ? "/onboarding/adviser" : claimPath;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo:
          hasCommunityAccess || safeRedirect || destination !== "/dashboard"
            ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`
            : `${window.location.origin}/auth/callback`,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    // For an email that already has an account, the sign-up call reports success but creates
    // nothing and sends no email: the returned user has no identities. Saying "check your
    // email" there leaves the person waiting for a message that never comes.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setAlreadyRegistered(true);
      setLoading(false);
      return;
    }
    // When email confirmation is off the account is signed in straight away.
    if (data.session) {
      router.push(destination);
      router.refresh();
      return;
    }

    setSuccess(true);
    setLoading(false);
  }

  if (alreadyRegistered) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto mb-2 flex justify-center">
              <Image src="/logogc.png" alt="GrantsCopilot Logo" width={480} height={120} className="h-40 w-auto object-contain" priority />
            </div>
            <CardTitle className="text-2xl">You already have an account</CardTitle>
            <CardDescription>
              <strong>{email}</strong> is already registered. Sign in to carry on where you left off.
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col gap-3">
            <Button className="w-full" onClick={() => router.push(signInHref)}>
              Sign in
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setAlreadyRegistered(false);
                setEmail("");
                setPassword("");
              }}
            >
              Use a different email
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto flex justify-center mb-2">
              <div className="relative flex items-center">
                <Image
                  src="/logogc.png"
                  alt="GrantsCopilot Logo"
                  width={480}
                  height={120}
                  className="h-40 w-auto object-contain"
                  priority
                />
              </div>
            </div>
            <CardTitle className="text-2xl">Check your email</CardTitle>
            <CardDescription>
              We&apos;ve sent a confirmation link to <strong>{email}</strong>.
              Click the link in your email to activate your account.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="outline" className="w-full" onClick={() => router.push(signInHref)}>
              Back to Sign In
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex justify-center mb-2">
              <div className="relative flex items-center">
                <Image
                  src="/logogc.png"
                  alt="GrantsCopilot Logo"
                  width={480}
                  height={120}
                  className="h-40 w-auto object-contain"
                  priority
                />
              </div>
          </div>
          <CardTitle className="text-2xl">Create your account</CardTitle>
          <CardDescription>
            {hasCommunityAccess
              ? `${partnerName} members get 90 days of GrantsCopilot pilot access. No card required.`
              : "Start your Grants-Copilot journey today"}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </div>
            )}
            {askKind && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">I am</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ["business", "A business", "Find and apply for grants for my business"],
                    ["adviser", "An adviser, incubator or partner", "Help businesses I work with find and win grants"],
                  ] as const).map(([value, title, hint]) => (
                    <label
                      key={value}
                      className={`flex cursor-pointer flex-col rounded-lg border p-3 text-sm ${accountKind === value ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600" : "hover:bg-muted/50"}`}
                    >
                      <input type="radio" name="accountKind" value={value} checked={accountKind === value} onChange={() => setAccountKind(value)} className="sr-only" />
                      <span className="font-semibold">{title}</span>
                      <span className="text-xs text-muted-foreground">{hint}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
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
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-4">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Account
            </Button>
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link href={signInHref} className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <SignUpForm />
    </Suspense>
  );
}
