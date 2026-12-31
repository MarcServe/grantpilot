import { NextResponse } from "next/server";
import { z } from "zod";
import { sendEmail } from "@/lib/email";
import { getCallNotifyEmails } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

/**
 * POST /api/public/enquiry
 * The partner enquiry form (advisers, incubators, affiliates) and the "talk to an adviser" form
 * on the risk page, plus "book a call", which sends only the business website before Calendly opens.
 * Sends the enquiry to the team by email; nothing is stored.
 */
const schema = z.object({
  kind: z.enum(["partner", "adviser", "call"]),
  // Required for partner and adviser enquiries; a "call" booking sends only the website (Calendly takes the rest).
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(200).optional(),
  businessWebsite: z.string().trim().url().max(300).optional(),
  organisation: z.string().trim().max(200).optional(),
  partnerType: z.string().trim().max(60).optional(),
  clientsPerMonth: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().max(2000).optional(),
  /** Left empty by people; filled in by form-filling bots. */
  website: z.string().max(0).optional(),
});

const WINDOW_MS = 60 * 60_000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function allowed(key: string): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) return false;
  hits.push(now);
  recent.set(key, hits);
  return true;
}

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

export async function POST(req: Request) {
  const address = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  if (!allowed(address)) return NextResponse.json({ error: "Thanks, we've already got your message. We'll be in touch." }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Check your name and email, then try again." }, { status: 400 });
  const data = parsed.data;
  if (data.kind === "call" ? !data.businessWebsite : !data.name || !data.email) {
    return NextResponse.json({ error: data.kind === "call" ? "Enter your business website, then try again." : "Check your name and email, then try again." }, { status: 400 });
  }

  const rows: Array<[string, string | undefined]> = [
    ["Name", data.name],
    ["Email", data.email],
    ["Website", data.businessWebsite],
    ["Phone", data.phone],
    ["Organisation", data.organisation],
    ["Type", data.partnerType],
    ["Clients a month", data.clientsPerMonth],
    ["Message", data.message],
  ];
  const heading = data.kind === "partner" ? "New partner enquiry" : data.kind === "call" ? "Call booking started" : "Request for a 1:1 adviser call";
  const html = `<h2>${heading}</h2><table cellpadding="6">${rows
    .filter(([, value]) => value)
    .map(([label, value]) => `<tr><td><strong>${label}</strong></td><td>${escape(String(value)).replace(/\n/g, "<br>")}</td></tr>`)
    .join("")}</table><p>Sent from the GrantsCopilot website. ${data.email ? `Reply to ${escape(data.email)}.` : "They were sent to Calendly to pick a time; their booking arrives from Calendly."}</p>`;

  const to = process.env.ENQUIRY_EMAIL ?? "contact@bizboosters.co.uk";
  const subject =
    data.kind === "partner"
      ? `Partner enquiry: ${data.organisation || data.name}`
      : data.kind === "call"
        ? `Call booking started: ${data.businessWebsite}`
        : `Adviser call request: ${data.name}`;
  const sent = await sendEmail(to, subject, html);
  // Book a call heads-ups also go to the addresses set in Admin → Site settings (e.g. the default adviser),
  // each as its own email. A failure there is logged but doesn't fail the visitor's booking.
  if (data.kind === "call") {
    const extra = (await getCallNotifyEmails().catch(() => [])).filter((email) => email !== to.toLowerCase());
    const results = await Promise.all(extra.map((email) => sendEmail(email, subject, html)));
    results.forEach((result, i) => {
      if (!result.success) console.error("[PUBLIC_ENQUIRY] heads-up to", extra[i], result.error);
    });
  }
  if (!sent.success) {
    console.error("[PUBLIC_ENQUIRY]", sent.error);
    return NextResponse.json({ error: "We couldn't send that just now. Please email contact@bizboosters.co.uk." }, { status: 502 });
  }
  return NextResponse.json({ sent: true });
}
