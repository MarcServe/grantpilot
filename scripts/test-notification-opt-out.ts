import assert from "node:assert/strict";
import { notificationRespectsEmailOptOut } from "../lib/notify";

for (const type of [
  "deadline_reminder",
  "deadline_daily_update",
  "daily_grant_update",
  "grant_match",
  "grant_match_high",
  "grant_scan_digest",
  "business_dna_match_health",
  "eligibility_upgrade_prompt",
  "profile_completion_reminder",
  "outcome_feedback_reminder",
] as const) {
  assert.equal(notificationRespectsEmailOptOut(type), true, `${type} must stop when emails are switched off`);
}

for (const type of [
  "welcome",
  "application_started",
  "review_required",
  "application_submitted",
  "application_failed",
  "application_login_required",
  "application_needs_info",
  "subscription_activated",
  "subscription_upgraded",
  "subscription_cancelled",
] as const) {
  assert.equal(notificationRespectsEmailOptOut(type), false, `${type} is about the user's own action and must still send`);
}

console.log("notification opt-out tests passed");
