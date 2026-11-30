import { scarletWomanSuccession } from "@/abilities/characters/scarletWoman";
import { applyLifePlan, planLifeTransaction, type LifeRefusal, type LifeTransaction } from "./lifeResolution";
import { applyRolePlan, defaultRoleIds, planRoleTransaction, toldRoleChangeIntents } from "./roleResolution";
import { createRulesQuery, type RulesQueryEnvironment } from "./rulesQuery";
import { historyId } from "./history";
import { captureSaintQualification, captureResolvedDemonDeath } from "./victoryEvidence";
import { captureMastermindFinalDay } from "./mastermindFinalDay";
import { captureMinstrelDrunk } from "./minstrelDrunk";
import { isTrulyAlive } from "./lifeState";
import type { LifeEventId, StorytellerLobbyRecord } from "./types";

export type RecordedLifePlanResult = {
  ok: true; changed: boolean; game: StorytellerLobbyRecord; eventIds: LifeEventId[]; manualReason?: string;
} | LifeRefusal;

/** A Storyteller-recorded actual outcome, with a verified synchronous Scarlet
 * Woman consequence. This is not an automatic kill evaluator. Unsupported
 * consequences stay entirely Storyteller-owned, with an explicit notice.
 * Raw Life transactions/corrections continue to use their primitive planner. */
export function planRecordedLifeOutcome(
  game: StorytellerLobbyRecord,
  transaction: LifeTransaction,
  environment?: RulesQueryEnvironment,
): RecordedLifePlanResult {
  // LS-1: an execution may carry the executee's own ability use (the Fool's survival) in the same transaction; it never changes the
  // death ruling below. Any other pairing keeps the old rule: only a lone intent is ruled on.
  const list = Array.isArray(transaction?.intents) ? transaction.intents : [];
  const lead = list[0];
  const ownUse = list.length === 2 && lead?.kind === "execution" && list[1]?.kind === "useAbility" && list[1].playerId === lead.playerId;
  const intent = list.length === 1 || ownUse ? lead : undefined;
  const deathIntent = intent && (intent.kind === "death" || intent.kind === "execution" && intent.outcome === "died") ? intent : undefined;
  const dying = deathIntent ? game.players[deathIntent.playerId] : undefined;
  // BM-2: a player who registers as dead but secretly lives (the Zombuul) dies for real here: succession is ruled as for any Demon.
  const ruling = dying?.participantId && isTrulyAlive(dying)
    ? environment ? scarletWomanSuccession(createRulesQuery(game, environment), { playerId: dying.id, participantId: dying.participantId }, undefined, deathIntent?.livesOn)
      : { kind: "manual" as const, reason: "The character rules are unavailable." }
    : { kind: "none" as const };
  // The Life control records an observed death, not its ability/cause. At
  // Night that cannot prove self-pass timing or whether the new Imp may act.
  // Automatic Imp actions carry that evidence through the ability coordinator.
  const decision = ruling.kind === "successor" && game.phase === "night"
    ? { kind: "manual" as const, reason: "The cause of this Night death is not recorded. Resolve succession and the remaining Night actions manually." }
    : ruling;
  const resolutionId = transaction.resolutionId ?? (decision.kind === "successor" ? historyId() : undefined);
  const result = planLifeTransaction(game, { ...transaction, ...(resolutionId ? { resolutionId } : {}) }, undefined, environment);
  if (!result.ok) return result;
  if (!result.changed) return { ok: true, changed: false, game, eventIds: [] };
  let next = applyLifePlan(game, result.plan);
  if (environment && intent?.kind === "execution" && result.plan.addedEventIds.length === 1) {
    const evidence = captureSaintQualification(game, next, result.plan.addedEventIds[0]!, environment);
    if (!evidence.ok) return { ok: false, code: "refused", message: evidence.message };
    next = evidence.game;
  }
  // SV-5m: the Mastermind's trigger, read from the moment before this execution. A succession the rules cannot settle here (manual)
  // makes it the Storyteller's ruling; a settled succession leaves a living Demon, so nothing triggers.
  const mastermind = () => {
    if (!environment || intent?.kind !== "execution" || result.plan.addedEventIds.length !== 1) return null;
    const captured = captureMastermindFinalDay(game, next, result.plan.addedEventIds[0]!, environment);
    if (!captured.ok) return captured.message;
    next = captured.game;
    // BM-4b: the Minstrel's trigger, read from the same moment before this execution and recorded in the same commit.
    const minstrel = captureMinstrelDrunk(game, next, result.plan.addedEventIds[0]!, environment);
    if (!minstrel.ok) return minstrel.message;
    next = minstrel.game;
    return null;
  };
  // Only the single confirmed live outcome is eligible here. In particular,
  // an amendment, late record or status repair can never replay succession.
  if (decision.kind === "manual") {
    const refused = mastermind();
    if (refused) return { ok: false, code: "refused", message: refused };
    return { ok: true, changed: true, game: next, eventIds: result.plan.addedEventIds,
      manualReason: `Outcome recorded. Resolve any character consequences using the official instructions and existing game controls. ${decision.reason}` };
  }
  if (decision.kind === "successor") {
    const successor = next.players[decision.target.playerId];
    if (!successor || successor.participantId !== decision.target.participantId)
      return { ok: false, code: "stale", message: "The successor changed. Review the current players." };
    const role = planRoleTransaction(next, { intents: toldRoleChangeIntents(successor, "imp"), resolutionId, context: transaction.context },
      { script: environment?.script ? { id: game.scriptId, name: "", characters: environment.script.characters } : null, ids: defaultRoleIds });
    if (!role.ok) return { ok: false, code: "refused", message: role.message };
    if (role.changed) next = applyRolePlan(next, role.plan);
  }
  if (environment && deathIntent && result.plan.addedEventIds.length === 1) {
    const evidence = captureResolvedDemonDeath(game, next, result.plan.addedEventIds[0]!, environment,
      game.phase === "night" ? "recordedNight" : "recordedDay");
    if (!evidence.ok) return { ok: false, code: "refused", message: evidence.message };
    next = evidence.game;
  }
  const refused = mastermind();
  if (refused) return { ok: false, code: "refused", message: refused };
  return { ok: true, changed: true, game: next, eventIds: result.plan.addedEventIds };
}
