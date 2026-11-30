import type { AbilityOperation, ParticipantBinding } from "@/stores/abilityResolution";
import { createRulesQuery, type RulesQueryEnvironment } from "@/stores/rulesQuery";
import type { StorytellerLobbyRecord } from "@/stores/types";
import type { AbilityEvaluationContext } from "@/abilities/semantics";
import { grandmotherFollows, grandmotherTokens } from "@/abilities/characters/grandmotherRider";
import { arbitraryDeathJudgmentId, nameOf } from "@/abilities/characters/shared";
import { grandmotherOf } from "@/stores/grandchildPair";

/**
 * The Grandmother's linked death after the Storyteller ruled, on an arbitrary night (a Pit-Hag made a Demon), that the Demon's attack kills
 * `victim` ("They Die" on the Demon's card). That ruling IS a Demon's kill, so it goes through the same rider as every guided Demon kill. The
 * Pit-Hag's own Kill pill never comes here: a Pit-Hag death is not the Demon's. Returns the operations to record after the victim's death
 * (the Grandmother's Life operation under her name, then her own DEAD token), or the reason nothing could be decided here.
 */
export function arbitraryTapGrandmother(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment, demon: ParticipantBinding, roleId: string, victim: ParticipantBinding):
  { ok: true; operations: AbilityOperation[] } | { ok: false; message: string } {
  const query = createRulesQuery(game, environment);
  const player = query.participant(demon);
  if (!player) return { ok: true, operations: [] };
  const base: AbilityEvaluationContext = { actor: { binding: demon, player }, roleId, simulated: false, functioning: true, inputs: {}, judgments: {}, query, constraints: [] };
  // Deaths are arbitrary tonight, so the shared gate would ask whether the Grandmother's own death happens. The Storyteller's "They Die" on the
  // Demon's attack is that call for her too (the page: if the Demon kills them, you die too): answered here, for this one attempt only, and the
  // shared rider and gate stay exactly as they are. Her working ability, a Pit-Hag protection and every other check still apply.
  const grandchild = query.participant(victim);
  const grandmother = grandchild ? grandmotherOf(query.game.players, grandchild) : null;
  if (!grandmother?.participantId) return { ok: true, operations: [] };
  const gm: ParticipantBinding = { playerId: grandmother.id, participantId: grandmother.participantId };
  const after = query.assumingAlive(victim, false);
  const scope = { id: `grandmother:tap:${JSON.stringify([victim.participantId, gm.participantId])}`, label: `${nameOf(base, gm)}'s linked death` };
  const judgmentId = arbitraryDeathJudgmentId("any", gm, after.protectionDependencyStamp(gm, "any"), scope);
  const context: AbilityEvaluationContext = { ...base, judgments: { [judgmentId]: { kind: "boolean", value: false } } };
  const rider = grandmotherFollows(context, victim, { kind: "dies" }, query, "tap");
  if (rider.kind === "ask") return { ok: false, message: rider.message };
  if (rider.kind === "unsupported") return { ok: false, message: rider.message };
  return { ok: true, operations: [...rider.operations, ...grandmotherTokens(context, rider)] };
}
