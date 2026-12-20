"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { SITUATION_STORAGE_KEY } from "@/components/marketing/situation-helper";

/**
 * After sign-up, saves the situation the visitor described on a landing page to their Business
 * DNA, then refreshes so "Your funding plan" appears. Runs once; renders nothing.
 */
export function SituationSync() {
  const router = useRouter();
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(SITUATION_STORAGE_KEY);
    } catch {
      return;
    }
    if (!stored) return;
    let payload: unknown;
    try {
      payload = JSON.parse(stored);
    } catch {
      window.localStorage.removeItem(SITUATION_STORAGE_KEY);
      return;
    }
    fetch("/api/profile/funding-situation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then((res) => res.json().catch(() => ({})).then((data: { saved?: boolean; reason?: string }) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        // Keep it for later only if the database is not ready for it yet.
        if (ok && data.reason !== "not_ready") window.localStorage.removeItem(SITUATION_STORAGE_KEY);
        if (data.saved) router.refresh();
      })
      .catch(() => {});
  }, [router]);
  return null;
}
