import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  FileText,
  Link2,
  Sparkles,
  Zap,
} from "lucide-react";
import { ProductExplainerVideo } from "@/components/marketing/product-explainer-video";
import { StartWithWebsite } from "@/components/marketing/start-with-website";

export const dynamic = "force-dynamic";

const PANEL = "rounded-2xl border border-sky-400/30 bg-[#0b1f3f]/70 p-5 sm:p-6";
const INNER = "rounded-xl border border-sky-400/25 bg-[#071833]/80";

function StepBadge({ number }: { number: string }) {
  return (
    <span className="absolute -top-6 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-2 border-sky-400 bg-[#0d47c9] text-base font-bold text-white shadow-[0_0_24px_rgba(56,132,255,0.6)]">
      {number}
    </span>
  );
}

const SAMPLE_MATCHES = [
  { name: "Growth grant", time: "~15 min", forms: "2 forms" },
  { name: "Digital grant", time: "~20 min", forms: "3 forms" },
  { name: "Local grant", time: "~25 min", forms: "4 forms" },
];

export default async function LandingPage() {
  // Cosmetic CTA selection only. Protected destinations still verify the session.
  const cookieStore = await cookies();
  const isSignedIn = cookieStore.getAll().some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#030b1c] text-white">
      <div className="bg-[radial-gradient(ellipse_at_top_right,rgba(27,107,255,0.22),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.10),transparent_50%)]">
        <header className="mx-auto flex max-w-[1240px] items-center justify-between gap-3 px-4 py-5 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="GrantsCopilot home">
            <Image src="/logogc.png" alt="" width={72} height={72} className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain p-0.5 sm:h-11 sm:w-11" priority />
            <span className="truncate text-xl font-bold tracking-tight sm:text-2xl">
              Grants<span className="text-[#4d94ff]">Copilot</span>
            </span>
          </Link>
          <nav className="flex shrink-0 items-center gap-4 text-sm font-semibold sm:gap-8 sm:text-base">
            <a href="#how-it-works" className="hidden text-white/90 hover:text-white sm:inline">
              How it works
            </a>
            <Link href={isSignedIn ? "/dashboard" : "/sign-in"} className="rounded-lg border border-white/25 px-4 py-2 text-white hover:bg-white/10">
              {isSignedIn ? "Dashboard" : "Log in"}
            </Link>
          </nav>
        </header>

        <main>
          {/* The main value, first: one box, one button. */}
          <section className="mx-auto grid max-w-[1240px] items-center gap-8 px-4 pb-14 pt-6 sm:px-6 sm:pb-20 sm:pt-12 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-12 lg:px-8">
            <div>
              <h1 className="text-[clamp(2.75rem,9vw,5rem)] font-bold leading-[1.02] tracking-tight">Short on time?</h1>
              <p className="mt-4 max-w-xl text-[clamp(1.35rem,4.2vw,2.25rem)] font-semibold leading-snug text-sky-100">
                Match against <span className="text-[#3b9dff]">over 4,000</span> funding options in one click.
              </p>
            </div>
            <StartWithWebsite isSignedIn={isSignedIn} />
          </section>

          <section id="how-it-works" className="mx-auto max-w-[1240px] px-4 pb-16 sm:px-6 lg:px-8" aria-labelledby="how-title">
            <h2 id="how-title" className="mx-auto max-w-3xl text-center text-[clamp(1.75rem,5vw,3rem)] font-bold leading-tight tracking-tight">
              From funding to application in just <span className="text-[#22d3c5]">30 mins</span> of your time
            </h2>

            <ol className="mt-14 grid gap-12 lg:grid-cols-3 lg:gap-6">
              <li className={`relative ${PANEL} pt-9`}>
                <StepBadge number="01" />
                <h3 className="text-lg font-bold uppercase tracking-wide">Match in one click</h3>
                <p className="mt-1 text-base text-sky-200">Over 4,000 funding options.</p>
                <div className={`mt-5 p-4 ${INNER}`}>
                  <p className="text-sm font-semibold">Website</p>
                  <p className="mt-1.5 flex items-center gap-2 rounded-lg border border-sky-400/30 px-3 py-2 text-sm text-slate-200">
                    <Link2 className="h-4 w-4 text-sky-300" aria-hidden="true" /> https://yourbusiness.co.uk
                  </p>
                  <p className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-[#1b6bff] px-3 py-2.5 text-sm font-bold">
                    <Sparkles className="h-4 w-4" aria-hidden="true" /> Generate DNA
                  </p>
                </div>
                <ArrowDown className="mx-auto mt-4 h-5 w-5 text-sky-300" aria-hidden="true" />
                <p className="mt-3 flex items-center justify-center gap-2 text-base font-bold">
                  <Sparkles className="h-5 w-5 text-[#22d3c5]" aria-hidden="true" /> Business profile ready
                </p>
                <p className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-lg border border-[#22d3c5]/70 px-5 py-2 text-sm font-semibold">
                  <Zap className="h-4 w-4 text-[#22d3c5]" aria-hidden="true" /> One-click onboarding
                </p>
              </li>

              <li className={`relative ${PANEL} pt-9`}>
                <StepBadge number="02" />
                <h3 className="text-lg font-bold uppercase tracking-wide">Choose your quickest</h3>
                <p className="mt-1 text-base text-sky-200">Your 3 quickest matches.</p>
                <div className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">
                  <span className="inline-flex items-center gap-2 rounded-lg border border-[#22d3c5]/80 px-3 py-1.5">
                    Quickest <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="rounded-lg border border-sky-400/30 px-3 py-1.5 text-slate-200">Best fit</span>
                  <span className="rounded-lg border border-sky-400/30 px-3 py-1.5 text-slate-200">Local</span>
                </div>
                <p className="mt-3 text-xs text-slate-300">Sample matches</p>
                <ul className="mt-1.5 space-y-2">
                  {SAMPLE_MATCHES.map((match) => (
                    <li key={match.name} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm ${INNER}`}>
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <FileText className="h-4 w-4 text-sky-300" aria-hidden="true" /> {match.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <Clock className="h-4 w-4 text-sky-300" aria-hidden="true" /> {match.time}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <FileText className="h-4 w-4 text-sky-300" aria-hidden="true" /> {match.forms}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-center text-sm font-semibold text-[#22d3c5] underline underline-offset-4">Show more matches</p>
              </li>

              <li className={`relative ${PANEL} pt-9`}>
                <StepBadge number="03" />
                <h3 className="text-lg font-bold uppercase tracking-wide">Complete your application</h3>
                <p className="mt-1 text-base text-sky-200">AI fills your forms. Review and submit.</p>
                <p className="mt-5 flex items-center justify-center gap-2 rounded-lg bg-[#1b6bff] px-3 py-2.5 text-sm font-bold">
                  <FileText className="h-4 w-4" aria-hidden="true" /> Complete application
                </p>
                <div className={`mt-3 space-y-2 p-3 ${INNER}`}>
                  {["Business name", "Business description", "Project details"].map((field) => (
                    <p key={field} className="flex items-center gap-2 text-sm">
                      <Sparkles className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                      <span className="flex-1 rounded-md border border-sky-400/25 px-2.5 py-1.5 text-slate-200">{field}</span>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22d3c5]" aria-hidden="true" />
                    </p>
                  ))}
                  <p className="mx-auto mt-1 flex w-fit items-center gap-2 rounded-lg border border-white/40 px-6 py-1.5 text-sm font-semibold">
                    <Eye className="h-4 w-4" aria-hidden="true" /> Review
                  </p>
                </div>
                <p className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-lg border border-[#22d3c5]/70 bg-[#22d3c5]/10 px-5 py-2 text-sm font-bold text-[#22d3c5]">
                  <Clock className="h-4 w-4" aria-hidden="true" /> Aim: under 30 min
                </p>
                <p className="mt-2 text-center text-xs text-slate-300">For supported applications</p>
              </li>
            </ol>

            <div className="mt-12 flex justify-center">
              <Link
                href={isSignedIn ? "/dashboard" : "/sign-up"}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1b6bff] px-7 py-3.5 text-base font-bold shadow-[0_10px_30px_rgba(27,107,255,0.45)] hover:bg-[#3b82ff]"
              >
                {isSignedIn ? "Open your dashboard" : "Find my funding"} <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </section>

          <section className="mx-auto max-w-[1000px] px-4 pb-20 sm:px-6 lg:px-8" aria-labelledby="see-it-title">
            <h2 id="see-it-title" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
              See it in two minutes
            </h2>
            <div className="mt-6 overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0b1f3f]/70 p-2 sm:p-3">
              <ProductExplainerVideo />
            </div>
          </section>
        </main>
      </div>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 py-8 text-sm font-medium text-slate-300 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <p>© 2026 GrantsCopilot. Funding intelligence for founders and SMEs.</p>
          <div className="flex flex-wrap gap-4">
            <Link href="/how-it-works" className="hover:text-white">How it works</Link>
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
            <Link href="/refund" className="hover:text-white">Refund policy</Link>
            <Link href={isSignedIn ? "/dashboard" : "/sign-in"} className="hover:text-white">
              {isSignedIn ? "Dashboard" : "Log in"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
