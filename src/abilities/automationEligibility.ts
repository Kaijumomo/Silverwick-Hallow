import { isCanonicalRole } from "@/data/canonical";
import { exorcisedDemonReason } from "./characters/exorcist";
import { isTrulyAlive } from "@/stores/lifeState";
import { REVIEWED_INTERACTION_ROLES, gainedAbilityReviewed } from "./characters/passiveRules";
import type { AbilityDescriptor, AbilityInputs, InformationConstraint } from "./semantics";
import type { ParticipantBinding } from "@/stores/abilityResolution";
import type { RulesQuery } from "@/stores/rulesQuery";
import { effectSemanticsOf } from "@/stores/rulesQuery";
import { gainedRoleOf } from "@/stores/gainedAbility";
import { incompleteSuccessionReason } from "./completeActionSafety";
import { fortuneTellerSetupRefusal } from "./characters/fortuneTellerSetupFact";
import { falseInformationApplies } from "./falseInformation";

export type AutomationEligibility = { kind: "automated" } | { kind: "manual"; reason: string };
export type AutomationContext = {
  query: RulesQuery;
  descriptor: AbilityDescriptor;
  actor: ParticipantBinding;
  roleId: string;
  simulated?: boolean;
  inputs?: AbilityInputs;
};

/** Also used by owners outside the descriptor catalog (currently Voting).
 * Additional roles must be explicitly reviewed by that caller for its scope;
 * this never bypasses canonical ownership or unknown Effect checks. */
export function interactionCoverageEligibility(query: RulesQuery, additionalReviewedRoles: readonly string[] = []): AutomationEligibility {
  for (const represented of Object.values(query.game.players)) {
    if (represented.isEmpty || !represented.participantId) continue;
    const definition = query.roleOf(represented.actualRole);
    if (!definition || !isCanonicalRole(definition) || (!REVIEWED_INTERACTION_ROLES.has(definition.id) && !additionalReviewedRoles.includes(definition.id))) {
      return { kind: "manual", reason: "A character in play has interactions outside verified coverage." };
    }
    if (represented.effects.some(effect => effect.state === "active" && !effectSemanticsOf(effect.type))) return { kind: "manual", reason: "An effect in play has unverified interactions." };
    // SV-3a: a gained ability is in play as much as a character is (the Philosopher's chosen character).
    const gained = gainedRoleOf(represented);
    const gainedDefinition = gained ? query.roleOf(gained) : undefined;
    if (gained && (!gainedDefinition || !isCanonicalRole(gainedDefinition) || !gainedAbilityReviewed(gained)
      || (!REVIEWED_INTERACTION_ROLES.has(gained) && !additionalReviewedRoles.includes(gained)))) {
      return { kind: "manual", reason: "A gained ability in play has interactions outside verified coverage." };
    }
  }
  return { kind: "automated" };
}

/** Pure preflight shared by gameplay and the authoritative coordinator. It
 * grants no command authority and writes nothing. Missing player/Storyteller
 * choices can be collected; a missing rule or judgment makes the ENTIRE action
 * Manual. Supplied legacy judgments cannot turn unknown rules into automation.
 */
export function automationEligibility({ query, descriptor, actor, roleId, simulated = false, inputs = {} }: AutomationContext): AutomationEligibility {
  const manual = (reason: string): AutomationEligibility => ({ kind: "manual", reason });
  const role = query.roleOf(roleId);
  const player = query.participant(actor);
  if (!role || !isCanonicalRole(role) || !descriptor.evaluator || !player) return manual("This action is not fully modeled.");
  if (roleId === "fortuneteller" && !simulated) {
    const refusal = fortuneTellerSetupRefusal(query, actor);
    if (refusal) return manual(refusal);
  }
  const coverage = interactionCoverageEligibility(query);
  if (coverage.kind === "manual") return coverage;
  if (descriptor.hooks.includes("death") && Object.values(query.game.players).filter(p => !p.isEmpty && isTrulyAlive(p) && query.roleOf(p.actualRole)?.type === "demon").length > 1) return manual("Death interactions with multiple living Demons are not fully modeled.");
  // A token shown as information does not introduce that character's ability
  // into play. The delivery planner still validates the selected token against
  // the registry; actual represented characters retain the coverage gate above.
  // SV-5c: the Dreamer's two tokens are shown, not put in play (the false one may be any character of the other team).
  // BM-4a: the Courtier's picked character is only pointed at (a character not in play makes nobody drunk); any character IN PLAY still counts above.
  const tokenOnlyInformation = roleId === "undertaker" || roleId === "ravenkeeper" || roleId === "dreamer" || roleId === "courtier";
  for (const value of Object.values(inputs)) if (!tokenOnlyInformation && value.kind === "character" && value.roleIds.some(id => !REVIEWED_INTERACTION_ROLES.has(id))) return manual("The chosen character has interactions outside verified coverage.");
  const functions = query.abilityFunctions(actor);
  if (!simulated && !functions.known) return manual(functions.reason);
  const gate = query.modifierGate(roleId, descriptor.hooks);
  if (gate.kind === "gated") return manual("A rule affecting this action is not fully modeled.");
  const constraints: InformationConstraint[] = [];
  if (gate.kind === "constrained") for (const { modifier, result } of gate.results) {
    if (result.kind === "judgment" || result.kind === "unsupported") return manual(result.message);
    if (result.kind === "constrainInformation") constraints.push({ modifierId: modifier.id, requirementId: result.requirementId, allowed: result.allowed, reason: result.reason });
  }
  // Input legality is still enforced by the coordinator. Do not call an
  // evaluator before its declared choices exist in the expected shape.
  for (const requirement of descriptor.inputs) {
    const value = inputs[requirement.id];
    if (!value || value.kind !== requirement.kind) return { kind: "automated" };
    if (value.kind === "participant" && (!Array.isArray(value.participants) ||
      (!value.participants.length && !requirement.allowNone) || value.participants.some(binding => !query.participant(binding)))) return { kind: "automated" };
  }
  // SV-5h: the same shared false-information rule the coordinator applies.
  const falseRule = falseInformationApplies(query, descriptor, roleId, simulated);
  if (!falseRule.known) return manual(falseRule.reason);
  // BM-5c: an Exorcised Pukka is checked in the same not-woken mode the coordinator runs it in.
  const notWoken = !simulated && descriptor.continuesWhenNotWoken ? exorcisedDemonReason(query, actor) : null;
  const evaluation = descriptor.evaluator({ actor: { binding: actor, player }, roleId, simulated,
    functioning: !simulated && functions.known && functions.value, inputs, judgments: {}, query, constraints, ...(falseRule.value ? { mustBeFalse: true } : {}),
    ...(notWoken ? { notWoken } : {}) });
  if (evaluation.kind === "unsupported") return manual(evaluation.message);
  if (evaluation.kind === "needsInput" && evaluation.requirements.some(requirement => requirement.source === "judgment")) return manual(evaluation.message);
  if (evaluation.kind === "outcome") {
    const incomplete = incompleteSuccessionReason(query, evaluation.outcome, { actor, roleId });
    if (incomplete) return manual(incomplete);
  }
  return { kind: "automated" };
}
