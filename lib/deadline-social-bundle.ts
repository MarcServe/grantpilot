import type { GrantValueInput } from "@/lib/grant-value";
import { deadlineSocialContent, socialExcerpt } from "@/lib/deadline-social-content";
import { deadlinePostDate } from "@/lib/deadline-social-image";
/** Grants drawn in one request: two carousels' worth, well inside the function's time limit. */
export const SOCIAL_EXPORT_LIMIT = 16;
/** Grants in one carousel: with a cover and a closing slide, 10 slides, which every network takes. */
export const CAROUSEL_SIZE = 8;
/** Most grants one export can list. The images are drawn in batches of SOCIAL_EXPORT_LIMIT. */
export const SOCIAL_PLAN_LIMIT = 200;
export type SocialGrant = GrantValueInput & {
  id: string; name: string; funder: string | null; deadline: string | null;
  description?: string | null; eligibility?: string | null; objectives?: string | null;
  applicationUrl?: string | null; currency?: string | null; regions?: string[]; sectors?: string[]; applicantTypes?: string[];
};
export function socialGrantDetails(grant: SocialGrant) {
  const date = deadlinePostDate(grant.deadline);
  const link = `https://www.grantscopilot.com/grants/${encodeURIComponent(grant.id)}`;
  const { award, whoQualifies, help } = deadlineSocialContent(grant);
  const caption = `${grant.name}\n${grant.funder ? `Funder: ${grant.funder}\n` : ""}Deadline: ${date.day} ${date.year}\n${award}\n\n${socialExcerpt(grant.description, 600)}\n\nWHO CAN APPLY\n${socialExcerpt(whoQualifies, 1200)}\n\nHOW GRANTSCOPILOT HELPS\n${help}\n\nExplore this opportunity: ${link}\nCheck eligibility, funding terms and the exact closing time with the funder before applying.\n\nPowered by GrantsCopilot\nhttps://www.grantscopilot.com\n#GrantFunding #BusinessFunding #GrantsCopilot`;
  const slug = grant.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/-$/, "") || "grant";
  return { ...grant, award, whoQualifies, help, link, caption, filename: `${slug}-${grant.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 45)}` };
}
export function socialDetailsCsv(rows: ReturnType<typeof socialGrantDetails>[]) {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const fields = ["name", "funder", "deadline", "award", "whoQualifies", "help", "regions", "sectors", "applicantTypes", "description", "eligibility", "objectives", "applicationUrl", "link", "caption"] as const;
  return "\uFEFF" + [fields.join(","), ...rows.map(row => fields.map(field => cell(row[field])).join(","))].join("\r\n");
}

/** Split grants into carousels of CAROUSEL_SIZE. */
export function carouselGroups<T>(rows: T[]): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < rows.length; i += CAROUSEL_SIZE) groups.push(rows.slice(i, i + CAROUSEL_SIZE));
  return groups;
}

/** The post text for one carousel: what it shows, each grant with its closing date and link. */
export function carouselCaption(rows: ReturnType<typeof socialGrantDetails>[], headline: { title: string; dates: string }) {
  const list = rows.map((row, index) => {
    const date = deadlinePostDate(row.deadline);
    return `${index + 1}. ${row.name}${row.funder ? ` (${row.funder})` : ""}\n   Closes ${date.day} ${date.year} · ${row.award}\n   ${row.link}`;
  }).join("\n\n");
  return `${headline.title}${headline.dates ? ` · ${headline.dates.toLowerCase()}` : ""}\n\nSwipe through, then check which ones your business could apply for.\n\n${list}\n\nCheck your fit, spot missing evidence and prepare your answers at https://www.grantscopilot.com\nAlways confirm eligibility, funding terms and the exact closing time with the funder.\n\n#GrantFunding #BusinessFunding #SmallBusinessUK #GrantsCopilot`;
}
