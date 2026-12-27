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

/**
 * The adviser account the user works from: one they own or were invited into as a team member
 * (an AGENCY account, never a client's workspace they advise); otherwise the account they own.
 * A colleague's own automatic account would otherwise hide the partner's clients from them.
 */
export function homeMembership(memberships: unknown[]): Membership | undefined {
  const list = memberships as Membership[];
  const agency = (m: Membership) => m.role !== "ADVISER" && String(m.organisation?.type ?? "").toUpperCase() === "AGENCY";
  const rank = (m: Membership) => (m.role === "OWNER" ? 0 : m.role === "ADMIN" ? 1 : 2);
  return [...list].filter(agency).sort((a, b) => rank(a) - rank(b))[0] ?? ownMembership(list);
}

/** True for an account set up as an adviser, incubator or partner (owned, or joined as a colleague). */
export function isAdviserAccount(memberships: unknown[]): boolean {
  return String(homeMembership(memberships)?.organisation?.type ?? "").toUpperCase() === "AGENCY";
}

/** Whether to show the Clients view: an adviser account, or anyone with clients. */
export function hasClientsView(memberships: unknown[]): boolean {
  const list = memberships as Membership[];
  if (isAdviserAccount(list)) return true;
  if (list.some((m) => m.role === "ADVISER")) return true;
  return Boolean(homeMembership(list)?.organisation?.profiles?.some((profile) => profile.isClient === true));
}

/** Which side of an adviser account the user is looking at: their clients, or their own business. */
export type AccountView = "adviser" | "business";

/**
 * Whether the user can switch between the adviser view and their own business: they own an adviser
 * account that also holds their own (non-client) business profile.
 */
export function canSwitchView(memberships: unknown[]): boolean {
  const home = homeMembership(memberships);
  if (!home || home.role !== "OWNER" || String(home.organisation?.type ?? "").toUpperCase() !== "AGENCY") return false;
  return Boolean(home.organisation?.profiles?.some((profile) => profile.isClient !== true));
}

/** The view in force: the business view only applies where the user can switch. */
export function effectiveView(memberships: unknown[], requested: string | null | undefined): AccountView {
  return requested === "business" && canSwitchView(memberships) ? "business" : "adviser";
}

/** The menu for the view: adviser-first, or the business menu with Clients second. */
export function clientsModeFor(memberships: unknown[], view: AccountView = "adviser"): "none" | "clients" | "adviser" {
  if (isAdviserAccount(memberships)) return view === "business" ? "clients" : "adviser";
  return hasClientsView(memberships) ? "clients" : "none";
}
