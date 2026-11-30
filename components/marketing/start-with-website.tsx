"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Link2, Sparkles } from "lucide-react";

const LOCATIONS = ["United Kingdom", "Ireland", "European Union", "United States", "Canada", "Australia", "Nigeria", "Other"];

/**
 * The landing page's one action: type a website, pick a location, generate the Business DNA.
 * The website is kept in the browser and picked up by the profile form after sign-up.
 */
export function StartWithWebsite({ isSignedIn }: { isSignedIn: boolean }) {
  const router = useRouter();
  const [website, setWebsite] = useState("");
  const [location, setLocation] = useState("United Kingdom");
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const raw = website.trim();
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let valid = false;
    try {
      valid = /\.[a-z]{2,}$/i.test(new URL(withProtocol).hostname);
    } catch {
      valid = false;
    }
    if (!raw || !valid) {
      setError("Enter your business website, for example yourbusiness.co.uk");
      return;
    }
    try {
      window.localStorage.setItem("grantscopilot.start", JSON.stringify({ website: withProtocol, location }));
    } catch {
      // Browser storage is optional: the user can type the website again in their profile.
    }
    router.push(isSignedIn ? "/profile" : "/sign-up");
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-sky-400/40 bg-[#0b1f3f]/80 p-5 shadow-[0_0_60px_rgba(56,132,255,0.18)] backdrop-blur sm:p-7">
      <h2 className="text-2xl font-bold tracking-tight text-white sm:text-[28px]">Start with your website</h2>

      <label htmlFor="start-website" className="mt-5 block text-sm font-semibold text-white">
        Website
      </label>
      <div className="relative mt-1.5">
        <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-300" aria-hidden="true" />
        <input
          id="start-website"
          name="website"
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
          aria-describedby={error ? "start-website-error" : undefined}
          className="h-12 w-full rounded-lg border border-sky-400/50 bg-[#071833] pl-10 pr-3 text-base text-white placeholder:text-slate-400 focus:border-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
        />
      </div>
      {error && (
        <p id="start-website-error" role="alert" className="mt-1.5 text-sm font-medium text-amber-300">
          {error}
        </p>
      )}

      <label htmlFor="start-location" className="mt-4 block text-sm font-semibold text-white">
        Location
      </label>
      <div className="relative mt-1.5">
        <select
          id="start-location"
          name="location"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          className="h-12 w-full appearance-none rounded-lg border border-sky-400/50 bg-[#071833] px-3.5 pr-10 text-base text-white focus:border-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
        >
          {LOCATIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white" aria-hidden="true" />
      </div>

      <button
        type="submit"
        className="mt-5 inline-flex h-13 w-full items-center justify-center gap-2 rounded-lg bg-[#1b6bff] px-5 py-3.5 text-base font-bold text-white shadow-[0_10px_30px_rgba(27,107,255,0.45)] transition hover:bg-[#3b82ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
      >
        <Sparkles className="h-5 w-5" aria-hidden="true" />
        Generate DNA
      </button>
    </form>
  );
}
