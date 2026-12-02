import { isTrulyAlive } from "@/stores/lifeState";
import type { ParticipantBinding } from "@/stores/abilityResolution";
import type { AbilityEvaluation, AbilityEvaluationContext } from "../semantics";
import { MAYOR_BOUNCE, MAYOR_REPLACEMENT } from "./imp";
import { answerOf, ask, assassinMayorOffered, followUpParticipant, mayorBounceOffered, nameOf, subjectId } from "./shared";

export { assassinMayorOffered };

/**
 * BM-5 (PO decision 2026-12-02): the existing Mayor workflow (the Imp's: a working Mayor is tapped, the card asks, the Storyteller taps who dies
 * instead) reused for the Po, and a second reading of the same two answers for the Assassin.
 *  - PO (one player): exactly the Demon's rule. "Mayor Dies" / "Another Player Dies"; protections apply to the player who dies instead.
 *  - ASSASSIN: "dies, even if for some reason they could not" cannot be prevented, so the Mayor ALWAYS dies. The Storyteller keeps one option: another
 *    player ALSO dies (the second answer; the Assassin's page is silent on it, so this is the PO's own ruling). That extra death is the Mayor's
 *    redirect, an ordinary death: protections that apply to any death apply to the extra player, and a Scarlet Woman or a Fool's spend stay by hand.
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (Section 3, the shared death rule). Both read the same two answers the Night card already records: the boolean `mayor:bounce:<player>` and the follow-up participant `mayor:replacement:<player>`.
 */

export type MayorBounce =
  | { kind: "none" }
  | { kind: "victim"; victim: ParticipantBinding; mayorDies: boolean }
  | { kind: "result"; result: AbilityEvaluation };

/** The Demon's rule for a one-player attack (the Imp's, now the Po's): the answers decide who dies. `selfMessage` says why the attacker itself is refused. */
export function demonMayorBounce(context: AbilityEvaluationContext, target: ParticipantBinding, selfMessage: string): MayorBounce {
  const bounce = answerOf(context.inputs, subjectId(MAYOR_BOUNCE, target), "boolean");
  if (!bounce || !mayorBounceOffered(context.query, target)) return { kind: "none" };
  const mayor = nameOf(context, target);
  if (!bounce.value) return { kind: "victim", victim: target, mayorDies: true };
  const replacementId = subjectId(MAYOR_REPLACEMENT, target);
  const chosen = followUpParticipant(context, context.inputs, replacementId);
  if (!chosen) return { kind: "result", result: ask(`Choose the player who dies instead of ${mayor}.`,
    { id: replacementId, kind: "participant", source: "storyteller", label: `The player who dies instead of ${mayor}` }) };
  if ("refusal" in chosen) return { kind: "result", result: chosen.refusal };
  const other = context.query.participant(chosen.binding)!;
  if (!isTrulyAlive(other)) return { kind: "result", result: { kind: "illegal", message: "Choose a living player to die instead." } };
  if (chosen.binding.participantId === target.participantId) return { kind: "result", result: { kind: "illegal", message: `Choose a player other than ${mayor}.` } };
  if (chosen.binding.participantId === context.actor.binding.participantId) return { kind: "result", result: { kind: "unsupported", message: selfMessage } };
  return { kind: "victim", victim: chosen.binding, mayorDies: false };
}

/** The Assassin's reading: `none` when there is no answer yet (the whole action stays by hand, as for the Demon), otherwise the Mayor and, if the
 * Storyteller said so, one more player. */
export type AssassinMayor =
  | { kind: "none" }
  | { kind: "mayorOnly" }
  | { kind: "also"; extra: ParticipantBinding }
  | { kind: "result"; result: AbilityEvaluation };

export function assassinMayor(context: AbilityEvaluationContext, target: ParticipantBinding): AssassinMayor {
  const answer = answerOf(context.inputs, subjectId(MAYOR_BOUNCE, target), "boolean");
  if (!answer || !assassinMayorOffered(context.query, target)) return { kind: "none" };
  if (!answer.value) return { kind: "mayorOnly" };
  const mayor = nameOf(context, target);
  const replacementId = subjectId(MAYOR_REPLACEMENT, target);
  const chosen = followUpParticipant(context, context.inputs, replacementId);
  if (!chosen) return { kind: "result", result: ask(`Choose the other player who dies with ${mayor}.`,
    { id: replacementId, kind: "participant", source: "storyteller", label: `The other player who dies with ${mayor}` }) };
  if ("refusal" in chosen) return { kind: "result", result: chosen.refusal };
  const other = context.query.participant(chosen.binding)!;
  if (!isTrulyAlive(other)) return { kind: "result", result: { kind: "illegal", message: "Choose a living player to die as well." } };
  if (chosen.binding.participantId === target.participantId) return { kind: "result", result: { kind: "illegal", message: `Choose a player other than ${mayor}.` } };
  return { kind: "also", extra: chosen.binding };
}
