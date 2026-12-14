import { NextResponse } from "next/server";

/**
 * getActiveOrg() throws "Unauthorized" when no one is signed in and "No organisation found" when
 * the account has no business yet. A route's catch-all should answer those plainly, not as a
 * failed save.
 */
export function signInErrorResponse(error: unknown, action: string): NextResponse | null {
  const message = error instanceof Error ? error.message : "";
  if (message === "Unauthorized") {
    return NextResponse.json({ error: `Please sign in to ${action}.`, signInRequired: true }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (message === "No organisation found") {
    return NextResponse.json({ error: `Set up your business first, then ${action}.` }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return null;
}
