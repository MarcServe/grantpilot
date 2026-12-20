"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

const field =
  "h-11 w-full rounded-lg border border-[#c9d8ef] bg-white px-3 text-base text-[#071a3a] placeholder:text-slate-400 focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25";

/** The partner enquiry and "talk to an adviser" forms. Sends an email to the team. */
export function EnquiryForm({ kind }: { kind: "partner" | "adviser" }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setState("sending");
    // Empty optional fields are left out; the hidden "website" trap is always sent.
    const entries = [...new FormData(event.currentTarget).entries()].map(([key, value]) => [key, String(value).trim()] as const);
    const body = Object.fromEntries(entries.filter(([key, value]) => value !== "" || key === "website"));
    const res = await fetch("/api/public/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, kind, website: String(body.website ?? "") }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      setError(data.error ?? "We couldn't send that just now. Please email contact@bizboosters.co.uk.");
      setState("idle");
      return;
    }
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div role="status" className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p>
          <strong>Thanks, we&apos;ve got it.</strong> {kind === "partner" ? "We'll be in touch within two working days to talk through how we can work together." : "We'll get back to you within two working days to arrange a call."}
        </p>
      </div>
    );
  }

  const optional = <span className="font-semibold text-slate-500">(optional)</span>;
  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold">
          Your name
          <input name="name" required minLength={2} maxLength={120} autoComplete="name" className={`${field} mt-1.5`} />
        </label>
        <label className="block text-sm font-bold">
          Email
          <input name="email" type="email" required maxLength={200} autoComplete="email" className={`${field} mt-1.5`} />
        </label>
        {kind === "partner" ? (
          <>
            <label className="block text-sm font-bold">
              Organisation
              <input name="organisation" required maxLength={200} autoComplete="organization" className={`${field} mt-1.5`} />
            </label>
            <label className="block text-sm font-bold">
              You are
              <select name="partnerType" required defaultValue="" className={`${field} mt-1.5`}>
                <option value="" disabled>Choose one</option>
                <option>Business adviser or accountant</option>
                <option>Incubator or accelerator</option>
                <option>Growth hub or business network</option>
                <option>Affiliate or referrer</option>
                <option>Other</option>
              </select>
            </label>
            <label className="block text-sm font-bold sm:col-span-2">
              Businesses you could refer each month {optional}
              <select name="clientsPerMonth" defaultValue="" className={`${field} mt-1.5`}>
                <option value="">Not sure yet</option>
                <option>1 to 5</option>
                <option>6 to 20</option>
                <option>21 to 50</option>
                <option>More than 50</option>
              </select>
            </label>
          </>
        ) : (
          <label className="block text-sm font-bold sm:col-span-2">
            Phone {optional}
            <input name="phone" type="tel" maxLength={40} autoComplete="tel" className={`${field} mt-1.5`} />
          </label>
        )}
      </div>
      <label className="block text-sm font-bold">
        {kind === "partner" ? "Tell us about your clients" : "What would you like to talk through?"} {optional}
        <textarea name="message" rows={3} maxLength={2000} className={`${field} mt-1.5 h-auto py-2.5`} />
      </label>
      {/* Left empty by people; bots fill it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" defaultValue="" />
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] font-bold text-white hover:bg-[#1858cf] disabled:opacity-70 sm:w-auto sm:px-8"
      >
        {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {kind === "partner" ? "Send partner enquiry" : "Ask for a 1:1 call"}
      </button>
    </form>
  );
}
