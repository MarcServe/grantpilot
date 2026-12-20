/**
 * Asking an adviser for help: the rules and the emails. No server imports, so tests and client
 * components can use it.
 */

export const REQUEST_DAYS = 7;
export const REMINDER_AFTER_DAYS = 3;
export const MAX_OPEN_REQUESTS = 3;
export const MIN_MESSAGE = 20;
export const MAX_MESSAGE = 1000;
const DAY = 86_400_000;

export type RequestStatus = "pending" | "accepted" | "declined" | "withdrawn" | "expired";

export type RequestTiming = { status: string; createdAt: string; expiresAt: string; reminderSentAt?: string | null };

/** Still waiting for the adviser: pending and not past its 7 days. */
export function isRequestOpen(request: Pick<RequestTiming, "status" | "expiresAt">, now = Date.now()): boolean {
  return request.status === "pending" && Date.parse(request.expiresAt) > now;
}

/** The status to show: a pending request past its expiry reads as expired even before the job marks it. */
export function shownStatus(request: Pick<RequestTiming, "status" | "expiresAt">, now = Date.now()): RequestStatus {
  if (request.status === "pending" && !isRequestOpen(request, now)) return "expired";
  return (["pending", "accepted", "declined", "withdrawn", "expired"].includes(request.status) ? request.status : "expired") as RequestStatus;
}

export function requestExpiry(now = Date.now()): string {
  return new Date(now + REQUEST_DAYS * DAY).toISOString();
}

/** The adviser hasn't answered after 3 days and hasn't been reminded yet. */
export function dueForReminder(request: RequestTiming, now = Date.now()): boolean {
  return isRequestOpen(request, now) && !request.reminderSentAt && Date.parse(request.createdAt) + REMINDER_AFTER_DAYS * DAY <= now;
}

/** Pending and past its 7 days: the job marks it expired and tells the business. */
export function dueToExpire(request: Pick<RequestTiming, "status" | "expiresAt">, now = Date.now()): boolean {
  return request.status === "pending" && Date.parse(request.expiresAt) <= now;
}

/** The message as typed, tidied; or the problem to show. */
export function cleanRequestMessage(value: unknown): { error: string } | { message: string } {
  const message = String(value ?? "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (message.length < MIN_MESSAGE) return { error: "Tell the adviser what you’d like help with (a sentence or two)." };
  if (message.length > MAX_MESSAGE) return { error: `Keep your message under ${MAX_MESSAGE} characters.` };
  return { message };
}

export type RequestCheck = {
  role: string | null | undefined;
  businessIsAdviserAccount: boolean;
  hasProfile: boolean;
  sameOrganisation: boolean;
  adviserListed: boolean;
  alreadyAdvising: boolean;
  openWithThisAdviser: boolean;
  openCount: number;
};

/** Why this business can't ask this adviser right now, or null when it can. */
export function requestProblem(check: RequestCheck): string | null {
  const role = String(check.role ?? "").toUpperCase();
  if (role !== "OWNER" && role !== "ADMIN") return "Only the business owner or an admin can ask an adviser for help.";
  if (check.businessIsAdviserAccount) return "Adviser accounts can’t ask other advisers for help. Switch to your business’s workspace first.";
  if (!check.hasProfile) return "Fill in your business profile first, so the adviser knows who you are.";
  if (check.sameOrganisation) return "That’s your own listing.";
  if (!check.adviserListed) return "This adviser isn’t taking requests at the moment.";
  if (check.alreadyAdvising) return "This adviser already works with you. Manage their access in Settings.";
  if (check.openWithThisAdviser) return "You’ve already asked this adviser. They have 7 days to reply.";
  if (check.openCount >= MAX_OPEN_REQUESTS) return `You can have ${MAX_OPEN_REQUESTS} requests waiting at once. Withdraw one, or wait for a reply.`;
  return null;
}

/** Who may answer a request for an adviser account: its owner, admins and members, never a viewer. */
export function canRespond(role: string | null | undefined): boolean {
  return ["OWNER", "ADMIN", "MEMBER"].includes(String(role ?? "").toUpperCase());
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function emailHtml(paragraphs: string[], button: { label: string; href: string }, footer?: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#071a3a;max-width:560px">
${paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
<p><a href="${escapeHtml(button.href)}" style="display:inline-block;background:#2167e8;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${escapeHtml(button.label)}</a></p>
${footer ? `<p style="color:#51627d;font-size:13px">${escapeHtml(footer)}</p>\n` : ""}</div>`;
}

function base(appUrl: string): string {
  return appUrl.replace(/\/$/, "");
}

export type RequestEmailInput = { businessName: string; adviserName: string; grantName?: string | null; message?: string; appUrl: string };

/** To the adviser: a new request, or the day-3 reminder. */
export function newRequestEmail(input: RequestEmailInput & { reminder?: boolean; daysLeft?: number }): { subject: string; html: string } {
  const about = input.grantName ? ` about ${input.grantName}` : "";
  const subject = input.reminder ? `Reminder: ${input.businessName} is waiting for your reply` : `${input.businessName} has asked for your help${about}`;
  const paragraphs = [
    input.reminder
      ? `${input.businessName} asked ${input.adviserName} for help${about} and is still waiting for a reply. The request closes in ${input.daysLeft ?? REQUEST_DAYS - REMINDER_AFTER_DAYS} days.`
      : `${input.businessName} found ${input.adviserName} on GrantsCopilot and has asked for your help${about}.`,
    ...(input.message ? [`Their message: “${input.message}”`] : []),
    "Accept to join their workspace as their adviser: you can prepare and review applications with them, and they keep the final say. Or decline with a short note.",
  ];
  return { subject, html: emailHtml(paragraphs, { label: "Reply to the request", href: `${base(input.appUrl)}/clients#requests` }, `Requests close after ${REQUEST_DAYS} days without a reply.`) };
}

/** To the business: the adviser accepted or declined, or the request expired. */
export function requestOutcomeEmail(input: RequestEmailInput & { outcome: "accepted" | "declined" | "expired"; reason?: string | null }): { subject: string; html: string } {
  const about = input.grantName ? ` about ${input.grantName}` : "";
  const reason = input.reason?.trim();
  if (input.outcome === "accepted") {
    return {
      subject: `${input.adviserName} will help you${about}`,
      html: emailHtml(
        [
          `${input.adviserName} has accepted your request${about} and joined your GrantsCopilot workspace as your adviser.`,
          "They can prepare and review applications with you. Only you can submit, approve or pay, and you can remove their access in Settings at any time.",
        ],
        { label: "Open your workspace", href: `${base(input.appUrl)}/dashboard` }
      ),
    };
  }
  if (input.outcome === "declined") {
    return {
      subject: `${input.adviserName} can’t take on your request`,
      html: emailHtml(
        [`${input.adviserName} can’t help with your request${about} right now.`, ...(reason ? [`Their note: “${reason}”`] : []), "Other advisers on GrantsCopilot may be able to help."],
        { label: "Find another adviser", href: `${base(input.appUrl)}/grants/advisers` }
      ),
    };
  }
  return {
    subject: `Your request to ${input.adviserName} has closed`,
    html: emailHtml(
      [`${input.adviserName} didn’t reply to your request${about} within ${REQUEST_DAYS} days, so we’ve closed it.`, "You can ask another adviser, or ask them again later."],
      { label: "Find an adviser", href: `${base(input.appUrl)}/grants/advisers` }
    ),
  };
}
