import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/** Header and footer for the public "blocker" landing pages. Matches the home page's header. */
export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f5f8fe] text-[#071a3a]">
      <header className="mx-auto flex max-w-[1480px] items-center justify-between gap-2 px-4 py-4 min-[400px]:gap-3 sm:px-6 sm:py-6 lg:px-10">
        <Link href="/" className="flex min-w-0 items-center gap-1.5 min-[400px]:gap-2 sm:gap-3" aria-label="GrantsCopilot home">
          <Image src="/logogc.png" alt="" width={88} height={88} className="h-9 w-9 shrink-0 object-contain min-[400px]:h-11 min-[400px]:w-11 sm:h-14 sm:w-14" priority />
          <span className="truncate text-[17px] font-black tracking-tight min-[360px]:text-[19px] min-[400px]:text-[22px] sm:text-[28px]">
            Grants<span className="text-[#2468e8]">Copilot</span>
          </span>
        </Link>
        <div className="flex items-center gap-2 min-[430px]:gap-4">
          <Link
            href="/sign-in"
            className="inline-flex h-10 shrink-0 items-center rounded-lg px-1.5 text-[13px] font-bold text-[#071a3a] hover:bg-[#eef3fc] min-[400px]:px-2 min-[430px]:h-11 min-[430px]:text-[14px] sm:h-auto sm:px-0 sm:text-[15px] sm:hover:bg-transparent sm:hover:underline"
          >
            Log in
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex h-10 shrink-0 items-center rounded-lg bg-[#2167e8] px-3 text-[13px] font-bold text-white shadow-[0_12px_24px_rgba(33,103,232,0.25)] transition hover:bg-[#1858cf] min-[430px]:h-11 min-[430px]:px-4 sm:h-12 sm:px-6 sm:text-[15px]"
          >
            <span className="min-[360px]:hidden">Start</span>
            <span className="hidden min-[360px]:inline">Get started</span>
          </Link>
        </div>
      </header>
      <main>{children}</main>
      <footer className="mt-16 border-t border-[#d8e2f2] bg-white/75">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-4 px-4 py-8 text-sm font-semibold text-[#51627d] sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-10">
          <p>© 2026 GrantsCopilot. Funding intelligence for founders and SMEs.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-4">
            <Link href="/save-time" className="hover:text-[#2167e8]">Save time</Link>
            <Link href="/navigate-complexity" className="hover:text-[#2167e8]">Complex situations</Link>
            <Link href="/reduce-risk" className="hover:text-[#2167e8]">Reduce risk</Link>
            <Link href="/alternatives" className="hover:text-[#2167e8]">Compare</Link>
            <Link href="/partners" className="hover:text-[#2167e8]">Partners</Link>
            <Link href="/how-it-works" className="hover:text-[#2167e8]">How it works</Link>
            <Link href="/privacy" className="hover:text-[#2167e8]">Privacy</Link>
            <Link href="/terms" className="hover:text-[#2167e8]">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
