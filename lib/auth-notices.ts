/** Messages the sign-in page shows after someone arrives from an email link. */
export type SignInNotice = "confirmed" | "link_expired" | "link_failed";

export const SIGN_IN_NOTICES: Record<SignInNotice, { tone: "success" | "info"; text: string }> = {
  confirmed: {
    tone: "success",
    text: "Your email is confirmed. Log in below to continue.",
  },
  link_expired: {
    tone: "info",
    text: "That link has already been used or has expired. If you've confirmed your email, just log in below. If not, log in and we'll offer to send you a new link.",
  },
  link_failed: {
    tone: "info",
    text: "We couldn't sign you in from that link. Log in below to continue.",
  },
};

export function isSignInNotice(value: string | null | undefined): value is SignInNotice {
  return value != null && value in SIGN_IN_NOTICES;
}

/** The sign-in page with a notice, keeping where the person was heading. */
export function signInNoticeUrl(origin: string, notice: SignInNotice, next?: string): string {
  const url = new URL("/sign-in", origin);
  url.searchParams.set("notice", notice);
  if (next && next !== "/dashboard" && next.startsWith("/") && !next.startsWith("//")) {
    url.searchParams.set("redirect", next);
  }
  return url.toString();
}
