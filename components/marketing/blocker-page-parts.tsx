import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { bookingLinkOrNull } from "@/lib/booking-links";
import type { LucideIcon } from "lucide-react";
import type { BlockerCounts } from "@/lib/blocker-counts";

/** Pieces shared by the blocker landing pages (complexity, risk, time). */

export const formatCount = (value: number) => value.toLocaleString("en-GB");

export function ProofTiles({ items, label }: { items: Array<{ icon: LucideIcon; figure: string; label: string; note: string }>; label: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={label} className="mx-auto max-w-[1480px] px-4 sm:px-6 lg:px-10">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <li key={item.label} className="flex gap-3 rounded-2xl border border-[#d8e2f2] bg-white p-4 shadow-sm">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#2167e8]">
              <item.icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-3xl font-black leading-tight tracking-tight text-[#2167e8]">{item.figure}</span>
              <span className="block font-bold">{item.label}</span>
              <span className="block text-sm text-slate-600">{item.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function JourneySteps({ heading, steps }: { heading: ReactNode; steps: Array<{ title: string; body: string }> }) {
  return (
    <section aria-labelledby="journey" className="mx-auto mt-14 max-w-[1480px] px-4 sm:px-6 lg:px-10">
      <h2 id="journey" className="text-center text-3xl font-black tracking-tight sm:text-4xl">
        {heading}
      </h2>
      <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-5">
        {steps.map((item, index) => (
          <li key={item.title} className="relative rounded-2xl border border-[#d8e2f2] bg-white px-5 pb-6 pt-10 text-center shadow-sm">
            <span className="absolute -top-6 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-4 border-white bg-[#2167e8] text-base font-black text-white shadow-[0_10px_22px_rgba(33,103,232,0.35)]">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="text-lg font-black uppercase tracking-tight">{item.title}</h3>
            <p className="mt-2 text-sm text-slate-600">{item.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HowWeCount({ counts, children }: { counts: BlockerCounts; children: ReactNode }) {
  return (
    <section className="mx-auto mt-10 max-w-[1480px] px-4 sm:px-6 lg:px-10">
      <details className="rounded-xl border border-[#d8e2f2] bg-white p-4 text-sm text-slate-700">
        <summary className="cursor-pointer font-bold text-[#071a3a]">How we count these</summary>
        <p className="mt-2">
          Counted on {new Date(counts.countedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} from{" "}
          {formatCount(counts.total)} open UK funding options with a live application route, each programme counted once. For{" "}
          {formatCount(counts.readFromFunderPage)} of them we&apos;ve read the funder&apos;s own page, and its stated terms decide. {children} A count is a
          guide to what&apos;s open to you, not a promise of eligibility; the funder always decides.
        </p>
      </details>
    </section>
  );
}

export function PageHero({ title, lead, intro, children, aside }: { title: string; lead: ReactNode; intro: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="mx-auto grid max-w-[1480px] gap-8 px-4 pb-10 pt-2 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:px-10 lg:pt-6">
      <div className="min-w-0">
        <h1 className="text-[40px] font-black leading-[1.02] tracking-tight sm:text-[56px] lg:text-[64px]">{title}</h1>
        <p className="mt-4 text-xl font-black tracking-tight sm:text-2xl">{lead}</p>
        <p className="mt-2 max-w-xl text-base text-[#2f4a72]">{intro}</p>
        {children && <div className="mt-6">{children}</div>}
      </div>
      {aside && <div className="min-w-0">{aside}</div>}
    </section>
  );
}

export type MiniProof = { icon: LucideIcon; figure: string; label: string; note?: string; href?: string };

/**
 * The right-hand side of a blocker page: the GrantsCopilot card with small proof tiles under it.
 * On phones the card is hidden and only the tiles show, under the form.
 */
export function ProofAside({ tiles, label, cardLink }: { tiles: MiniProof[]; label: string; cardLink?: { href: string; text: string } }) {
  return (
    <div className="space-y-3 lg:sticky lg:top-6">
      <div className="hidden flex-col items-center rounded-3xl border border-[#d8e2f2] bg-white p-8 shadow-[0_20px_45px_rgba(7,26,58,0.06)] lg:flex">
        <Image src="/logogc.png" alt="" width={740} height={699} className="h-auto w-full max-w-[320px] object-contain" priority />
        <p className="mt-3 text-center text-lg font-bold">
          Find it. Fill it. Fund it. <span className="text-[#20a66b]">On autopilot.</span>
        </p>
        {cardLink && (
          <Link href={cardLink.href} className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#d8e2f2] px-5 py-2 text-sm font-bold hover:border-[#9db8e8]">
            {cardLink.text} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {tiles.length > 0 && (
        <ul aria-label={label} className="grid grid-cols-2 gap-3">
          {tiles.map((tile) => {
            const body = (
              <>
                <span className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf1ff] text-[#2167e8]">
                    <tile.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="text-2xl font-black leading-none tracking-tight text-[#2167e8]">{tile.figure}</span>
                </span>
                <span className="mt-2 block text-sm font-bold leading-snug">{tile.label}</span>
                {tile.note && <span className="mt-0.5 block text-xs text-slate-600">{tile.note}</span>}
              </>
            );
            const box = "block h-full rounded-2xl border border-[#d8e2f2] bg-white p-3.5 shadow-sm";
            return (
              <li key={tile.label}>
                {tile.href ? (
                  <a href={tile.href} className={`${box} transition-colors hover:border-[#9db8e8]`}>
                    {body}
                  </a>
                ) : (
                  <div className={box}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * GrantsCopilot's own booking or meeting link (Calendly, Google Calendar, Microsoft Bookings, Teams, Zoom…),
 * from NEXT_PUBLIC_BOOKING_URL. Empty when unset or not an accepted link; the risk page then shows its call form.
 */
export const BOOKING_URL = bookingLinkOrNull(process.env.NEXT_PUBLIC_BOOKING_URL)?.url ?? "";
export const BOOK_CALL_HREF = BOOKING_URL || "/reduce-risk#book-call";
