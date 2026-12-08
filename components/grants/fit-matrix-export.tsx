"use client";

import { Download } from "lucide-react";

export type FitMatrixRow = {
  areaId: string;
  area: string;
  group: string;
  areaStatus: string;
  check: string;
  checkStatus: string;
  funderWording: string;
  proofNeeded: string;
  proofHeld: string;
  nextAction: string;
};

const HEADERS: Array<[keyof FitMatrixRow, string]> = [
  ["areaId", "Area ID"],
  ["area", "Fit area"],
  ["group", "Class"],
  ["areaStatus", "Area status"],
  ["check", "Fit item"],
  ["checkStatus", "Status"],
  ["funderWording", "Funder's wording"],
  ["proofNeeded", "Proof still needed"],
  ["proofHeld", "Proof held"],
  ["nextAction", "Next action"],
];

function cell(value: string): string {
  // Quote every cell, and stop a spreadsheet reading a leading =, +, - or @ as a formula.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Download this grant's fit as a spreadsheet, laid out like a funding fit matrix. */
export function FitMatrixExport({ grantName, decision, sourceUrl, rows }: { grantName: string; decision: string; sourceUrl: string | null; rows: FitMatrixRow[] }) {
  function download() {
    const lines = [
      [cell("Opportunity"), cell(grantName)].join(","),
      [cell("Decision"), cell(decision)].join(","),
      [cell("Funder page"), cell(sourceUrl ?? "")].join(","),
      [cell("Exported"), cell(new Date().toISOString().slice(0, 10))].join(","),
      "",
      HEADERS.map(([, title]) => cell(title)).join(","),
      ...rows.map((row) => HEADERS.map(([key]) => cell(row[key])).join(",")),
    ];
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${grantName.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "grant"}-fit-matrix.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  return (
    <button
      type="button"
      onClick={download}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#c9d8ef] bg-white px-3 text-sm font-bold text-[#071a3a] hover:bg-[#f4f8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2167e8]"
    >
      <Download className="h-4 w-4" aria-hidden="true" /> Export
    </button>
  );
}
