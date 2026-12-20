import { Loader2 } from "lucide-react";

/** Words and a spinner on every loading screen, so a page is never just grey boxes. */
export function LoadingNotice({ text = "Loading…", className = "" }: { text?: string; className?: string }) {
  return (
    <p role="status" aria-live="polite" className={`flex items-center gap-2 text-sm font-medium text-[#51627d] ${className}`}>
      <Loader2 className="h-4 w-4 animate-spin text-blue-600 motion-reduce:animate-none" aria-hidden="true" />
      {text}
    </p>
  );
}
