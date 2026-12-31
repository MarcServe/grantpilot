"use client";

import { useState } from "react";
import { CalendarDays, CheckCircle2, Link as LinkIcon, Loader2 } from "lucide-react";
import { EnquiryForm } from "@/components/marketing/enquiry-form";
import { bookingHref, bookingLinkOrNull } from "@/lib/booking-links";

/** A plain website address, with https:// added when it's missing. Null when it isn't one. */
export function normaliseWebsite(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * "Book a call" with the least we can ask: the business website. The team gets a heads-up email,
 * then the booking page opens (Calendly, Google Calendar, Microsoft Bookings, a Teams or Meet link…).
 * Without a booking link set, it falls back to the 1:1 call request form.
 */
export function BookCallForm({ bookingUrl }: { bookingUrl: string }) {
  const [state, setState] = useState<"idle" | "sending" | "opened">("idle");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const booking = bookingLinkOrNull(bookingUrl);
  if (!booking) return <EnquiryForm kind="adviser" />;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!booking) return;
    setError(null);
    const form = new FormData(event.currentTarget);
    const website = normaliseWebsite(String(form.get("businessWebsite") ?? ""));
    if (!website) {
      setError("Enter your business website, for example yourbusiness.co.uk.");
      return;
    }
    const target = bookingHref(booking, website);
    // Open the diary straight away, in the click, so pop-up blockers allow it. ("noopener" would
    // make window.open return null even when it worked, so the opener is cut by hand instead.)
    const opened = window.open(target, "_blank");
    if (opened) opened.opener = null;
    setLink(target);
    setState("sending");
    await fetch("/api/public/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "call", businessWebsite: website, website: String(form.get("website") ?? "") }),
    }).catch(() => null);
    setState("opened");
    if (!opened) window.location.href = target;
  }

  if (state === "opened" && link) {
    return (
      <div role="status" className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p>
          <strong>{booking.kind === "booking" ? "Pick a time in the diary that just opened." : `Your ${booking.name} link just opened.`}</strong> If it didn&apos;t open,{" "}
          <a href={link} target="_blank" rel="noopener noreferrer" className="font-bold underline">
            open the booking page
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-xl font-black tracking-tight">Book a free 1:1 call</h2>
      <p className="mt-1 text-sm text-slate-600">Just your website. Then pick a time that suits you.</p>
      <label className="mt-4 block text-sm font-bold">
        Your business website
        <span className="mt-1.5 flex h-12 items-center gap-2 rounded-lg border border-[#c9d8ef] bg-white px-3 focus-within:border-[#2167e8] focus-within:ring-2 focus-within:ring-[#2167e8]/25">
          <LinkIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            name="businessWebsite"
            required
            inputMode="url"
            autoComplete="url"
            placeholder="https://yourbusiness.co.uk"
            maxLength={300}
            className="h-full w-full bg-transparent text-base font-normal text-[#071a3a] placeholder:text-slate-400 focus:outline-none"
          />
        </span>
      </label>
      {/* Left empty by people; bots fill it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" defaultValue="" />
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] font-bold text-white shadow-[0_12px_24px_rgba(33,103,232,0.25)] hover:bg-[#1858cf] disabled:opacity-70"
      >
        {state === "sending" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CalendarDays className="h-4 w-4" aria-hidden="true" />}
        Book my call
      </button>
      <p className="mt-3 text-xs text-slate-500">Free, no obligation. Nothing is sent to a funder.</p>
    </form>
  );
}
