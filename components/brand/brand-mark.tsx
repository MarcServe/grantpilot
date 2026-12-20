import Image from "next/image";
import Link from "next/link";

type BrandMarkProps = {
  className?: string;
  /** An adviser, incubator or partner shown before GrantsCopilot: "<logo> <name> with GrantsCopilot". */
  partnerName?: string | null;
  partnerLogoUrl?: string | null;
  /** Render GrantsCopilot's mark as plain content rather than a link home (for previews inside the app). */
  linked?: boolean;
};

/** The GrantsCopilot logo and name, for pages that stand alone outside the app (email links). GrantsCopilot's own mark always shows. */
export function BrandMark({ className = "", partnerName, partnerLogoUrl, linked = true }: BrandMarkProps) {
  const name = partnerName?.trim() || null;
  const logo = partnerLogoUrl && /^https?:\/\//i.test(partnerLogoUrl) ? partnerLogoUrl : null;
  const hasPartner = Boolean(name || logo);
  const mark = (
    <>
      <Image src="/logogc.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 object-contain" priority />
      <span className="text-xl font-black tracking-tight text-[#071a3a]">
        Grants<span className="text-[#2468e8]">Copilot</span>
      </span>
    </>
  );
  const gcMark = linked ? (
    <Link href="/" aria-label="GrantsCopilot home" className="inline-flex items-center gap-2">
      {mark}
    </Link>
  ) : (
    <span className="inline-flex items-center gap-2" aria-label="GrantsCopilot">
      {mark}
    </span>
  );
  if (!hasPartner) return <div className={`inline-flex items-center gap-2 ${className}`}>{gcMark}</div>;
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 ${className}`}>
      <span className="inline-flex min-w-0 items-center gap-2">
        {logo && (
          // A partner's own uploaded logo, from storage: plain <img> so any host and SVG work without image config.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={name ? `${name} logo` : "Partner logo"} className="h-11 max-w-[140px] shrink-0 object-contain" />
        )}
        {name && <span className="min-w-0 break-words text-lg font-bold text-[#071a3a]">{name}</span>}
        <span className="text-sm font-medium text-muted-foreground">with</span>
      </span>
      {gcMark}
    </div>
  );
}
