/**
 * Inviting a client into their own workspace. The link carries a random token; only its SHA-256
 * hash is stored, so the database alone can't be used to join.
 */
import { createHash, randomBytes } from "crypto";

export const INVITE_DAYS = 14;

export function newInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function inviteLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, "")}/invite?token=${encodeURIComponent(token)}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function validInviteEmail(email: string): boolean {
  return EMAIL.test(email.trim()) && email.trim().length <= 254;
}

/** Signed-in email and invited email are the same person, ignoring case and spaces. */
export function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type InviteEmailInput = {
  adviserName: string;
  adviserOrganisation: string;
  businessName: string;
  note: string | null;
  link: string;
  /** The inviting account's own branding, shown above the text in the HTML email. */
  partnerName?: string | null;
  partnerLogoUrl?: string | null;
};

/** The invite, exactly as the client will receive it. The adviser sees this before it's sent. */
export function inviteEmail(input: InviteEmailInput): { subject: string; text: string; html: string } {
  const from = input.adviserOrganisation && input.adviserOrganisation !== input.adviserName ? `${input.adviserName} (${input.adviserOrganisation})` : input.adviserName;
  const subject = `${input.adviserName} has prepared your GrantsCopilot workspace`;
  const paragraphs = [
    `${from} has set up a GrantsCopilot workspace for ${input.businessName}, ready for you to take over.`,
    "It already holds your business profile, filled from your Companies House record and filed accounts, and the grants that fit you, with what each one asks for.",
    ...(input.note ? [`Their note: “${input.note}”`] : []),
    `Accept to make it yours. You own the workspace; ${input.adviserName} stays on as your adviser to help prepare applications. Only you can submit, approve or pay, and you can remove their access at any time.`,
    `This link works for ${INVITE_DAYS} days.`,
  ];
  const text = [...paragraphs.slice(0, -1), `Open your workspace: ${input.link}`, paragraphs[paragraphs.length - 1]].join("\n\n");
  const logoUrl = input.partnerLogoUrl && /^https?:\/\//i.test(input.partnerLogoUrl.trim()) ? input.partnerLogoUrl.trim() : null;
  const logoAlt = input.partnerName?.trim() || input.adviserOrganisation || input.adviserName;
  const logo = logoUrl
    ? `<p><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(`${logoAlt} logo`)}" style="display:block;max-height:48px;max-width:200px;height:auto;width:auto;border:0"></p>\n`
    : "";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#071a3a;max-width:560px">
${logo}${paragraphs.slice(0, -1).map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
<p><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#2167e8;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">Open your workspace</a></p>
<p style="color:#51627d;font-size:13px">${escapeHtml(paragraphs[paragraphs.length - 1])} If you weren't expecting this, you can ignore it.</p>
</div>`;
  return { subject, text, html };
}

/** An invite that can still be accepted: pending and not past its expiry. */
export function isInviteUsable(invite: { status?: string | null; expiresAt?: string | null } | null | undefined, now = Date.now()): boolean {
  return Boolean(invite && invite.status === "pending" && invite.expiresAt && Date.parse(invite.expiresAt) > now);
}

/** A colleague invited into an adviser account, exactly as they will receive it. */
export function teamInviteEmail(input: { inviterName: string; organisationName: string; role: "MEMBER" | "ADMIN"; link: string }): { subject: string; text: string; html: string } {
  const inviter = input.inviterName.trim();
  const team = input.organisationName.trim();
  // When the inviter's name is just the organisation's name, "Biz Boosters invited you to Biz Boosters" reads oddly.
  const namedInviter = inviter && inviter.toLowerCase() !== team.toLowerCase() ? inviter : "";
  const asRole = input.role === "ADMIN" ? "an admin" : "a team member";
  const subject = namedInviter ? `${namedInviter} invited you to join ${team} on GrantsCopilot` : `You’re invited to join ${team} on GrantsCopilot`;
  const paragraphs = [
    namedInviter
      ? `${namedInviter} has invited you to join ${team} on GrantsCopilot as ${asRole}.`
      : `You’ve been invited to join ${team} on GrantsCopilot as ${asRole}.`,
    "You’ll see the team’s clients, their best grants, deadlines and applications, and can prepare applications with them.",
    `This link works for ${INVITE_DAYS} days.`,
  ];
  const text = [...paragraphs.slice(0, -1), `Join the team: ${input.link}`, paragraphs[paragraphs.length - 1]].join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#071a3a;max-width:560px">
${paragraphs.slice(0, -1).map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
<p><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#2167e8;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">Join the team</a></p>
<p style="color:#51627d;font-size:13px">${escapeHtml(paragraphs[paragraphs.length - 1])} If you weren't expecting this, you can ignore it.</p>
</div>`;
  return { subject, text, html };
}
