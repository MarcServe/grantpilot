import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin-auth";
import { loadCallNotifySetting, loadSiteBookingSetting } from "@/lib/site-settings";
import { SiteBookingLinkForm } from "@/components/admin/site-booking-link-form";
import { CallNotifyForm } from "@/components/admin/call-notify-form";

export const dynamic = "force-dynamic";

/** Settings for GrantsCopilot as a whole. */
export default async function SiteSettingsPage() {
  if (!(await isAdmin())) redirect("/dashboard");
  const [booking, notify] = await Promise.all([loadSiteBookingSetting(), loadCallNotifySetting().catch(() => "")]);

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <Link href="/admin" className="text-primary underline">← Admin</Link>
      <h1 className="text-2xl font-bold">Site settings</h1>

      <section className="space-y-3 rounded-xl border bg-white p-5">
        <h2 className="text-lg font-bold">Book a call</h2>
        <p className="text-sm text-muted-foreground">
          GrantsCopilot&apos;s own link, for the site as a whole: the &ldquo;Book a free 1:1 call&rdquo; form on the Reduce risk page and the Help desk tile on
          Complex funding. Visitors enter their website, then this link opens. Advisers set their own link in their adviser listing; it shows only on their
          listing.
        </p>
        {!booking.supported ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm">Run migration 087 to save the link here.</p>
        ) : (
          <SiteBookingLinkForm initial={booking.value} />
        )}
        {!booking.value && (
          <p className="text-xs text-muted-foreground">
            {booking.envFallback
              ? `Nothing saved here, so the site uses NEXT_PUBLIC_BOOKING_URL: ${booking.envFallback}`
              : "Nothing set yet, so Book a call shows the call request form (name and email)."}
          </p>
        )}
        {booking.updatedAt && <p className="text-xs text-muted-foreground">Last changed {new Date(booking.updatedAt).toLocaleString("en-GB")}</p>}
      </section>

      {booking.supported && (
        <section className="space-y-3 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-bold">Book a call heads-ups</h2>
          <p className="text-sm text-muted-foreground">
            When a visitor presses &ldquo;Book my call&rdquo;, the team address ({process.env.ENQUIRY_EMAIL ?? "contact@bizboosters.co.uk"}) gets an email with their website before
            the booking page opens. Add the default adviser here so they get it too. The booking itself arrives from the booking tool.
          </p>
          <CallNotifyForm initial={notify} />
        </section>
      )}
    </main>
  );
}
