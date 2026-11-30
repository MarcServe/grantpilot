import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { StartWizard } from "@/components/onboarding/start-wizard";

export const metadata: Metadata = {
  title: "See the funding you could apply for | GrantsCopilot",
  description: "Type your website and see open grants that fit your business. No account needed to look.",
};

/** The wizard for visitors: read the website, show matches, then offer a free account. */
export default function StartPage() {
  return (
    <div className="min-h-screen bg-[#f7fbff] text-[#071a3a]">
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2" aria-label="GrantsCopilot home">
          <Image src="/logogc.png" alt="" width={40} height={40} className="h-10 w-10 object-contain" />
          <span className="truncate text-xl font-black tracking-tight">
            Grants<span className="text-[#2167e8]">Copilot</span>
          </span>
        </Link>
        <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-[#071a3a] hover:text-[#2167e8]">
          Log in
        </Link>
      </header>
      <main className="px-4 pb-16 pt-2 sm:px-6">
        <StartWizard existingWebsite={null} guest />
      </main>
    </div>
  );
}
