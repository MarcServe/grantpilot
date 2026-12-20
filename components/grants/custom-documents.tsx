"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleHelp, FileText, Loader2, Paperclip, Plus, Trash2, Upload } from "lucide-react";
import { customDocumentsReady, documentDisplayName, rankDocuments, type CustomDocument, type NamedDocument } from "@/lib/custom-documents";

type Data = { items: CustomDocument[]; documents: NamedDocument[]; available: boolean };

/**
 * "Documents this funder asks for": the business adds any document in its own words, then
 * uploads it under that name, links one it already has, or ticks it.
 */
export function CustomDocuments({ grantId, funderList }: { grantId: string; funderList: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const fileFor = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const base = `/api/grants/${grantId}/custom-documents`;

  const load = useCallback(async () => {
    const response = await fetch(base, { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (response.ok) setData(body as Data);
  }, [base]);
  useEffect(() => {
    void load();
  }, [load]);

  async function send(method: "POST" | "PATCH" | "DELETE", body?: unknown, query = "") {
    const response = await fetch(`${base}${query}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((result as { error?: string }).error ?? "Something went wrong. Please try again.");
    return result as { item?: CustomDocument; matched?: string | null };
  }

  async function act(key: string, work: () => Promise<string | void>) {
    setBusy(key);
    setMessage(null);
    try {
      const text = await work();
      if (text) setMessage({ ok: true, text });
      await load();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Something went wrong." });
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    act("add", async () => {
      const result = await send("POST", { title: title.trim(), note: note.trim() || undefined });
      setTitle("");
      setNote("");
      setAdding(false);
      return result.matched ? `Added. You already have it: “${result.matched}”.` : "Added to this grant’s documents.";
    });

  async function upload(file: File, item: CustomDocument) {
    await act(`upload:${item.id}`, async () => {
      const form = new FormData();
      form.set("file", file);
      form.set("category", "other");
      form.set("label", item.title);
      const response = await fetch("/api/profile/documents/upload", { method: "POST", body: form });
      const result = (await response.json().catch(() => ({}))) as { error?: string; document?: { id: string } };
      if (!response.ok || !result.document) throw new Error(result.error ?? "Upload failed.");
      await send("PATCH", { id: item.id, documentId: result.document.id });
      return `Uploaded as “${item.title}”, and saved to your documents for other grants.`;
    });
  }

  if (!data || !data.available) return null;
  const ready = customDocumentsReady(data.items);
  const byId = new Map(data.documents.map((doc) => [doc.id, doc]));
  const button = "inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-xs font-bold disabled:opacity-60";
  const spin = <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />;

  return (
    <section aria-labelledby="custom-documents-title" className="mt-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="custom-documents-title" className="text-base font-bold text-[#071a3a]">Documents this funder asks for</h3>
        {data.items.length > 0 && (
          <span className="text-xs font-semibold text-[#51627d]">{ready} of {data.items.length} ready</span>
        )}
      </div>
      <p className="mt-1 text-sm text-[#51627d]">
        Add anything this funder asks for in its own words, such as a letter of support, a landlord’s consent or a signed partner agreement. Upload it once and it’s
        ready for other grants too.
      </p>
      {funderList && (
        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-[#243a5a]">
          <span className="font-semibold">The funder’s page lists:</span> {funderList}
        </p>
      )}

      {data.items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {data.items.map((item) => {
            const linked = item.documentId ? byId.get(item.documentId) : null;
            const have = item.status === "have" || Boolean(linked);
            return (
              <li key={item.id} className={`rounded-xl border p-3 ${have ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/50"}`}>
                <div className="flex items-start gap-2">
                  {have ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> : <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#071a3a] [overflow-wrap:anywhere]">
                      <span className="sr-only">{have ? "Ready: " : "Still needed: "}</span>
                      {item.title}
                    </p>
                    {item.note && <p className="text-xs text-[#51627d] [overflow-wrap:anywhere]">{item.note}</p>}
                    {linked && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-emerald-800">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" /> You have this: {documentDisplayName(linked)}
                        {linked.createdAt && ` (uploaded ${new Date(linked.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
                  {!linked && (
                    <button
                      type="button"
                      disabled={busy != null}
                      onClick={() => {
                        fileFor.current = item.id;
                        fileInput.current?.click();
                      }}
                      className={`${button} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}
                    >
                      {busy === `upload:${item.id}` ? spin : <Upload className="h-3.5 w-3.5" aria-hidden="true" />} Upload it
                    </button>
                  )}
                  {data.documents.length > 0 && (
                    <button type="button" disabled={busy != null} onClick={() => setPicking(picking === item.id ? null : item.id)} className={`${button} bg-white hover:bg-slate-50`}>
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" /> {linked ? "Use a different one" : "Use one I have"}
                    </button>
                  )}
                  {!linked && (
                    <button type="button" disabled={busy != null} onClick={() => act(`tick:${item.id}`, async () => void (await send("PATCH", { id: item.id, status: have ? "needed" : "have" })))} className={`${button} bg-white hover:bg-slate-50`}>
                      {busy === `tick:${item.id}` ? spin : <Check className="h-3.5 w-3.5" aria-hidden="true" />} {have ? "Not ready yet" : "I have this"}
                    </button>
                  )}
                  {linked && (
                    <button type="button" disabled={busy != null} onClick={() => act(`unlink:${item.id}`, async () => void (await send("PATCH", { id: item.id, documentId: null, status: "needed" })))} className={`${button} bg-white hover:bg-slate-50`}>
                      Unlink
                    </button>
                  )}
                  <button type="button" disabled={busy != null} onClick={() => act(`remove:${item.id}`, async () => void (await send("DELETE", undefined, `?item=${encodeURIComponent(item.id)}`)))} className={`${button} bg-white text-red-700 hover:bg-red-50`}>
                    {busy === `remove:${item.id}` ? spin : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />} Remove
                  </button>
                </div>
                {picking === item.id && (
                  <label className="mt-2 block pl-6 text-xs font-semibold text-[#071a3a]">
                    Choose from your documents
                    <select
                      className="mt-1 block w-full max-w-md rounded-lg border bg-white px-2 py-2 text-sm font-normal"
                      defaultValue=""
                      onChange={(event) => {
                        const documentId = event.target.value;
                        if (!documentId) return;
                        setPicking(null);
                        void act(`link:${item.id}`, async () => void (await send("PATCH", { id: item.id, documentId })));
                      }}
                    >
                      <option value="">Pick a document…</option>
                      {rankDocuments(item.title, data.documents).map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {documentDisplayName(doc)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <input
        ref={fileInput}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const item = data.items.find((entry) => entry.id === fileFor.current);
          event.target.value = "";
          if (file && item) void upload(file, item);
        }}
      />

      {adding ? (
        <div className="mt-3 grid gap-2 rounded-xl border bg-white p-3">
          <label className="text-xs font-semibold text-[#071a3a]">
            What does the funder ask for?
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Letter of support from the local council" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" />
          </label>
          <label className="text-xs font-semibold text-[#071a3a]">
            Anything to remember (optional)
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. On council letterhead, dated this year" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={add} disabled={busy != null || title.trim().length < 2} className={`${button} border-blue-600 bg-blue-600 text-sm text-white hover:bg-blue-700`}>
              {busy === "add" ? spin : <Plus className="h-4 w-4" aria-hidden="true" />} Add
            </button>
            <button type="button" onClick={() => setAdding(false)} className={`${button} bg-white text-sm hover:bg-slate-50`}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-bold text-[#2167e8] hover:underline">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add a document this funder asks for
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-2 text-sm font-semibold ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
