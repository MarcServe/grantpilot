export type ApplicationUrlKind =
  | "direct_form"
  | "portal_application"
  | "specific_grant_page"
  | "generic_listing"
  | "account_registration"
  | "closed_or_expired"
  | "dead_link"
  | "unknown";

export type ApplicationUrlQuality =
  | "verified_direct"
  | "verified_portal"
  | "needs_scout"
  | "manual_review"
  | "rejected"
  | "unknown";

export type ApplicationUrlClassification = {
  kind: ApplicationUrlKind;
  quality: ApplicationUrlQuality;
  confidence: number;
  reason: string;
};

const AGGREGATOR_REASON =
  "This link opens another grant directory or funding finder, not an official funder application page.";

const FORM_HOST_PATTERNS = [
  /(^|\.)airtable\.com$/i,
  /(^|\.)typeform\.com$/i,
  /^forms\.gle$/i,
  /^docs\.google\.com$/i,
  /(^|\.)jotform\.com$/i,
  /(^|\.)submittable\.com$/i,
  /(^|\.)smartsheet\.com$/i,
  /(^|\.)formstack\.com$/i,
  /(^|\.)cognitoforms\.com$/i,
  /(^|\.)apply\.grantium\.artscouncil\.org\.uk$/i,
];

const PORTAL_HOST_PATTERNS = [
  /(^|\.)apply-for-innovation-funding\.service\.gov\.uk$/i,
  /^apply\./i,
  /^application\./i,
];

const GRANT_AGGREGATOR_HOST_PATTERNS = [
  /(^|\.)startupnetworks\.co\.uk$/i,
  /(^|\.)grantsonline\.org\.uk$/i,
  /(^|\.)fundingcentral\.org\.uk$/i,
  /(^|\.)grants4community\.org\.uk$/i,
  /(^|\.)grantfinder\.co\.uk$/i,
  /(^|\.)mygrantfinder\.co\.uk$/i,
  /(^|\.)idoxopen4community\.co\.uk$/i,
  /(^|\.)open4community\.info$/i,
  /(^|\.)open4business\.info$/i,
  /(^|\.)open4funding\.info$/i,
  /(^|\.)grantwatch\.com$/i,
  /(^|\.)instrumentl\.com$/i,
  /(^|\.)grantforward\.com$/i,
  /(^|\.)grantstation\.com$/i,
  /(^|\.)fundsforngos\.org$/i,
  // Third-party grant listings, blogs and finders seen as the only source of
  // AI-discovered "grants" (duplicated Smart Grant / resilience grant records).
  /(^|\.)grantgator\.org$/i,
  /(^|\.)grantgunner\.org$/i,
  /(^|\.)grantup\.co\.uk$/i,
  /(^|\.)grantmatch\.co\.uk$/i,
  /(^|\.)grantchain\.eu$/i,
  /(^|\.)grantedai\.com$/i,
  /(^|\.)findmygrant\.co\.uk$/i,
  /(^|\.)zengrants\.co$/i,
  /(^|\.)govowed\.uk$/i,
  /(^|\.)startupmag\.co\.uk$/i,
  /(^|\.)qubit\.capital$/i,
  /(^|\.)swoopfunding\.com$/i,
  /(^|\.)urbanodx\.com$/i,
  /(^|\.)foundersailab\.com$/i,
  /(^|\.)ardanventures\.co\.uk$/i,
  /(^|\.)theaiconsultancy\.ai$/i,
  /(^|\.)ascendpartners\.co\.uk$/i,
  /(^|\.)fundingoptions\.com$/i,
  /(^|\.)businessfinanceguide\.co\.uk$/i,
  // Other grant finders, brokers and consultancies. Users must never be sent to a
  // competitor's site: only the funder's own pages are opened.
  /(^|\.)fundingagent\.co\.uk$/i,
  /(^|\.)cascadefunding\.eu$/i,
  /(^|\.)granttree\.co\.uk$/i,
  /(^|\.)capitalise\.com$/i,
  /(^|\.)grantify\.io$/i,
  /(^|\.)grantnav\.threesixtygiving\.org$/i,
  /(^|\.)solarpanelsforbusinesses\.co\.uk$/i,
  /(^|\.)ideagrit\./i,
  // Social posts and blog platforms are never a funder's application page.
  /(^|\.)linkedin\.com$/i,
  /(^|\.)lnkd\.in$/i,
  /(^|\.)facebook\.com$/i,
  /(^|\.)twitter\.com$/i,
  /(^|\.)x\.com$/i,
  /(^|\.)instagram\.com$/i,
  /(^|\.)youtube\.com$/i,
  /(^|\.)medium\.com$/i,
  /(^|\.)substack\.com$/i,
  /(^|\.)reddit\.com$/i,
];

const GENERIC_PATH_SEGMENTS = new Set([
  "advice",
  "business",
  "business-finance",
  "business-support",
  "business-support-advice",
  "for-business",
  "for-businesses",
  "funding",
  "grant",
  "grants",
  "information-for-businesses",
  "opportunities",
  "schemes",
  "search",
  "support",
]);

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export function isVerifiedApplicationQuality(quality?: string | null): boolean {
  return quality === "verified_direct" || quality === "verified_portal";
}

export function isGrantAggregatorUrl(rawUrl?: string | null): boolean {
  if (!rawUrl?.trim()) return false;
  const url = safeUrl(rawUrl.trim());
  if (!url) return false;
  const host = url.hostname.toLowerCase();
  return GRANT_AGGREGATOR_HOST_PATTERNS.some((pattern) => pattern.test(host));
}

export function isGrantAggregatorClassificationReason(
  reason?: string | null,
): boolean {
  if (!reason) return false;
  return /grant directory|funding finder|not an official funder application page|aggregator/i.test(
    reason,
  );
}

function safeUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function directFormClassification(
  reason: string,
  confidence = 95,
): ApplicationUrlClassification {
  return {
    kind: "direct_form",
    quality: "verified_direct",
    confidence,
    reason,
  };
}

function portalClassification(
  reason: string,
  confidence = 85,
): ApplicationUrlClassification {
  return {
    kind: "portal_application",
    quality: "verified_portal",
    confidence,
    reason,
  };
}

export function classifyGrantApplicationUrl(
  rawUrl: string,
): ApplicationUrlClassification {
  const url = safeUrl(rawUrl);
  if (!url) {
    return {
      kind: "dead_link",
      quality: "rejected",
      confidence: 100,
      reason: "Invalid URL",
    };
  }

  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase().replace(/\/+$/, "");
  const segments = path.split("/").filter(Boolean);

  if (isGrantAggregatorUrl(rawUrl)) {
    return {
      kind: "generic_listing",
      quality: "rejected",
      confidence: 95,
      reason: AGGREGATOR_REASON,
    };
  }

  if (FORM_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return directFormClassification("Known hosted form provider");
  }

  if (host === "apply-for-innovation-funding.service.gov.uk") {
    // Only a specific competition is an application route; search/home pages are
    // listings. Competition ids themselves are checked against IFS at ingestion.
    if (/^\/competition\/\d+\/overview\/[0-9a-f-]{36}$/.test(path)) {
      return portalClassification("Innovate UK IFS competition page");
    }
    if (/^\/competition\/\d+/.test(path) || /^\/application\//.test(path)) {
      return portalClassification("Innovate UK IFS application path", 70);
    }
    return {
      kind: "generic_listing",
      quality: "manual_review",
      confidence: 85,
      reason: "Innovate UK competition search/listing page, not a specific competition",
    };
  }

  if (PORTAL_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return portalClassification("Known application portal host");
  }

  if (
    /\/(apply|application|applications|submit|start-application)(\/|$)/i.test(
      path,
    )
  ) {
    return portalClassification("Apply/application URL path");
  }

  if (segments.length <= 1 && GENERIC_PATH_SEGMENTS.has(segments[0] ?? "")) {
    return {
      kind: "generic_listing",
      quality: "rejected",
      confidence: 90,
      reason: "Generic funder/listing page",
    };
  }

  if (
    segments.length <= 2 &&
    segments.some((segment) => GENERIC_PATH_SEGMENTS.has(segment))
  ) {
    return {
      kind: "generic_listing",
      quality: "manual_review",
      confidence: 70,
      reason: "Likely listing page, not a specific application form",
    };
  }

  return {
    kind: "specific_grant_page",
    quality: "needs_scout",
    confidence: 55,
    reason: "Specific grant/detail page needs direct form discovery",
  };
}

export function classifyGrantPageText(input: {
  url: string;
  title?: string | null;
  bodyText: string;
  now?: Date;
}): ApplicationUrlClassification {
  const text = `${input.title ?? ""} ${input.bodyText}`
    .replace(/\s+/g, " ")
    .trim();
  const lower = text.toLowerCase();
  const now = input.now ?? new Date();

  if (
    /account has been successfully created|activate your account|confirmation email/i.test(
      text,
    )
  ) {
    return {
      kind: "account_registration",
      quality: "manual_review",
      confidence: 90,
      reason: "Account creation/activation step, not a grant application form",
    };
  }

  const dateMatches = [
    ...text.matchAll(
      /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/gi,
    ),
  ];
  for (const match of dateMatches) {
    const day = Number(match[1]);
    const month = MONTH_INDEX[match[2].toLowerCase()];
    const year = Number(match[3]);
    if (typeof month !== "number") continue;

    const date = new Date(year, month, day);
    const index = match.index ?? 0;
    const window = lower.slice(Math.max(0, index - 100), index + 140);
    const deadlineSignal =
      /apply\b.*\bby|applications? close|deadline|submit\b.*\bby|closing date/.test(
        window,
      );
    if (deadlineSignal && date.getTime() < now.getTime()) {
      return {
        kind: "closed_or_expired",
        quality: "rejected",
        confidence: 95,
        reason: `Past application deadline detected: ${match[0]}`,
      };
    }
  }

  if (
    /applications? (are|is|have|has) (now )?(closed|ended)|no longer accepting|deadline has passed/i.test(
      text,
    )
  ) {
    return {
      kind: "closed_or_expired",
      quality: "rejected",
      confidence: 90,
      reason: "Closed/expired wording detected",
    };
  }

  return classifyGrantApplicationUrl(input.url);
}

export function shouldExposeApplyCta(input: {
  quality?: string | null;
}): boolean {
  return isVerifiedApplicationQuality(input.quality);
}
