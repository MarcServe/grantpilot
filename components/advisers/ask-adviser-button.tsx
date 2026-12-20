"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, MessageSquarePlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MESSAGE, REQUEST_DAYS } from "@/lib/adviser-request-rules";
import { requestAdviser } from "@/app/(dashboard)/grants/advisers/request-actions";

export type AskState = { kind: "can" } | { kind: "sent" } | { kind: "advising" } | { kind: "blocked"; reason: string };

/** "Ask for help" on an adviser card: a short message, sent to the adviser by email and to their inbox. */
export function AskAdviserButton({ adviserOrganisationId, adviserName, grantId, grantName, state }: { adviserOrganisationId: string; adviserName: string; grantId?: string | null; grantName?: string | null; state: AskState }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(grantName ? `We’re looking at ${grantName} and would like help with our application.` : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent || state.kind === "sent") {
    return (
      <p className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-emerald-700">
        <Check className="h-4 w-4" aria-hidden="true" /> Request sent. They have {REQUEST_DAYS} days to reply.
      </p>
    );
  }
  if (state.kind === "advising") return <p className="text-sm font-semibold text-[#243a5a]">Already your adviser</p>;
  if (state.kind === "blocked") return <p className="text-xs text-muted-foreground">{state.reason}</p>;

  async function send() {
    setBusy(true);
    setError(null);
    const result: { error?: string; success?: boolean } = await requestAdviser({ adviserOrganisationId, grantId, message }).catch(() => ({ error: "Could not send your request. Please try again." }));
    setBusy(false);
    if (result.error) return setError(result.error);
    setSent(true);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>
        <MessageSquarePlus className="mr-2 h-4 w-4" aria-hidden="true" /> Ask for help
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask {adviserName} for help</DialogTitle>
            <DialogDescription>
              They’ll see your business name, sector and location{grantName ? `, the grant` : ""} and your message. If they accept, they join your workspace as your
              adviser. You keep the final say, and can remove them at any time.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={`ask-${adviserOrganisationId}`}>What would you like help with?</Label>
            <Textarea id={`ask-${adviserOrganisationId}`} value={message} maxLength={MAX_MESSAGE} rows={5} onChange={(e) => setMessage(e.target.value)} />
            {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="button" className="min-h-11" onClick={send} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Send request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
