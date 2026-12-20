import Image from "next/image";
import Link from "next/link";

/** The GrantsCopilot logo and name, for pages that stand alone outside the app (email links). */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" aria-label="GrantsCopilot home" className={`inline-flex items-center gap-2 ${className}`}>
      <Image src="/logogc.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" priority />
      <span className="text-xl font-black tracking-tight text-[#071a3a]">
        Grants<span className="text-[#2468e8]">Copilot</span>
      </span>
    </Link>
  );
}
