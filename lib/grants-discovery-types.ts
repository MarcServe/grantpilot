import { defaultGrantRegions } from "@/lib/constants";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import type { GrantInput } from "./grants-ingest";
import type { FunderLocation } from "./constants";

/**
 * Minimal profile context for multi-source grant discovery.
 */
export interface DiscoveryProfile {
  businessName: string;
  sector: string;
  description: string;
  location: string;
  fundingMin: number;
  fundingMax: number;
  fundingPurposes: string[];
  /** User-selected regions: US, UK, EU, Global. Empty = all. */
  funderLocations?: FunderLocation[];
}

/** Raw grant shape returned by discovery APIs (before normalisation). */
export interface DiscoveryGrantRow {
  name: string;
  funder: string;
  amount?: number | null;
  deadline?: string | null;
  applicationUrl: string;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
  eligibility: string;
  sectors?: string[];
  regions?: string[];
  /** Eligible applicant/entity types, e.g. ["Public Sector", "Non-profit", "Private Sector"]. */
  applicantTypes?: string[];
}

import { looksLikeGenericOrListUrl } from "./grant-url-validation";

const JSON_ARRAY_REGEX = /\[[\s\S]*\]/;

/**
 * Extract a JSON array from model output (strip markdown code blocks if present).
 */
export function parseJsonArray<T>(raw: string): T[] {
  const trimmed = raw.trim();
  const match = trimmed.match(JSON_ARRAY_REGEX);
  const jsonStr = match ? match[0] : trimmed;
  const parsed = JSON.parse(jsonStr) as unknown;
  if (!Array.isArray(parsed)) return [];
  return parsed as T[];
}

/**
 * Normalise a discovery row to GrantInput and add source + externalId for dedupe.
 */
export function toGrantInput(
  row: DiscoveryGrantRow,
  source: "claude" | "openai" | "gemini" | "perplexity" | "bing" | "google",
  funderLocations?: string[]
): GrantInput | null {
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const funder = typeof row.funder === "string" ? row.funder.trim() : "";
  const raw = row as DiscoveryGrantRow & Record<string, unknown>;
  const detailUrl =
    typeof row.detailUrl === "string" && row.detailUrl.trim()
      ? row.detailUrl.trim()
      : typeof raw.detail_url === "string" && raw.detail_url.trim()
        ? raw.detail_url.trim()
        : "";
  const directApplicationUrl =
    typeof row.directApplicationUrl === "string" && row.directApplicationUrl.trim()
      ? row.directApplicationUrl.trim()
      : typeof raw.direct_application_url === "string" && raw.direct_application_url.trim()
        ? raw.direct_application_url.trim()
        : "";
  const legacyApplicationUrl = typeof row.applicationUrl === "string" ? row.applicationUrl.trim() : "";
  const applicationUrl = directApplicationUrl || legacyApplicationUrl || detailUrl;
  const eligibility = typeof row.eligibility === "string" ? row.eligibility.trim() : "See application page.";
  if (!name || !funder || !applicationUrl) return null;
  if (!directApplicationUrl && looksLikeGenericOrListUrl(applicationUrl)) return null;

  const amount =
    typeof row.amount === "number" && !Number.isNaN(row.amount)
      ? row.amount
      : null;
  const sectors = Array.isArray(row.sectors)
    ? row.sectors.filter((s): s is string => typeof s === "string")
    : ["Other"];
  const regions = Array.isArray(row.regions)
    ? row.regions.filter((r): r is string => typeof r === "string")
    : defaultGrantRegions(funderLocations);
  const applicantTypes = Array.isArray(row.applicantTypes)
    ? row.applicantTypes.filter((t): t is string => typeof t === "string")
    : [];
  const deadline =
    row.deadline && typeof row.deadline === "string"
      ? row.deadline
      : null;

  const slug = `${name}|${funder}`.replace(/[^a-zA-Z0-9|]/g, "-").slice(0, 120);
  const externalId = `discovery-${source}-${slug}`;

  return {
    externalId,
    source,
    name,
    funder,
    amount,
    deadline,
    applicationUrl,
    detailUrl: resolveGrantSourceLinks({ detailUrl, applicationUrl, directApplicationUrl }).sourceUrl ?? (detailUrl || legacyApplicationUrl || applicationUrl),
    directApplicationUrl: directApplicationUrl || null,
    eligibility,
    sectors,
    regions,
    funderLocations: funderLocations?.length ? funderLocations : undefined,
    applicantTypes: applicantTypes.length > 0 ? applicantTypes : undefined,
  };
}
