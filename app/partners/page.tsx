import type { Metadata } from "next";
import { Building2, Handshake, Rocket, Users } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { EnquiryForm } from "@/components/marketing/enquiry-form";

export const metadata: Metadata = {
  title: "Partner with GrantsCopilot: advisers, incubators and affiliates",
  description:
    "Refer the businesses you support to GrantsCopilot. For business advisers, accountants, incubators, accelerators, growth hubs and affiliates, with a commission arrangement.",
  alternates: { canonical: "/partners" },
  openGraph: {
    title: "Partner with GrantsCopilot",
    description: "Help the businesses you support find and apply for funding, with a commission arrangement.",
    images: ["/grantscopilot-social-preview.png"],
  },
};

const WHO = [
  { icon: Users, title: "Business advisers and accountants", body: "Give clients a clear funding plan without researching every scheme yourself." },
  { icon: Rocket, title: "Incubators and accelerators", body: "Help every company in your cohort find funding that fits its stage." },
  { icon: Building2, title: "Growth hubs and business networks", body: "Point members to funding matched to their situation, including complex cases." },
  { icon: Handshake, title: "Affiliates and referrers", body: "Recommend GrantsCopilot to your audience and share in what you bring in." },
];

export default function PartnersPage() {
  return (
    <MarketingShell>
      <section className="mx-auto max-w-[1480px] px-4 pt-2 sm:px-6 lg:px-10 lg:pt-6">
        <h1 className="max-w-4xl text-[36px] font-black leading-[1.05] tracking-tight sm:text-[52px]">
          Partner with GrantsCopilot
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-[#2f4a72]">
          Refer the businesses you support. They get funding matched to their circumstances and forms filled in for them; you get a commission
          arrangement agreed with you.
        </p>
      </section>

      <section aria-labelledby="who" className="mx-auto mt-10 max-w-[1480px] px-4 sm:px-6 lg:px-10">
        <h2 id="who" className="text-2xl font-black tracking-tight">Who we work with</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {WHO.map((item) => (
            <li key={item.title} className="rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm">
              <item.icon className="h-6 w-6 text-[#2167e8]" aria-hidden="true" />
              <h3 className="mt-3 font-black">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how" className="mx-auto mt-12 max-w-[1480px] px-4 sm:px-6 lg:px-10">
        <h2 id="how" className="text-2xl font-black tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            { title: "Tell us about you", body: "Send the form below. We'll arrange a short call to understand your clients." },
            { title: "Agree the arrangement", body: "We agree a commission arrangement that suits how you work, in writing." },
            { title: "Refer businesses", body: "Send businesses to the page that fits their blocker: time, complexity or risk." },
          ].map((item, index) => (
            <li key={item.title} className="rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2167e8] text-sm font-black text-white">{index + 1}</span>
              <h3 className="mt-3 font-black">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{item.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="enquire" className="mx-auto mt-12 grid max-w-[1480px] gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:px-10">
        <div>
          <h2 id="enquire" className="text-2xl font-black tracking-tight sm:text-3xl">Become a partner</h2>
          <p className="mt-2 text-slate-700">Tell us a little about you and the businesses you support. We reply within two working days.</p>
        </div>
        <EnquiryForm kind="partner" />
      </section>
    </MarketingShell>
  );
}
