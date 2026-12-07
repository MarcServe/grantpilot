import assert from "node:assert/strict";
import { applyEligibilityScoreGuards, partnerRequirement } from "../lib/eligibility-score-guards";
import type { EligibilityResult } from "../lib/claude";

for (const text of [
  "UK registered organisations can apply for a share of £2 million for collaborative industrial research projects with partners from Japan and select Eureka countries.",
  "UK registered organisations collaborating with Japanese partners on industrial research projects.",
  "You must collaborate with at least one Netherlands based business applying under the equivalent programme.",
  "UK-registered AI SME applying collaboratively with a UK-registered medium or large organisation acting as a deployer.",
  "End-user businesses leading a consortium with at least one UK space supplier.",
  "Consortium projects clinically validating digital medical devices.",
]) assert.ok(partnerRequirement({ eligibility: text }), text);

for (const text of [
  "Open to UK start-ups and SMEs developing scalable technology products.",
  "Funding delivered by the Architectural Heritage Fund in partnership with DCMS and Historic England.",
  "The JRC may participate as member of the consortium selected for funding.",
  "Businesses can apply alone or with partners.",
  "We encourage collaboration across the sector.",
  "",
]) assert.equal(partnerRequirement({ eligibility: text }), null, text);

const profile = { location: "Oxford, UK", sector: "technology", fundingPurposes: ["research and development"], businessType: "limited company" };
const strong: EligibilityResult = { decision: "likely_eligible", reason: "Fit.", confidence: 84, score: 84, summary: "Fit.", reasons: [], alignment: [], met: ["UK registered"], missing: [], winProbability: 80, evidenceStrength: "strong" };
const grant = {
  name: "Eureka collaborative R&D: Globalstars Japan 2027",
  eligibility: "UK registered organisations can apply for a share of £2 million for collaborative industrial research projects with partners from Japan and select Eureka countries.",
  description: "Collaborative research and development in technology.", objectives: "Research and development.", applicantTypes: ["Business"], sectors: ["Technology"], regions: ["UK"],
};
const capped = applyEligibilityScoreGuards(profile, grant, strong);
assert.ok((capped.score ?? 0) <= 60, `score ${capped.score}`);
assert.ok((capped.missing ?? []).some((reason) => /partner organisation/.test(reason)));
// A business that has told us about its partners is not capped for this reason.
const withPartner = applyEligibilityScoreGuards({ ...profile, partnerOrganisations: "Working with Kyoto Robotics KK on a joint pilot." }, grant, strong);
assert.ok(!(withPartner.missing ?? []).some((reason) => /partner organisation/.test(reason)));
console.log("partner requirement: ok");
