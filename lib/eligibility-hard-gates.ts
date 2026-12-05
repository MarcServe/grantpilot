export interface ApplicantTypeGateGrant {
  eligibility?: string | null;
  applicantTypes?: string[] | null;
}

export interface ApplicantTypeGateResult {
  requiredTypes: string[];
  profileMatches: boolean;
  reason: string;
}

const APPLICANT_REQUIREMENT_TERMS: Record<string, RegExp> = {
  "charity / non-profit": /\b(charit(?:y|ies|able)|non[-\s]?profit|not[-\s]?for[-\s]?profit|ngo|voluntary|third sector)\b/i,
  "social enterprise": /\b(social enterprise|community interest compan(?:y|ies)|\bcic\b)\b/i,
};

const PROFILE_TYPE_TERMS: Record<string, RegExp> = {
  "charity / non-profit": /\b(charit(?:y|ies|able)|non[-\s]?profit|not[-\s]?for[-\s]?profit|ngo|voluntary|third sector)\b/i,
  "social enterprise": /\b(social enterprise|community interest compan(?:y|ies)|\bcic\b)\b/i,
};

// Checked only against the structured applicantTypes list, never free text: words like
// "university" or "council" appear in eligibility prose for grants that are open to businesses.
const EXPLICIT_ONLY_REQUIREMENT_TERMS: Record<string, RegExp> = {
  "university / research organisation": /\b(universit(?:y|ies)|academic|higher education|research (?:organi[sz]ations?|institut\w+|bod(?:y|ies))|researchers?)\b/i,
  "public sector body": /\b(public sector|public bod(?:y|ies)|local authorit(?:y|ies)|councils?|schools?|nhs)\b/i,
  "individual": /\b(individuals?|students?|households?|residents?|artists?)\b/i,
};

const EXPLICIT_ONLY_PROFILE_TERMS: Record<string, RegExp> = {
  "university / research organisation": /\b(universit(?:y|ies)|academic|research)\b/i,
  "public sector body": /\b(public sector|public body|local authority|council|school|nhs)\b/i,
  "individual": /\b(individual|sole trader|self[-\s]?employed|freelanc\w+|artist)\b/i,
};

/**
 * Organisations that run support programmes or pass funding on, as opposed to the businesses
 * that receive it. A grant whose eligibility names one of these as the applicant ("Regional
 * tech accelerators supporting digital businesses") is not open to an ordinary business, even
 * when the record's applicant tags say "SME": those tags are guessed at ingestion, and the
 * funder's own sentence is the better evidence.
 */
const INTERMEDIARY_TERMS: Record<string, { grant: RegExp; profile: RegExp }> = {
  "accelerator or incubator": { grant: /\b(accelerators?|incubators?|venture studios?)\b/i, profile: /\b(accelerator|incubator|venture studio)\b/i },
  "university or research organisation": {
    grant: /\b(universit(?:y|ies)|higher education institutions?|research (?:organi[sz]ations?|institut(?:e|es|ions?))|academic institutions?)\b/i,
    profile: /\b(universit|higher education|research (?:organi[sz]ation|institut)|academic)\b/i,
  },
  "local authority or public body": {
    grant: /\b(local authorit(?:y|ies)|councils?|combined authorit(?:y|ies)|public (?:sector )?bod(?:y|ies)|nhs (?:trusts?|bod(?:y|ies)|organi[sz]ations?)|government departments?)\b/i,
    profile: /\b(local authority|council|combined authority|public (?:sector )?body|nhs|government)\b/i,
  },
  "school or college": { grant: /\b(schools?|colleges?|academ(?:y|ies) trusts?)\b/i, profile: /\b(school|college|academy trust)\b/i },
  "business support or delivery organisation": {
    grant: /\b(business support (?:organi[sz]ations?|providers?)|delivery (?:partners?|organi[sz]ations?|bod(?:y|ies))|growth hubs?|trade (?:bod(?:y|ies)|associations?)|chambers? of commerce|cluster (?:organi[sz]ations?|bod(?:y|ies)))\b/i,
    profile: /\b(business support|delivery partner|growth hub|trade (?:body|association)|chamber of commerce|cluster (?:organi[sz]ation|body))\b/i,
  },
  "fund manager or lender": {
    grant: /\b(fund managers?|lenders?|investors?|venture capital (?:firms?|funds?)|angel (?:networks?|syndicates?)|finance providers?)\b/i,
    profile: /\b(fund manager|lender|investor|venture capital|angel (?:network|syndicate)|finance provider)\b/i,
  },
  "housing association": { grant: /\b(housing associations?|registered (?:social landlords?|providers?))\b/i, profile: /\b(housing association|registered (?:social landlord|provider))\b/i },
};

/** Words that put a group in the applicant's seat. */
const APPLICANT_LEAD = String.raw`(?:open (?:only )?to|only open to|restricted to|available (?:only )?to|eligible applicants? (?:are|include|must be)|applicants? (?:must|should|need to) be|applicants? are|applications? (?:are )?(?:invited|welcome(?:d)?) from|for)`;
/** What follows these words is who the applicant serves, not who the applicant is. */
const SERVES = /\b(?:supporting|helping|serving|delivering|providing|offering|running|working with|investing in|on behalf of|for the benefit of|to (?:support|help|deliver|provide)|(?:that|which|who) (?:support|help|deliver|provide|run|work with|invest in)s?)\b[^.;]*/gi;

/**
 * The intermediary group a grant is restricted to, read from its eligibility sentence, or null
 * when the sentence does not put one in the applicant's seat or also admits ordinary businesses.
 */
export function intermediaryOnlyGroups(eligibility: string | null | undefined): string[] {
  const text = String(eligibility ?? "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  // Businesses the applicant serves do not make the grant open to businesses.
  const applicantText = text.replace(SERVES, " ");
  if (BROAD_APPLICANT_TERMS.test(applicantText)) return [];
  const groups: string[] = [];
  for (const [group, { grant }] of Object.entries(INTERMEDIARY_TERMS)) {
    const noun = grant.source.replace(/^\\b/, "").replace(/\\b$/, "");
    // Either the sentence opens with the group ("Regional tech accelerators supporting ..."),
    // or an applicant phrase introduces it ("Applicants must be a UK university").
    const opens = new RegExp(String.raw`^(?:(?:the|a|an|uk|uk-based|regional|local|national|english|scottish|welsh|registered|accredited|[a-z]+-based|tech|technology|digital|independent|eligible)\s+){0,4}${noun}\b`, "i");
    const introduced = new RegExp(String.raw`\b${APPLICANT_LEAD}\s+(?:(?:a|an|the|uk|uk-based|regional|local|registered|accredited|eligible|tech|technology|digital)\s+){0,4}${noun}\b`, "i");
    if (opens.test(applicantText) || introduced.test(applicantText)) groups.push(group);
  }
  return groups;
}

function profileIsIntermediary(profileText: string, groups: string[]): boolean {
  return groups.some((group) => INTERMEDIARY_TERMS[group]?.profile.test(profileText));
}

const BROAD_APPLICANT_TERMS = /\b(smes?|small business(?:es)?|business(?:es)?|compan(?:y|ies)|startups?|start-ups?|sole traders?|limited compan(?:y|ies)|\bltd\b|private sector)\b/i;
const RESTRICTIVE_CONTEXT = /\b(open to|eligible (?:to|for)|restricted to|only|must be|applicants? (?:must be|are|should be)|available to|for)\b/i;

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function applicantTypesFromText(text: string): string[] {
  return Object.entries(APPLICANT_REQUIREMENT_TERMS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([type]) => type);
}

function profileMatchesRequiredTypes(profileBusinessType: string | null | undefined, requiredTypes: string[]): boolean {
  const profileType = profileBusinessType?.trim() ?? "";
  if (!profileType) return false;
  return requiredTypes.some((type) => {
    const pattern = PROFILE_TYPE_TERMS[type] ?? EXPLICIT_ONLY_PROFILE_TERMS[type];
    return pattern ? pattern.test(profileType) : profileType.toLowerCase().includes(type.toLowerCase());
  });
}

export function getApplicantTypeGate(
  profileBusinessType: string | null | undefined,
  grant: ApplicantTypeGateGrant
): ApplicantTypeGateResult | null {
  const applicantTypes = grant.applicantTypes?.filter(Boolean) ?? [];
  const applicantTypesText = applicantTypes.join(" ");
  const eligibilityText = grant.eligibility ?? "";

  // The funder's own sentence names an intermediary as the applicant.
  const intermediaries = intermediaryOnlyGroups(eligibilityText);
  if (intermediaries.length > 0) {
    return {
      requiredTypes: intermediaries,
      profileMatches: profileIsIntermediary(profileBusinessType ?? "", intermediaries),
      reason: `Requires ${intermediaries.join(" or ")}`,
    };
  }

  const explicitOnlyRequired = Object.entries(EXPLICIT_ONLY_REQUIREMENT_TERMS)
    .filter(([, pattern]) => pattern.test(applicantTypesText))
    .map(([type]) => type);
  const explicitRequired = unique([...applicantTypesFromText(applicantTypesText), ...explicitOnlyRequired]);
  // "Social enterprise" and "community interest company" are not general business terms.
  const applicantTypesAllowBroadBusiness = BROAD_APPLICANT_TERMS.test(
    applicantTypesText.replace(/social enterprises?|community interest compan(?:y|ies)/gi, " "),
  );
  if (explicitRequired.length > 0 && !applicantTypesAllowBroadBusiness) {
    return {
      requiredTypes: explicitRequired,
      profileMatches: profileMatchesRequiredTypes(profileBusinessType, explicitRequired),
      reason: `Requires ${explicitRequired.join(" or ")}`,
    };
  }

  const textRequired = unique(applicantTypesFromText(eligibilityText));
  if (textRequired.length === 0) return null;

  const lowerEligibility = eligibilityText.toLowerCase();
  const hasRestrictiveContext = RESTRICTIVE_CONTEXT.test(lowerEligibility);
  const allowsBroadBusiness = BROAD_APPLICANT_TERMS.test(lowerEligibility);
  if (!hasRestrictiveContext || allowsBroadBusiness) return null;

  return {
    requiredTypes: textRequired,
    profileMatches: profileMatchesRequiredTypes(profileBusinessType, textRequired),
    reason: `Requires ${textRequired.join(" or ")}`,
  };
}
