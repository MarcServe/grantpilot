/**
 * What a member of a workspace may do. An ADVISER (an adviser, accelerator or partner the client
 * invited in) prepares and reviews with the client, but the client keeps the decisions: submitting
 * or approving applications, paying, and who has access.
 */
export type WorkspaceAction = "submit_application" | "approve_application" | "billing" | "manage_people" | "delete_application" | "manage_team" | "assign_clients";

const ADVISER_CANNOT: ReadonlySet<WorkspaceAction> = new Set([
  "submit_application",
  "approve_application",
  "billing",
  "manage_people",
  "delete_application",
  "manage_team",
  "assign_clients",
]);

export function canAct(role: string | null | undefined, action: WorkspaceAction): boolean {
  const normalised = String(role ?? "").toUpperCase();
  if (normalised === "VIEWER") return false;
  if (normalised === "ADVISER") return !ADVISER_CANNOT.has(action);
  if (action === "billing" || action === "manage_people" || action === "manage_team" || action === "assign_clients") return normalised === "OWNER" || normalised === "ADMIN";
  return true;
}

/** The sentence shown when an adviser tries something only the client can do. */
export const ADVISER_BLOCKED_MESSAGE = "Only the business owner can do this. As their adviser you can prepare it for them to review.";
