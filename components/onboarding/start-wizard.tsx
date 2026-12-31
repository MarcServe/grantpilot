"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, CheckCircle2, CircleHelp, Clock, Link2, Loader2, Banknote, Sparkles, Timer, XCircle } from "lucide-react";
import { getOnboardingMatches, requestOneAndDone, saveOnboardingBusinessName, saveOnboardingTerms, saveOnboardingWebsite, type OnboardingMatch } from "@/app/(dashboard)/onboarding/actions";

const START_KEY = "grantscopilot.start";
const LOCATIONS = ["United Kingdom", "Ireland", "European Union", "United States", "Canada", "Australia", "Nigeria", "Other"];

type Stage = "website" | "reading" | "review" | "matching" | "done";

type Suggestion = { field: string; label: string; value: string; reason?: string };

type Step = { title: string; stages: Stage[] };
const STEPS: Step[] = [
  { title: "Your website", stages: ["website", "reading"] },
  { title: "Your Business DNA", stages: ["review"] },
  { title: "Your matches", stages: ["matching", "done"] },
];
/** A visitor sees their matches before they are asked for an account. */
const GUEST_STEPS: Step[] = [
  { title: "Your business", stages: ["website", "reading", "review", "matching"] },
  { title: "Your matches", stages: ["done"] },
  { title: "Free account", stages: [] },
];

/** flow "one-and-done": started on Short on time, so the DNA is saved without a review step and the top applications are prepared. */
type Draft = { website?: string; location?: string; flow?: "one-and-done"; dna?: { businessName?: string; description?: string; sector?: string }; shownGrantIds?: string[] };
const DNA_LABEL: Record<string, string> = { businessName: "Business name", description: "Business description", sector: "Sector" };
const SIGN_UP = "/sign-up?redirect=%2Fonboarding";

const PICK_LABEL: Record<OnboardingMatch["kind"], string> = {
  quickest: "Quickest application",
  local: "Best local match",
  fit: "Best fit",
  also: "Next best fit",
};
/** Why a grant earned its label, so no label is a mystery. */
const PICK_WHY: Record<OnboardingMatch["kind"], string> = {
  quickest: "Least preparation time of your matches",
  local: "Tied to your own area",
  fit: "Highest fit score for what you want funding for",
  also: "Second-highest fit score",
};

/** Asked for by hand when the website says too little (or there is no website). */
const MANUAL_FIELDS: Suggestion[] = [
  { field: "businessName", label: "Business name", value: "" },
  { field: "description", label: "What does your business do?", value: "" },
  { field: "sector", label: "Sector", value: "" },
];
const MANUAL_HINT: Record<string, string> = {
  businessName: "As it appears on your accounts",
  description: "Two or three sentences: what you sell, who buys it, and what you want funding for.",
  sector: "For example: food manufacturing, software, construction",
};

const READING_LINES = ["Opening your website", "Reading what your business does", "Drafting your Business DNA"];

const CHECK_STYLE = {
  met: "border-emerald-300 bg-emerald-50 text-emerald-950",
  check: "border-amber-400 bg-amber-100 text-amber-950",
  fail: "border-red-400 bg-red-100 text-red-950",
} as const;

function StepHeader({ stage, steps }: { stage: Stage; steps: Step[] }) {
  const STEPS = steps;
  const current = STEPS.findIndex((step) => step.stages.includes(stage));
  return (
    <ol className="flex items-center gap-2 sm:gap-3" aria-label="Progress">
      {STEPS.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={step.title} className="flex min-w-0 flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                done ? "bg-emerald-500 text-white" : active ? "bg-[#2167e8] text-white" : "bg-[#e6edf8] text-[#51627d]"
              }`}
            >
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
            </span>
            <span className={`hidden truncate text-sm font-bold sm:inline ${active || done ? "text-[#071a3a]" : "text-[#51627d]"}`}>{step.title}</span>
            {index < STEPS.length - 1 && <span className={`h-1 min-w-4 flex-1 rounded-full ${done ? "bg-emerald-500" : "bg-[#e6edf8]"}`} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export function StartWizard({ existingWebsite, guest = false }: { existingWebsite: string | null; guest?: boolean }) {
  const [stage, setStage] = useState<Stage>("website");
  const [website, setWebsite] = useState(existingWebsite ?? "");
  const [location, setLocation] = useState("United Kingdom");
  const [error, setError] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [websiteVersion, setWebsiteVersion] = useState<string | undefined>();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [values, setValues] = useState<Record<string, string>>({});
  const [readingLine, setReadingLine] = useState(0);
  const [saving, setSaving] = useState(false);
  const [matches, setMatches] = useState<OnboardingMatch[]>([]);
  const [manual, setManual] = useState(false);
  // Optional funding terms, used to screen the money side of each grant.
  const [terms, setTerms] = useState({ amount: "", neededBy: "", guarantee: "", upfront: "" });
  const [guestReasons, setGuestReasons] = useState<Record<string, string>>({});
  const started = useRef(false);
  // Short on time: save the DNA as soon as it's ready, then prepare the top applications in the background.
  const [oneAndDone, setOneAndDone] = useState(false);
  const [shownGrantIds, setShownGrantIds] = useState<string[]>([]);
  const autoSaved = useRef(false);

  /** Visitor flow: read the site and match in one call. Nothing is saved on our side. */
  const guestSearch = useCallback(
    async (site: string, place: string, business?: Draft["dna"]) => {
      setError(null);
      setStage(business ? "matching" : "reading");
      setReadingLine(0);
      try {
        const response = await fetch("/api/public/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ website: site, location: place, business }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
          needsDetails?: boolean;
          business?: Draft["dna"];
          matches?: Array<{ grantId: string; name: string; funder: string; funding: string | null; time: string | null; deadline: string | null; reason: string }>;
        };
        if (!response.ok) {
          setError(data.error ?? "We could not finish the search just now. Please try again.");
          setStage(business ? "review" : "website");
          return;
        }
        if (data.needsDetails) {
          setManual(true);
          setSuggestions(MANUAL_FIELDS);
          setSelected(new Set(MANUAL_FIELDS.map((item) => item.field)));
          setValues((current) => Object.fromEntries(MANUAL_FIELDS.map((item) => [item.field, current[item.field] ?? ""])));
          setStage("review");
          return;
        }
        try {
          // Kept in this browser only, and applied to the account after sign-up.
          const previous = JSON.parse(window.localStorage.getItem(START_KEY) ?? "null") as Draft | null;
          window.localStorage.setItem(
            START_KEY,
            JSON.stringify({
              website: site,
              location: place,
              dna: data.business,
              ...(previous?.flow ? { flow: previous.flow } : {}),
              // Remembered so one-and-done prepares the grants shown here ("prepare these").
              shownGrantIds: (data.matches ?? []).map((match) => match.grantId).slice(0, 3),
            } satisfies Draft),
          );
        } catch {
          // Browser storage is optional.
        }
        const found = data.matches ?? [];
        setGuestReasons(Object.fromEntries(found.map((match) => [match.grantId, match.reason])));
        setMatches(found.map((match) => ({ ...match, kind: "also" as const, score: 0, checks: [] })));
        setStage("done");
      } catch {
        setError("We could not finish the search just now. Please try again.");
        setStage(business ? "review" : "website");
      }
    },
    [],
  );

  /** Ask for the essentials by hand, keeping anything already typed. */
  const askByHand = useCallback(() => {
    setManual(true);
    setSuggestions(MANUAL_FIELDS);
    setSelected(new Set(MANUAL_FIELDS.map((item) => item.field)));
    setValues((current) => Object.fromEntries(MANUAL_FIELDS.map((item) => [item.field, current[item.field] ?? ""])));
    setWebsiteVersion(undefined);
    setStage("review");
  }, []);

  const readWebsite = useCallback(async (site: string, place: string) => {
    if (guest) {
      setManual(false);
      await guestSearch(site, place);
      return;
    }
    setError(null);
    setManual(false);
    setStage("reading");
    setReadingLine(0);
    const saved = await saveOnboardingWebsite({ website: site, location: place });
    if ("error" in saved && saved.error) {
      setError(saved.error);
      setStage("website");
      return;
    }
    setProfileId(saved.profileId ?? null);
    try {
      window.localStorage.removeItem(START_KEY);
    } catch {
      // Browser storage is optional.
    }
    try {
      const response = await fetch("/api/profile/company-dna", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: saved.profileId }),
      });
      const data = (await response.json()) as { suggestions?: Suggestion[]; websiteVersion?: string; error?: string };
      const found = (data.suggestions ?? []).filter((item) => item.value?.trim());
      // A site that says nothing about what the business does is as good as unread.
      const saysWhatTheyDo = found.some((item) => (item.field === "description" || item.field === "missionStatement") && item.value.trim().length >= 40);
      if (!response.ok || !saysWhatTheyDo) {
        askByHand();
        return;
      }
      setSuggestions(found);
      setSelected(new Set(found.map((item) => item.field)));
      setValues(Object.fromEntries(found.map((item) => [item.field, item.value])));
      setWebsiteVersion(data.websiteVersion);
      setStage("review");
    } catch {
      askByHand();
    }
  }, [askByHand, guest, guestSearch]);

  async function startWithoutWebsite() {
    setError(null);
    if (guest) {
      setWebsite("");
      askByHand();
      return;
    }
    const saved = await saveOnboardingWebsite({ website: "", location, noWebsite: true });
    if ("error" in saved && saved.error) {
      setError(saved.error);
      return;
    }
    setProfileId(saved.profileId ?? null);
    askByHand();
  }

  // A website typed on the homepage starts the wizard straight away.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let stored: Draft | null = null;
    try {
      stored = JSON.parse(window.localStorage.getItem(START_KEY) ?? "null");
    } catch {
      stored = null;
    }
    const draft = stored?.dna;
    if (stored?.flow === "one-and-done") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the visitor's stored start
      setOneAndDone(true);
      setShownGrantIds(Array.isArray(stored.shownGrantIds) ? stored.shownGrantIds.map(String).slice(0, 3) : []);
    }
    if (!guest && draft?.description?.trim()) {
      // Sign-up has just finished: attach what the visitor generated to their new account.
      const place = stored?.location && LOCATIONS.includes(stored.location) ? stored.location : "United Kingdom";
      const site = stored?.website ?? "";
      const fields = (["businessName", "description", "sector"] as const)
        .filter((field) => draft[field]?.trim())
        .map((field) => ({ field, label: DNA_LABEL[field], value: String(draft[field]).trim() }));
      setWebsite(site);
      setLocation(place);
      setSuggestions(fields);
      setSelected(new Set(fields.map((item) => item.field)));
      setValues(Object.fromEntries(fields.map((item) => [item.field, item.value])));
      setStage("review");
      void saveOnboardingWebsite({ website: site, location: place, noWebsite: !site }).then((saved) => {
        if ("error" in saved && saved.error) setError(saved.error);
        else setProfileId(saved.profileId ?? null);
      });
      return;
    }
    if (stored?.website) {
      const place = stored.location && LOCATIONS.includes(stored.location) ? stored.location : "United Kingdom";
       
      setWebsite(stored.website);
      setLocation(place);
      void readWebsite(stored.website, place);
    }
  }, [guest, readWebsite]);

  // Move through the three "reading" lines while the site is being read.
  useEffect(() => {
    if (stage !== "reading") return;
    const timer = setInterval(() => setReadingLine((line) => Math.min(line + 1, READING_LINES.length - 1)), 3500);
    return () => clearInterval(timer);
  }, [stage]);

  // Look for matches a few times, then stop and send the user to their dashboard.
  useEffect(() => {
    if (stage !== "matching") return;
    let cancelled = false;
    let attempts = 0;
    const look = async () => {
      attempts += 1;
      const result = await getOnboardingMatches().catch(() => ({ matches: [] as OnboardingMatch[], scored: 0 }));
      if (cancelled) return;
      if (result.matches.length > 0 || attempts >= 10) {
        setMatches(result.matches);
        setStage("done");
        return;
      }
      setTimeout(look, 6000);
    };
    void look();
    return () => {
      cancelled = true;
    };
  }, [stage]);

  async function saveDna() {
    if (manual && (values.description ?? "").trim().length < 40) {
      setError("Tell us a little more about what your business does, so we can match you properly.");
      return;
    }
    if (guest) {
      await guestSearch(website, location, { businessName: values.businessName, description: values.description, sector: values.sector });
      return;
    }
    setSaving(true);
    setError(null);
    if (terms.amount || terms.neededBy || terms.guarantee || terms.upfront) {
      const saved = await saveOnboardingTerms({
        amount: terms.amount ? Number(terms.amount.replace(/[^0-9.]/g, "")) : null,
        neededBy: terms.neededBy,
        guarantee: terms.guarantee,
        upfront: terms.upfront,
      }).catch(() => ({ error: "We could not save your funding terms. You can add them in your Business DNA." }));
      if ("error" in saved && saved.error) {
        setError(saved.error);
        setSaving(false);
        return;
      }
    }
    if (selected.has("businessName") && values.businessName?.trim()) {
      const named = await saveOnboardingBusinessName(values.businessName).catch(() => ({ error: "We could not save your business name. Please try again." }));
      if ("error" in named && named.error) {
        setError(named.error);
        setSaving(false);
        return;
      }
    }
    const updates = Object.fromEntries(
      suggestions
        .filter((item) => item.field !== "businessName" && selected.has(item.field) && values[item.field]?.trim())
        .map((item) => [item.field, values[item.field].trim()]),
    );
    if (Object.keys(updates).length > 0) {
      try {
        const response = await fetch("/api/profile/company-dna", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profileId, updates, websiteVersion, ...(oneAndDone ? { oneAndDone: true, shownGrantIds } : {}) }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? "We could not save your Business DNA. Please try again.");
          setSaving(false);
          return;
        }
      } catch {
        setError("We could not save your Business DNA. Please try again.");
        setSaving(false);
        return;
      }
    }
    // Nothing changed in the DNA, so the save above didn't start the preparation: start it here.
    if (oneAndDone && Object.keys(updates).length === 0) await requestOneAndDone(shownGrantIds).catch(() => null);
    try {
      window.localStorage.removeItem(START_KEY);
    } catch {
      // Browser storage is optional.
    }
    setSaving(false);
    setStage("matching");
  }

  // Short on time: no review step. Save as soon as the Business DNA is ready; it can be checked later.
  useEffect(() => {
    if (guest || !oneAndDone || stage !== "review" || !profileId || saving || autoSaved.current || manual) return;
    autoSaved.current = true;
    // After this render, so the save's own state updates don't run inside the effect.
    setTimeout(() => void saveDna(), 0);
  });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <StepHeader stage={stage} steps={guest ? GUEST_STEPS : STEPS} />

      {stage === "website" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void readWebsite(website, location);
          }}
          noValidate
          className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7"
        >
          <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">Start with your website</h1>
          <p className="mt-1 text-muted-foreground">
            {guest ? "We read it and show you open funding that fits. No account needed to look." : "We read it and fill in your Business DNA for you."}
          </p>
          <label htmlFor="wizard-website" className="mt-5 block text-sm font-bold text-[#071a3a]">
            Website
          </label>
          <div className="relative mt-1.5">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2167e8]" aria-hidden="true" />
            <input
              id="wizard-website"
              type="url"
              inputMode="url"
              autoComplete="url"
              placeholder="https://yourbusiness.co.uk"
              value={website}
              onChange={(event) => {
                setWebsite(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "wizard-error" : undefined}
              className="h-12 w-full rounded-lg border border-[#c9d8ef] bg-white pl-10 pr-3 text-base text-[#071a3a] placeholder:text-slate-400 focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25"
            />
          </div>
          <label htmlFor="wizard-location" className="mt-4 block text-sm font-bold text-[#071a3a]">
            Location
          </label>
          <select
            id="wizard-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            className="mt-1.5 h-12 w-full rounded-lg border border-[#c9d8ef] bg-white px-3.5 text-base text-[#071a3a] focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25"
          >
            {LOCATIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {error && (
            <p id="wizard-error" role="alert" className="mt-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-bold text-white hover:bg-[#1a56c9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8]"
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" /> {guest ? "Show my matches" : "Generate DNA"}
          </button>
          <button
            type="button"
            onClick={startWithoutWebsite}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg px-5 text-sm font-bold text-[#2167e8] hover:bg-[#f4f8ff]"
          >
            No website? Describe your business instead
          </button>
        </form>
      )}

      {stage === "reading" && (
        <section className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-10" role="status" aria-live="polite">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#2167e8] motion-reduce:animate-none" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#071a3a]">Reading your website</h1>
          <p className="mt-1 break-all text-sm text-muted-foreground">{website}</p>
          <ul className="mx-auto mt-6 max-w-xs space-y-2 text-left">
            {(guest ? [...READING_LINES.slice(0, 2), "Finding funding that fits"] : READING_LINES).map((line, index) => (
              <li key={line} className={`flex items-center gap-2 text-sm font-semibold ${index <= readingLine ? "text-[#071a3a]" : "text-[#9aa8bf]"}`}>
                {index < readingLine ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                ) : index === readingLine ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#2167e8] motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <span className="h-4 w-4 rounded-full border-2 border-[#d8e2f2]" aria-hidden="true" />
                )}
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-xs text-muted-foreground">This usually takes under a minute.</p>
        </section>
      )}

      {stage === "review" && (
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">
              {manual ? "Tell us about your business" : "Here's what we found"}
            </h1>
            {/* The details below are already filled in, so the way forward sits at the top. */}
            {!manual && (
              <button
                type="button"
                onClick={saveDna}
                disabled={saving}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-bold text-white hover:bg-[#1a56c9] disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowRight className="h-5 w-5" aria-hidden="true" />}
                {saving ? "Saving" : guest ? "Show my matches" : "Find my funding"}
              </button>
            )}
          </div>
          <p className="mt-1 text-muted-foreground">
            {manual
              ? website.trim()
                ? "Your website didn't tell us enough, so three quick answers will do instead."
                : "Three quick answers are all we need to start matching."
              : `${suggestions.length} details filled in from your website. Change anything that's wrong, then carry on.`}
          </p>
          {error && (
            <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
              {error}
            </p>
          )}
          {suggestions.length > 0 && (
            <ul className="mt-5 space-y-3">
              {suggestions.map((item) => {
                const on = selected.has(item.field);
                return (
                  <li key={item.field} className={`rounded-xl border p-3 ${on ? "border-[#c9d8ef] bg-[#f7fbff]" : "bg-card opacity-70"}`}>
                    <label className="flex items-center gap-2 text-sm font-bold text-[#071a3a]">
                      <input
                        hidden={manual}
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (next.has(item.field)) next.delete(item.field);
                            else next.add(item.field);
                            return next;
                          })
                        }
                        className="h-4 w-4 accent-[#2167e8]"
                      />
                      {item.label}
                    </label>
                    <textarea
                      aria-label={item.label}
                      placeholder={manual ? MANUAL_HINT[item.field] : undefined}
                      value={values[item.field] ?? ""}
                      onChange={(event) => setValues((current) => ({ ...current, [item.field]: event.target.value }))}
                      disabled={!on}
                      rows={manual && item.field === "description" ? 4 : Math.min(5, Math.max(1, Math.ceil((values[item.field] ?? "").length / 80)))}
                      className="mt-2 w-full resize-y rounded-lg border border-[#c9d8ef] bg-white px-3 py-2 text-sm text-[#071a3a] focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25 disabled:bg-slate-50"
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {!guest && (
            <fieldset className="mt-6 rounded-xl border border-[#c9d8ef] bg-[#f7fbff] p-4">
              <legend className="px-1 text-sm font-bold text-[#071a3a]">Your funding terms (optional)</legend>
              <p className="text-sm text-muted-foreground">We use these to flag grants that pay too late, ask for a guarantee, or need cash up front.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold text-[#071a3a]">
                  How much do you need? (£)
                  <input
                    inputMode="numeric"
                    placeholder="50000"
                    value={terms.amount}
                    onChange={(event) => setTerms((current) => ({ ...current, amount: event.target.value }))}
                    className="mt-1 h-11 w-full rounded-lg border border-[#c9d8ef] bg-white px-3 text-sm font-normal"
                  />
                </label>
                <label className="text-sm font-semibold text-[#071a3a]">
                  Money needed in the bank by
                  <input
                    type="date"
                    value={terms.neededBy}
                    onChange={(event) => setTerms((current) => ({ ...current, neededBy: event.target.value }))}
                    className="mt-1 h-11 w-full rounded-lg border border-[#c9d8ef] bg-white px-3 text-sm font-normal"
                  />
                </label>
                <label className="text-sm font-semibold text-[#071a3a]">
                  Personal guarantee
                  <select
                    value={terms.guarantee}
                    onChange={(event) => setTerms((current) => ({ ...current, guarantee: event.target.value }))}
                    className="mt-1 h-11 w-full rounded-lg border border-[#c9d8ef] bg-white px-3 text-sm font-normal"
                  >
                    <option value="">— Select —</option>
                    <option>No personal guarantee</option>
                    <option>Would consider one</option>
                    <option>Not sure</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-[#071a3a]">
                  Can you pay costs first and claim back?
                  <select
                    value={terms.upfront}
                    onChange={(event) => setTerms((current) => ({ ...current, upfront: event.target.value }))}
                    className="mt-1 h-11 w-full rounded-lg border border-[#c9d8ef] bg-white px-3 text-sm font-normal"
                  >
                    <option value="">— Select —</option>
                    <option>Can pay upfront and reclaim</option>
                    <option>Limited upfront cash</option>
                    <option>Needs advance payment</option>
                    <option>Not sure</option>
                  </select>
                </label>
              </div>
            </fieldset>
          )}
          <button
            type="button"
            onClick={saveDna}
            disabled={saving}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-bold text-white hover:bg-[#1a56c9] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowRight className="h-5 w-5" aria-hidden="true" />}
            {saving ? "Saving" : guest ? "Show my matches" : "Find my funding"}
          </button>
        </section>
      )}

      {stage === "matching" && (
        <section className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-10" role="status" aria-live="polite">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#2167e8] motion-reduce:animate-none" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#071a3a]">Matching you to funding</h1>
          <p className="mt-1 text-muted-foreground">Checking open grants and loans against your business.</p>
        </section>
      )}

      {stage === "done" && guest && (
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          {matches.length > 0 ? (
            <>
              <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">
                {matches.length === 1 ? "1 open grant" : `${matches.length} open grants`} you could apply for
              </h1>
              <p className="mt-1 text-muted-foreground">Create a free account to open them and get your full fit check.</p>
              <ul className="mt-5 space-y-3">
                {matches.map((match) => (
                  <li key={match.grantId}>
                    <Link href={SIGN_UP} className="block rounded-xl border p-4 transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2167e8]">
                      <h2 className="text-base font-bold leading-snug text-[#071a3a] [overflow-wrap:anywhere]">{match.name}</h2>
                      <p className="text-sm text-muted-foreground">{match.funder}</p>
                      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-[#243a5a]">
                        {match.funding && <span className="inline-flex items-center gap-1"><Banknote className="h-3.5 w-3.5" aria-hidden="true" />{match.funding}</span>}
                        {match.time && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{match.time}</span>}
                        {match.deadline && <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" aria-hidden="true" />{match.deadline}</span>}
                      </p>
                      {guestReasons[match.grantId] && (
                        <p className="mt-2 flex items-start gap-1.5 text-sm text-[#243a5a]">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> {guestReasons[match.grantId]}
                        </p>
                      )}
                      <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#2167e8]">
                        Open this grant <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">No strong match open today</h1>
              <p className="mt-1 text-muted-foreground">
                We would rather show you nothing than waste your time. New grants are checked every day. Create a free account and we&apos;ll email you when one fits.
              </p>
            </>
          )}
          <Link
            href={SIGN_UP}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-bold text-white hover:bg-[#1a56c9]"
          >
            {oneAndDone ? "Create my free account and prepare these" : "Create my free account"} <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            {oneAndDone
              ? "That's the last thing you do. We check each grant, draft your answers and email you the funder's link to start."
              : "Your website and business details carry over. Nothing to type again."}
          </p>
          <p className="mt-2 text-center text-sm text-[#243a5a]">
            Already have an account?{" "}
            <Link href="/sign-in?redirect=%2Fonboarding" className="inline-flex min-h-11 items-center font-bold text-[#2167e8] hover:underline">
              Log in
            </Link>
          </p>
        </section>
      )}

      {stage === "done" && !guest && oneAndDone && (
        <section role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Sparkles className="h-5 w-5" aria-hidden="true" /> We&apos;re preparing your applications
          </h2>
          <p className="mt-1 text-sm">
            We&apos;re checking each of your top matches and drafting the answers. In about 15 minutes we&apos;ll email you the drafts and the funder&apos;s own link
            to start each application. You don&apos;t need to stay on this page.
          </p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold">
            <Link href="/profile" className="text-emerald-900 underline">Check your Business DNA</Link>
            <Link href="/grant-assistant" className="text-emerald-900 underline">Ask the Grant Question Assistant</Link>
          </p>
        </section>
      )}

      {stage === "done" && !guest && (
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          {matches.length > 0 ? (
            <>
              <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">Your top funding options</h1>
              <p className="mt-1 text-muted-foreground">Pick one to see what it needs.</p>
              <ul className="mt-5 space-y-3">
                {matches.map((match) => (
                  <li key={match.grantId}>
                    <Link href={`/grants/${match.grantId}?from=matches`} className="block rounded-xl border p-4 transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2167e8]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-[#2167e8]">{PICK_LABEL[match.kind]}</span>
                          <span className="ml-1.5 text-xs text-muted-foreground">{PICK_WHY[match.kind]}</span>
                          <h2 className="text-base font-bold leading-snug text-[#071a3a] [overflow-wrap:anywhere]">{match.name}</h2>
                          <p className="text-sm text-muted-foreground">{match.funder}</p>
                        </div>
                        <span className="shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-center">
                          <span className="block text-xl font-bold leading-none text-emerald-800">{match.score}%</span>
                          <span className="block text-[11px] font-medium text-emerald-800">Purpose fit</span>
                        </span>
                      </div>
                      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#243a5a]">
                        {match.funding && <span className="inline-flex items-center gap-1"><Banknote className="h-3.5 w-3.5" aria-hidden="true" />{match.funding}</span>}
                        {match.time && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{match.time}</span>}
                        {match.deadline && <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" aria-hidden="true" />{match.deadline}</span>}
                      </p>
                      <p className="mt-2 flex flex-wrap gap-1.5">
                        {match.checks.map((check) => {
                          const Icon = check.status === "met" ? CheckCircle2 : check.status === "fail" ? XCircle : CircleHelp;
                          return (
                            <span key={check.label} title={check.reason} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${CHECK_STYLE[check.status]}`}>
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {check.label}
                            </span>
                          );
                        })}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-3xl">You&apos;re all set</h1>
              <p className="mt-1 text-muted-foreground">
                Your Business DNA is saved. Your matches will appear on your dashboard, and we&apos;ll email you when a strong one comes in.
              </p>
            </>
          )}
          <Link
            href="/dashboard"
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-bold text-white hover:bg-[#1a56c9]"
          >
            Go to my dashboard <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
