import { cookies } from "next/headers";
import { effectiveView, type AccountView } from "./account-type";

export const ACCOUNT_VIEW_COOKIE = "grantscopilot_view";

/** The adviser/business view this browser chose, checked against what the user can switch to. */
export async function readAccountView(memberships: unknown[]): Promise<AccountView> {
  const jar = await cookies();
  return effectiveView(memberships, jar.get(ACCOUNT_VIEW_COOKIE)?.value ?? null);
}
