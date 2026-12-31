import { CalendarDays } from "lucide-react";
import { regionLabel, specialismLabel, type AdviserCard as Card } from "@/lib/adviser-specialisms";
import { bookingActionLabel, bookingLinkOrNull } from "@/lib/booking-links";

/** One approved adviser: logo, name, how they help, grant areas and regions. */
export function AdviserCard({ adviser, highlight = [], compact = false, action }: { adviser: Card; highlight?: readonly string[]; compact?: boolean; action?: React.ReactNode }) {
  const booking = bookingLinkOrNull(adviser.bookingUrl);
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm">
      <div className="flex min-w-0 items-center gap-3">
        {adviser.logoUrl ? (
          // The adviser's own uploaded logo, from storage: plain <img> so any host and SVG work.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={adviser.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg border bg-white object-contain p-1" />
        ) : (
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-lg font-black text-blue-700">
            {adviser.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="break-words font-bold text-[#071a3a]">{adviser.name}</h3>
          <p className="text-xs text-muted-foreground">{adviser.regions.map(regionLabel).join(" · ")}</p>
        </div>
      </div>
      <p className={`whitespace-pre-line text-sm text-[#243a5a] ${compact ? "line-clamp-3" : ""}`}>{adviser.bio}</p>
      <ul className="flex flex-wrap gap-1.5" aria-label="Grant areas">
        {adviser.specialisms.map((s) => (
          <li key={s} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${highlight.includes(s) ? "bg-blue-600 text-white" : "bg-slate-100 text-[#243a5a]"}`}>
            {specialismLabel(s)}
          </li>
        ))}
      </ul>
      {(action || booking) && (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {action}
          {booking && (
            <a
              href={booking.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-blue-200 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              {bookingActionLabel(booking)}
              <span className="sr-only">with {adviser.name} on {booking.name} (opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </article>
  );
}
