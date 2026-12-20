import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { formatCount as n } from "@/components/marketing/blocker-page-parts";
import { getBlockerCounts } from "@/lib/blocker-counts";

export const metadata: Metadata = {
  title: "GrantsCopilot compared: time, risk and complexity | GrantsCopilot",
  description:
    "How GrantsCopilot compares with searching yourself, hiring a bid writer, and taking a bank loan or broker route, on time, risk, complexity and cost.",
  alternates: { canonical: "/alternatives" },
  openGraph: {
    title: "GrantsCopilot compared with the alternatives",
    description: "Time, risk, complexity and cost, side by side.",
    images: ["/grantscopilot-social-preview.png"],
  },
};

export const revalidate = 86400;

type Rating = "good" | "mixed" | "poor";
type Row = { name: string; highlight?: boolean; cells: Record<"time" | "risk" | "complexity" | "cost", { rating: Rating; text: string }> };

const COLUMNS = [
  { key: "time", label: "Time", question: "How much of your time does it take?" },
  { key: "risk", label: "Risk", question: "What are you putting on the line?" },
  { key: "complexity", label: "Complexity", question: "How hard is it to find what fits?" },
  { key: "cost", label: "Cost", question: "What do you pay?" },
] as const;

const RATING_STYLE: Record<Rating, { label: string; className: string }> = {
  good: { label: "Strong", className: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  mixed: { label: "Mixed", className: "bg-amber-50 text-amber-900 border-amber-200" },
  poor: { label: "Weak", className: "bg-rose-50 text-rose-800 border-rose-200" },
};

function rows(openCount: string): Row[] {
  return [
    {
      name: "GrantsCopilot",
      highlight: true,
      cells: {
        time: { rating: "good", text: "Matched every day; forms filled in from your Business DNA. You review and send." },
        risk: { rating: "good", text: "No-guarantee and government-backed options shown first. Nothing is sent without your say." },
        complexity: { rating: "good", text: `Checks ${openCount} open UK options against your circumstances, with a checklist for each.` },
        cost: { rating: "good", text: "Free to start. Paid plans from £9.99 a month. No share of your award." },
      },
    },
    {
      name: "Searching and applying yourself",
      cells: {
        time: { rating: "poor", text: "Hours of searching funder sites, then every form written from scratch." },
        risk: { rating: "mixed", text: "Easy to miss terms such as match funding or a personal guarantee in the small print." },
        complexity: { rating: "poor", text: "Rules are spread across hundreds of pages, each worded differently." },
        cost: { rating: "good", text: "No fee, but your time is the cost." },
      },
    },
    {
      name: "Grant consultant or bid writer",
      cells: {
        time: { rating: "good", text: "They write it, but you still brief them and gather the evidence." },
        risk: { rating: "mixed", text: "Usually no personal risk, but you pay whether or not you win, unless it's success-only." },
        complexity: { rating: "good", text: "Experienced help, often focused on the schemes they know best." },
        cost: { rating: "poor", text: "A day rate, a fixed fee or a share of the award." },
      },
    },
    {
      name: "Bank loan or finance broker",
      cells: {
        time: { rating: "mixed", text: "Applications can be quick, but credit checks and underwriting take time." },
        risk: { rating: "poor", text: "Repayable with interest; often a credit check, security or a personal guarantee." },
        complexity: { rating: "mixed", text: "Simple to ask, harder with poor credit or a young company." },
        cost: { rating: "poor", text: "Interest and fees; brokers may also charge a fee." },
      },
    },
  ];
}

export default async function AlternativesPage() {
  const counts = await getBlockerCounts().catch(() => null);
  const openCount = counts ? n(counts.total) : "hundreds of";
  const table = rows(openCount);

  return (
    <MarketingShell>
      <section className="mx-auto max-w-[1480px] px-4 pt-2 sm:px-6 lg:px-10 lg:pt-6">
        <h1 className="max-w-4xl text-[36px] font-black leading-[1.05] tracking-tight sm:text-[52px]">
          GrantsCopilot compared: <span className="text-[#20a66b]">time, risk and complexity</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base text-[#2f4a72]">
          The main ways a UK business looks for funding, side by side. Pick the column that matters most to you.
        </p>
      </section>

      {/* Phones: one card per route. */}
      <section aria-label="Comparison" className="mx-auto mt-8 max-w-[1480px] space-y-4 px-4 sm:px-6 lg:hidden">
        {table.map((row) => (
          <div key={row.name} className={`rounded-2xl border bg-white p-4 shadow-sm ${row.highlight ? "border-[#2167e8] ring-2 ring-[#2167e8]/20" : "border-[#d8e2f2]"}`}>
            <h2 className="text-lg font-black">{row.name}</h2>
            <dl className="mt-3 space-y-3">
              {COLUMNS.map((column) => (
                <div key={column.key}>
                  <dt className="flex items-center gap-2 text-sm font-bold">
                    {column.label}
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${RATING_STYLE[row.cells[column.key].rating].className}`}>
                      {RATING_STYLE[row.cells[column.key].rating].label}
                    </span>
                  </dt>
                  <dd className="mt-0.5 text-sm text-slate-700">{row.cells[column.key].text}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      {/* Desktop: one matrix. */}
      <section aria-label="Comparison" className="mx-auto mt-8 hidden max-w-[1480px] px-10 lg:block">
        <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-2xl border border-[#d8e2f2] bg-white text-left shadow-sm">
          <caption className="sr-only">GrantsCopilot compared with other ways of finding funding</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[19%] border-b border-[#d8e2f2] bg-[#f5f8fe] p-4 text-sm font-bold text-slate-600">Route</th>
              {COLUMNS.map((column) => (
                <th key={column.key} scope="col" className="border-b border-[#d8e2f2] bg-[#f5f8fe] p-4">
                  <span className="block text-lg font-black">{column.label}</span>
                  <span className="block text-xs font-semibold text-slate-500">{column.question}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.map((row) => (
              <tr key={row.name} className={row.highlight ? "bg-[#eef4ff]" : undefined}>
                <th scope="row" className="border-b border-[#eef2f9] p-4 align-top text-base font-black">
                  {row.name}
                </th>
                {COLUMNS.map((column) => (
                  <td key={column.key} className="border-b border-[#eef2f9] p-4 align-top text-sm text-slate-700">
                    <span className={`mb-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${RATING_STYLE[row.cells[column.key].rating].className}`}>
                      {row.cells[column.key].rating === "good" && <Check className="h-3 w-3" aria-hidden="true" />}
                      {RATING_STYLE[row.cells[column.key].rating].label}
                    </span>
                    <span className="block">{row.cells[column.key].text}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mx-auto mt-10 max-w-[1480px] px-4 sm:px-6 lg:px-10">
        <h2 className="text-2xl font-black tracking-tight">Start from what&apos;s holding you back</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            { href: "/save-time", title: "Short on time", body: "Matched daily, forms filled in for you." },
            { href: "/navigate-complexity", title: "A complex situation", body: "Poor credit, company age, no match funding." },
            { href: "/reduce-risk", title: "Worried about risk", body: "No personal guarantee, government-backed, 1:1 adviser." },
          ].map((item) => (
            <Link key={item.href} href={item.href} className="group rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm transition-colors hover:border-[#9db8e8]">
              <span className="flex items-center justify-between font-black">
                {item.title}
                <ArrowRight className="h-4 w-4 text-[#2167e8] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
              <span className="mt-1 block text-sm text-slate-600">{item.body}</span>
            </Link>
          ))}
        </div>
        <p className="mt-6 text-xs text-slate-500">
          A general comparison of each route, not advice for your business. Consultant and lender terms vary; check them with the provider.
        </p>
      </section>
    </MarketingShell>
  );
}
