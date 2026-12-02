import { participantStepKey } from "@/stores/nightProgress";
import { isTrulyAlive } from "@/stores/lifeState";
import type { AbilityLifeIntent, AbilityOutcome, ParticipantBinding } from "@/stores/abilityResolution";
import type { RulesQuery } from "@/stores/rulesQuery";
import { ASSASSIN_SUCCESSION, IMP_SUCCESSION, scarletWomanSuccession } from "./characters/scarletWoman";

/** Verify the complete automatic death chain before committing. Eligibility
 * belongs to the immediate pre-death state, never post-death source cleanup.
 * Manual outcomes and historical corrections do not enter this guard. */
export function incompleteSuccessionReason(
  query: RulesQuery,
  outcome: AbilityOutcome,
  action: { actor: ParticipantBinding; roleId: string },
  intents: readonly AbilityLifeIntent[] = outcome.operations.flatMap(op => op.domain === "life" ? op.intents : []),
  _after?: RulesQuery,
): string | undefined {
  // BM-2: the real death of a player who registers as dead but secretly lives (the Zombuul) is a death too.
  const deaths = intents.filter(intent => { const player = intent.kind === "death" ? query.participant(intent.target) : null; return !!player && isTrulyAlive(player); });
  // Multi-death batches can remove an impairment source before a later death.
  // B4 supports one death per automatic action; do not pretend a single query
  // proves every intermediate state in an exceptional compound batch.
  if (deaths.length > 1 && Object.values(query.game.players).some(p => !p.isEmpty && isTrulyAlive(p) && p.actualRole === "scarletwoman"))
    return "Scarlet Woman succession across multiple deaths requires manual resolution.";
  for (const death of deaths) {
    const succession = scarletWomanSuccession(query, death.target, action.roleId === "slayer" ? "slayer" : undefined, death.kind === "death" ? death.livesOn : undefined,
      action.roleId === "assassin" ? ASSASSIN_SUCCESSION : IMP_SUCCESSION);
    if (succession.kind === "manual") return succession.reason;
    if (succession.kind === "none") continue;
    const binding = succession.target;
    const allDeaths = outcome.operations.flatMap(op => op.domain === "life" ? op.intents.filter(intent => intent.kind === "death") : []);
    const selfPass = action.roleId === "imp" && death.target.participantId === action.actor.participantId;
    // The Assassin's heir becomes the Demon that died (the Imp, the Po or the Pukka); every other action's heir becomes the Imp.
    const heirRole = action.roleId === "assassin" ? query.participant(death.target)?.actualRole ?? "imp" : "imp";
    const complete = allDeaths.length === 1 && ["imp", "slayer", "assassin"].includes(action.roleId) &&
      outcome.operations.some(op => op.domain === "role" && op.intents.some(intent =>
        intent.kind === "changeActualRole" && intent.target.playerId === binding.playerId &&
        intent.target.participantId === binding.participantId && intent.actualRole === heirRole)) &&
      outcome.operations.some(op => op.domain === "role" && op.intents.some(intent =>
        intent.kind === "setPerception" && intent.target.playerId === binding.playerId &&
        intent.target.participantId === binding.participantId && intent.shownRole === heirRole)) &&
      (!selfPass || outcome.operations.some(op => op.domain === "nightStep" && op.day === query.game.day &&
        op.stepKey === participantStepKey(binding.participantId, "imp") && op.status === "skipped"));
    if (!complete) return "Scarlet Woman succession is not fully modeled for this action -- resolve the entire action manually.";
  }
}
