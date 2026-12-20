/**
 * Adviser, incubator and partner accounts. Organisation.type = AGENCY marks one; any account that
 * keeps client profiles or advises a client's workspace also gets the Clients view.
 */
type Membership = { role?: string; organisationId?: string; organisation?: { type?: string | null; profiles?: Array<{ isClient?: boolean }> } };

/** The user's own account: the one they own or run, never a client's they advise. */
export function ownMembership(memberships: unknown[]): Membership | undefined {
  const list = memberships as Membership[];
  return list.find((m) => m.role === "OWNER") ?? list.find((m) => m.role === "ADMIN") ?? list.find((m) => m.role !== "ADVISER");
}

/** True for an account set up as an adviser, incubator or partner. */
export function isAdviserAccount(memberships: unknown[]): boolean {
  return String(ownMembership(memberships)?.organisation?.type ?? "").toUpperCase() === "AGENCY";
}

/** Whether to show the Clients view: an adviser account, or anyone with clients. */
export function hasClientsView(memberships: unknown[]): boolean {
  const list = memberships as Membership[];
  if (isAdviserAccount(list)) return true;
  if (list.some((m) => m.role === "ADVISER")) return true;
  return Boolean(ownMembership(list)?.organisation?.profiles?.some((profile) => profile.isClient === true));
}
