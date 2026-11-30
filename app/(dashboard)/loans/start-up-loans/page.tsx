import { LoanPlanningResources } from "@/components/loans/loan-planning-resources";
import { StartUpLoanIntake } from "@/components/loans/start-up-loan-intake";
import Link from "next/link";
import { START_UP_LOANS, LOAN_DOCUMENTS } from "@/lib/start-up-loans-preparation";

export default function StartUpLoansPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:space-y-5">
      <header className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-[#071a3a]">Start Up Loans</h1>
            <p className="mt-1 text-muted-foreground">A government-backed personal loan for starting or growing a business. Open all year.</p>
          </div>
          <a
            href={START_UP_LOANS.apply}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Open the official form ↗
          </a>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: "Amount", value: "£500 to £25,000" },
            { label: "Interest", value: "7.5% fixed" },
            { label: "Repay over", value: "1 to 5 years" },
          ].map((fact) => (
            <div key={fact.label} className="min-w-0 rounded-xl bg-[#f4f8ff] p-3">
              <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
              <dd className="text-base font-bold leading-tight text-[#071a3a] sm:text-lg">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Unsecured, with personal responsibility to repay. Applying is free; you submit on the lender&apos;s own portal. Guidance checked {START_UP_LOANS.checkedAt}.
        </p>
      </header>

      <section id="create-loan-documents" className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold tracking-tight text-[#071a3a]">Create your documents</h2>
        <p className="mt-1 text-sm text-muted-foreground">Save your details below first, then pick a document to draft from your Business DNA.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 sm:gap-3">
          {Object.entries(LOAN_DOCUMENTS).map(([key, item]) => (
            <Link
              key={key}
              href={`/grant-assistant?scheme=start-up-loans&loanDocument=${key}`}
              className="flex items-center justify-between gap-3 rounded-xl bg-blue-600 px-4 py-4 text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
            >
              <span className="text-base font-bold">{item.title.replace("Start Up Loans — ", "")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a className="font-medium text-blue-700 hover:underline" href={START_UP_LOANS.templates} target="_blank" rel="noopener noreferrer">Official templates ↗</a>
          <a className="font-medium text-blue-700 hover:underline" href={START_UP_LOANS.documents} target="_blank" rel="noopener noreferrer">Evidence needed ↗</a>
          <a className="font-medium text-blue-700 hover:underline" href={START_UP_LOANS.terms} target="_blank" rel="noopener noreferrer">Loan terms ↗</a>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Drafts help you prepare. The lender also asks for three months of personal bank statements and may ask for more.</p>
      </section>
      <StartUpLoanIntake />
      <LoanPlanningResources />
      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Who can apply?</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Individuals aged 18 or over, resident in the UK with the right to work here.</li>
          <li>A UK business starting up or trading for up to 60 months; check boundary cases with the lender.</li>
          <li>Unable to secure finance elsewhere, with an eligible business activity and loan purpose.</li>
          <li>Personal credit checks, ability to repay, and a viable business plan and forecast are assessed by the lender.</li>
        </ul>
        <p>Examples of excluded uses include debt repayment and education or training programmes. Some sectors are excluded; the full official list controls eligibility.</p>
        <a className="text-primary underline" href={START_UP_LOANS.eligibility} target="_blank" rel="noopener noreferrer">Read full eligibility and exclusions ↗</a>
      </section>

    </div>
  );
}
