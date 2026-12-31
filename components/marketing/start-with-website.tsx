"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Link2, Sparkles } from "lucide-react";

const LOCATIONS = ["United Kingdom", "Ireland", "European Union", "United States", "Canada", "Australia", "Nigeria", "Other"];

/**
 * The landing page's one action: type a website, pick a location, generate the Business DNA.
 * The website is kept in the browser and picked up by the profile form after sign-up.
 * flow "one-and-done" (Short on time) saves the Business DNA straight after sign-up and prepares
 * the top applications in the background.
 */
export function StartWithWebsite({ isSignedIn, flow }: { isSignedIn: boolean; flow?: "one-and-done" }) {
  // Light styling to sit on the white landing page.
  const field =
    "h-12 w-full rounded-lg border border-[#c9d8ef] bg-white text-base text-[#071a3a] placeholder:text-slate-400 focus:border-[#2167e8] focus:outline-none focus:ring-2 focus:ring-[#2167e8]/25";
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
      window.localStorage.setItem("grantscopilot.start", JSON.stringify({ website: withProtocol, location, ...(flow ? { flow } : {}) }));
    } catch {
      // Browser storage is optional: the user can type the website again in their profile.
    }
    // Signed-in users go straight into the wizard; visitors see their matches first and sign up after.
    router.push(isSignedIn ? "/onboarding" : "/find-funding");
  }

  return (
    <form onSubmit={submit} noValidate className="w-full rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-[0_18px_50px_rgba(7,26,58,0.10)] sm:p-6">
      <h3 className="text-xl font-black tracking-tight text-[#071a3a]">Start with your website</h3>

      <label htmlFor="start-website" className="mt-4 block text-sm font-bold text-[#071a3a]">
        Website
      </label>
      <div className="relative mt-1.5">
        <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2167e8]" aria-hidden="true" />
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
          className={`${field} pl-10 pr-3`}
        />
      </div>
      {error && (
        <p id="start-website-error" role="alert" className="mt-1.5 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}

      <label htmlFor="start-location" className="mt-4 block text-sm font-bold text-[#071a3a]">
        Location
      </label>
      <div className="relative mt-1.5">
        <select
          id="start-location"
          name="location"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          className={`${field} appearance-none px-3.5 pr-10`}
        >
          {LOCATIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#51627d]" aria-hidden="true" />
      </div>

      <button
        type="submit"
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2167e8] px-5 text-sm font-black text-white transition hover:bg-[#1a56c9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8]"
      >
        <Sparkles className="h-5 w-5" aria-hidden="true" />
        Generate DNA
      </button>
    </form>
  );
}
