"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, BarChart3, CheckCircle2, Coins, Link2, Loader2, Search, Users, X } from "lucide-react";

type Circumstance = "poor_credit" | "new_company" | "established_company" | "no_match_funding" | "previous_rejection";
type RouteKey = "grant" | "finance" | "support";

type Situation = {
  circumstances: Circumstance[];
  routes: Array<{ id: Circumstance; label: string; total: number; routes: Record<RouteKey, number> }>;
  checklist: string[];
  totalOpen: number;
  countedAt: string;
};

type Match = { grantId: string; name: string; funder: string; funding: string | null; deadline: string | null; reason: string };

const CHIPS: Array<{ id: Circumstance; label: string }> = [
  { id: "poor_credit", label: "Poor credit" },
  { id: "new_company", label: "Company under 2 years" },
  { id: "established_company", label: "Company over 3 years" },
  { id: "no_match_funding", label: "No match funding" },
  { id: "previous_rejection", label: "Previous rejection" },
];

const ROUTES: Array<{ key: RouteKey; label: string; icon: typeof Coins }> = [
  { key: "grant", label: "Grant funding", icon: Coins },
  { key: "finance", label: "Alternative finance", icon: BarChart3 },
  { key: "support", label: "Business support", icon: Users },
];

/** Kept in the browser and offered to the dashboard after sign-up, like the website. */
export const SITUATION_STORAGE_KEY = "grantscopilot.situation";

const SIGN_UP = "/sign-up?redirect=%2Fdashboard";

/**
 * "What makes funding difficult for you?": the visitor describes their situation in their own
 * words (and/or picks chips), and sees how many open options stay open to them, by route, with
 * a checklist. With a website it also names up to three options that fit.
 */
export function SituationHelper({ placeholder, resultsTargetId }: {
  placeholder?: string;
  /** Where to show the results: an element below the hero, so they get the full width. Inline when absent. */
  resultsTargetId?: string;
}) {
  const field =
    "w-full rounded-lg border border-[#c9d8ef] bg-white text-base text-[#071a3a] placeholder:text-slate-400 focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25";
  const [website, setWebsite] = useState("");
  const [situationText, setSituationText] = useState("");
  const [chosen, setChosen] = useState<Circumstance[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultsTarget, setResultsTarget] = useState<HTMLElement | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);
  const [result, setResult] = useState<{ situation: Situation | null; matches: Match[]; websiteRead: boolean } | null>(null);

  function toggle(id: Circumstance) {
    setChosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!situationText.trim() && chosen.length === 0) {
      setError("Tell us what makes funding difficult, or pick one of the options below.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/public/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ website: website.trim() || undefined, situation: situationText.trim(), circumstances: chosen, location: "United Kingdom" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "We couldn't finish that just now. Please try again.");
        return;
      }
      const situation = (data.situation ?? null) as Situation | null;
      setResultsTarget(resultsTargetId ? document.getElementById(resultsTargetId) : null);
      setResult({ situation, matches: (data.matches ?? []) as Match[], websiteRead: Boolean(website.trim()) && !data.needsDetails });
      try {
        window.localStorage.setItem(
          SITUATION_STORAGE_KEY,
          JSON.stringify({ text: situationText.trim(), circumstances: situation?.circumstances ?? chosen, website: website.trim() || null, savedAt: new Date().toISOString() }),
        );
      } catch {
        // Private browsing: nothing to keep.
      }
    } catch {
      setError("We couldn't finish that just now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const situation = result?.situation;

  // Bring the plan into view when it arrives below the hero.
  useEffect(() => {
    if (result && resultsTarget) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result, resultsTarget]);

  const resultsView = result ? (
        <section ref={resultsRef} aria-labelledby="your-plan" aria-live="polite" className="scroll-mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="your-plan" className="text-2xl font-black tracking-tight">Your funding plan</h2>
            {situation && situation.circumstances.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {situation.circumstances.length} {situation.circumstances.length === 1 ? "circumstance" : "circumstances"} identified
              </span>
            )}
          </div>

          {situation && situation.routes.length === 0 && (
            <p className="rounded-xl border border-[#d8e2f2] bg-white p-4 text-sm text-slate-600">
              We couldn&apos;t pick out a specific circumstance from that. Try one of the options above, such as &ldquo;Poor credit&rdquo;, or add a little more detail.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            {situation && situation.routes.length > 0 && (
              <div className="rounded-2xl border border-[#d8e2f2] bg-white p-3 shadow-sm sm:p-4">
                <h3 className="px-1 text-lg font-black">Funding routes by circumstance</h3>
                <div className="mt-3 space-y-3">
                  {situation.routes.map((group) => (
                    <div key={group.id} className="overflow-hidden rounded-xl border border-[#e3ebf7]">
                      <div className="flex items-center justify-between gap-3 bg-emerald-50 px-3 py-2">
                        <span className="font-black">{group.label}</span>
                        <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          {group.total.toLocaleString("en-GB")} open options
                        </span>
                      </div>
                      <ul className="divide-y divide-[#eef2f9]">
                        {ROUTES.filter((route) => group.routes[route.key] > 0).map((route) => (
                          <li key={route.key}>
                            <Link href={SIGN_UP} className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-[#f5f8fe]">
                              <route.icon className="h-5 w-5 shrink-0 text-[#2167e8]" aria-hidden="true" />
                              <span className="flex-1 font-bold">{route.label}</span>
                              <span className="text-sm font-semibold text-slate-600">{group.routes[route.key].toLocaleString("en-GB")}</span>
                              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <p className="mt-3 px-1 text-xs text-slate-500">
                  Counted from {situation.totalOpen.toLocaleString("en-GB")} open UK options on{" "}
                  {new Date(situation.countedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. A count shows options that stay open to you, not confirmed eligibility.
                </p>
              </div>
            )}

            {situation && (
              <div className="rounded-2xl border border-[#d8e2f2] bg-white p-4 shadow-sm">
                <h3 className="text-lg font-black">Eligibility checklist</h3>
                <ul className="mt-3 divide-y divide-[#eef2f9]">
                  {situation.checklist.map((item) => (
                    <li key={item} className="flex gap-3 py-2.5">
                      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#2167e8]" aria-label={item} />
                      <span className="text-sm">{item}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={SIGN_UP}
                  className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] font-bold text-white hover:bg-[#1858cf]"
                >
                  Create my free funding plan <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <p className="mt-2 text-center text-xs text-slate-500">Free account. We&apos;ll keep your situation so your matches start from it.</p>
              </div>
            )}
          </div>

          {result.matches.length > 0 && (
            <div className="rounded-2xl border border-[#d8e2f2] bg-white p-4 shadow-sm">
              <h3 className="text-lg font-black">Options that fit your business</h3>
              <ul className="mt-2 divide-y divide-[#eef2f9]">
                {result.matches.map((match) => (
                  <li key={match.grantId} className="py-3">
                    <p className="font-bold">{match.name}</p>
                    <p className="text-sm text-slate-600">
                      {match.funder}
                      {match.funding ? ` · ${match.funding}` : ""}
                    </p>
                    <p className="mt-1 text-sm">{match.reason}</p>
                  </li>
                ))}
              </ul>
              <Link href={SIGN_UP} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-[#2167e8] hover:underline">
                See the full checks for each <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}
          {result.websiteRead && result.matches.length === 0 && (
            <p className="text-sm text-slate-600">No single option stood out for your business yet. A free account checks new options every day and tells you when one fits.</p>
          )}
        </section>
  ) : null;

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="rounded-2xl border border-[#d8e2f2] bg-white p-4 shadow-[0_20px_45px_rgba(7,26,58,0.08)] sm:p-6">
        <h2 className="text-xl font-black tracking-tight sm:text-2xl">Tell us about your situation</h2>
        <label htmlFor="situation-website" className="mt-4 block text-sm font-bold">
          Your business website <span className="font-semibold text-slate-500">(optional)</span>
        </label>
        <div className="relative mt-1.5">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="situation-website"
            type="text"
            inputMode="url"
            autoComplete="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://yourbusiness.co.uk"
            className={`${field} h-12 pl-9 pr-3`}
          />
        </div>
        <label htmlFor="situation-text" className="mt-4 block text-sm font-bold">
          What makes funding difficult for you?
        </label>
        <textarea
          id="situation-text"
          value={situationText}
          onChange={(e) => setSituationText(e.target.value)}
          rows={3}
          maxLength={600}
          placeholder={placeholder ?? "e.g. My business has poor credit and has been trading for 6 years."}
          className={`${field} mt-1.5 resize-y px-3 py-2.5`}
        />
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Common situations">
          {CHIPS.map((chip) => {
            const on = chosen.includes(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(chip.id)}
                className={
                  on
                    ? "inline-flex min-h-9 items-center gap-1 rounded-full border border-[#2167e8] bg-[#eaf1ff] px-3 text-sm font-semibold text-[#1d4fb8]"
                    : "inline-flex min-h-9 items-center rounded-full border border-[#d8e2f2] bg-[#f5f8fe] px-3 text-sm font-semibold text-[#334866] hover:border-[#9db8e8]"
                }
              >
                {chip.label}
                {on && <X className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] text-base font-bold text-white shadow-[0_12px_24px_rgba(33,103,232,0.25)] transition hover:bg-[#1858cf] disabled:opacity-70"
        >
          {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Search className="h-5 w-5" aria-hidden="true" />}
          {loading ? (website.trim() ? "Reading your website…" : "Finding your options…") : "Find my funding options"}
        </button>
      </form>

      {result && !resultsTarget && resultsView}
      {result && resultsTarget && createPortal(resultsView, resultsTarget)}
    </div>
  );
}
