import assert from "node:assert/strict";
import { canSwitchView, clientsModeFor, effectiveView } from "../lib/account-type";

const agency = (role: string, profiles: Array<{ isClient?: boolean }>) => ({ role, organisationId: "org", organisation: { type: "AGENCY", profiles } });
const ownerWithBusiness = [agency("OWNER", [{ isClient: false }, { isClient: true }])];
const ownerClientsOnly = [agency("OWNER", [{ isClient: true }])];
const colleague = [agency("MEMBER", [{ isClient: false }]), { role: "OWNER", organisationId: "own", organisation: { type: "FOUNDER", profiles: [] } }];
const business = [{ role: "OWNER", organisationId: "b", organisation: { type: "FOUNDER", profiles: [{ isClient: false }] } }];

assert.equal(canSwitchView(ownerWithBusiness), true);
assert.equal(canSwitchView(ownerClientsOnly), false, "no own business profile to switch to");
assert.equal(canSwitchView(colleague), false, "colleagues don't get the owner's business");
assert.equal(canSwitchView(business), false, "plain business accounts have nothing to switch");

assert.equal(effectiveView(ownerWithBusiness, "business"), "business");
assert.equal(effectiveView(ownerWithBusiness, null), "adviser");
assert.equal(effectiveView(colleague, "business"), "adviser", "a stale cookie can't force the business view");

assert.equal(clientsModeFor(ownerWithBusiness, "adviser"), "adviser");
assert.equal(clientsModeFor(ownerWithBusiness, "business"), "clients", "business menu keeps Clients second");
assert.equal(clientsModeFor(business), "none");

console.log("account view: all checks passed");
