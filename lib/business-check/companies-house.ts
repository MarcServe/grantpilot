import type { Charge, ControlPerson, Filing, Officer } from "@/lib/business-check/types";

/**
 * Companies House public register pages for one company: officers, people with significant
 * control, charges and filing history. These are published for anyone to read; only names, roles
 * and dates are kept (no addresses or dates of birth).
 */

export const CH_PAGE = "https://find-and-update.company-information.service.gov.uk/company/";
const USER_AGENT = "Mozilla/5.0 (compatible; GrantsCopilot business check)";

export function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isoDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(`${value.trim()} UTC`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** The blocks Companies House renders per appointment or person: `<div class="appointment-N">`. */
function appointmentBlocks(html: string): string[] {
  const parts = html.split(/<div class="appointment-\d+">/).slice(1);
  return parts.map((part) => pageText(part.split(/<nav\b|<div class="pagination/)[0]));
}

const DATE = String.raw`(\d{1,2} \w+ \d{4})`;

export function parseOfficers(html: string): Officer[] {
  return appointmentBlocks(html)
    .map((block) => {
      const name = block.split(/ Correspondence address /)[0]?.trim();
      const role = block.match(/ Role (?:Active|Resigned) ([A-Za-z ]+?)(?= Date of birth| Appointed on|$)/)?.[1]?.trim() ?? "Officer";
      const active = / Role Active /.test(block);
      return {
        name: name ?? "",
        role,
        active,
        appointedOn: isoDate(block.match(new RegExp(`Appointed on ${DATE}`))?.[1]),
        resignedOn: isoDate(block.match(new RegExp(`Resigned on ${DATE}`))?.[1]),
      };
    })
    .filter((officer) => officer.name);
}

export function parseControlPeople(html: string): ControlPerson[] {
  return appointmentBlocks(html)
    .map((block) => {
      const head = block.match(/^(.+?) (Active|Ceased) /);
      const control = [...block.matchAll(/(Ownership of shares – [^–]+?%|Ownership of voting rights – [^–]+?%|Right to appoint and remove directors)/g)].map((m) => m[1].trim());
      return {
        name: head?.[1]?.trim() ?? "",
        active: head?.[2] === "Active",
        notifiedOn: isoDate(block.match(new RegExp(`Notified on ${DATE}`))?.[1]),
        ceasedOn: isoDate(block.match(new RegExp(`Ceased on ${DATE}`))?.[1]),
        control: [...new Set(control)],
      };
    })
    .filter((person) => person.name);
}

export function parseCharges(html: string): Charge[] {
  // Each charge is a <div class="mortgage-N"> with a heading and labelled fields.
  const blocks = html.split(/<div class="mortgage-\d+">/).slice(1);
  return blocks.map((block) => {
    const field = (name: string) => block.match(new RegExp(`id="mortgage-${name}-\\d+"[^>]*>([\\s\\S]*?)</dd>`))?.[1];
    const statusText = pageText(field("status") ?? "");
    const lower = statusText.toLowerCase();
    return {
      description: pageText(block.match(/id="mortgage-heading-\d+"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "") || "Charge",
      createdOn: isoDate(pageText(field("created-on") ?? "")),
      status: lower.startsWith("satisfied") ? "satisfied" : lower.startsWith("part") ? "part-satisfied" : "outstanding",
      satisfiedOn: isoDate(statusText.match(new RegExp(DATE))?.[1]),
      lender:
        [...(block.match(/<ul id="persons-entitled-\d+">([\s\S]*?)<\/ul>/)?.[1] ?? "").matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)]
          .map((m) => pageText(m[1]))
          .filter(Boolean)
          .join(", ") || null,
    } satisfies Charge;
  });
}

export function parseFilingHistory(html: string, number: string): Filing[] {
  const rows = html.split(/<tr[\s>]/).slice(2);
  return rows
    .map((row) => {
      const cells = row.split(/<\/td>/).map((cell) => pageText(cell));
      const xhtml = row.match(new RegExp(`href="(/company/${number}/filing-history/[^"]+document\\?format=xhtml[^"]*)"`))?.[1];
      return {
        date: isoDate(cells[0]),
        type: (cells[1] ?? "").trim(),
        description: (cells[2] ?? "").replace(/ View PDF.*$/, "").trim(),
        accountsXhtmlUrl: xhtml ? `https://find-and-update.company-information.service.gov.uk${xhtml.replace(/&amp;/g, "&")}` : null,
      };
    })
    .filter((filing) => filing.type && filing.date);
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

export type RegisterPages = {
  officers: Officer[] | null;
  control: ControlPerson[] | null;
  charges: Charge[] | null;
  filings: Filing[] | null;
};

export async function fetchRegisterPages(number: string): Promise<RegisterPages> {
  const base = `${CH_PAGE}${number}`;
  const [officers, control, charges, filings] = await Promise.all([
    fetchPage(`${base}/officers`),
    fetchPage(`${base}/persons-with-significant-control`),
    fetchPage(`${base}/charges`),
    fetchPage(`${base}/filing-history`),
  ]);
  return {
    officers: officers ? parseOfficers(officers) : null,
    control: control ? parseControlPeople(control) : null,
    charges: charges ? parseCharges(charges) : null,
    filings: filings ? parseFilingHistory(filings, number) : null,
  };
}

export async function fetchDocument(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/xhtml+xml,text/html" },
      signal: AbortSignal.timeout(20_000),
      redirect: "follow",
      cache: "no-store",
    });
    if (!response.ok) return null;
    const text = await response.text();
    return text.slice(0, 3_000_000);
  } catch {
    return null;
  }
}
