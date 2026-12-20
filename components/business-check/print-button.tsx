"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog, where "Save as PDF" gives a PDF of the check. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-muted"
    >
      <Printer className="h-4 w-4" aria-hidden="true" /> Download PDF
    </button>
  );
}
