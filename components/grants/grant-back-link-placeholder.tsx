"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** While a grant page loads, the same back link it will show, so there's always a way out. */
export function GrantBackLinkPlaceholder() {
  const from = useSearchParams()?.get("from");
  const back =
    from === "dashboard"
      ? { href: "/dashboard", label: "Back to Dashboard" }
      : from === "applications"
        ? { href: "/applications", label: "Back to Applications" }
        : from === "grants"
          ? { href: "/grants", label: "Back to Grant Library" }
          : { href: "/grants/eligible", label: "Back to My Matches" };
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
      <Link href={back.href} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> {back.label}
      </Link>
      {from !== "grants" && (
        <Link href="/grants" className="font-medium text-blue-700 underline-offset-2 hover:underline">
          Browse the full Grant Library
        </Link>
      )}
    </div>
  );
}
