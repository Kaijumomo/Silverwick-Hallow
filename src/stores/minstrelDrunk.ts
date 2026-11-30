import { isCanonicalRole } from "@/data/canonical";
import { isTrulyAlive } from "./lifeState";
import { bindingOf, createRulesQuery, type RulesQueryEnvironment } from "./rulesQuery";
import { applyGameRuleFactPlan, planCapturedMinstrelFact, planGameRuleFactTransaction, gameRuleFactActive } from "./gameRuleFacts";
import { MINSTREL_EVERYONE_DRUNK, MINSTREL_NOT_TRIGGERED } from "./gameRuleFactRegistry";
import { lifeEventCoverageAt, currentLiveMoment, momentOrdinal } from "./lifeEvents";
import { cloneOwned, historyId } from "./history";
import type { GameRuleFactHistoryRecord, GameRuleFactRecord, STPlayerRecord, StorytellerLobbyRecord } from "./types";

/**
 * BM-4b: the Minstrel (https://wiki.bloodontheclocktower.com/Minstrel, snapshot 2026-11-11).
 *
 * "When a Minion dies by execution, all other players (except Travellers) are drunk until dusk tomorrow." It does not happen if a Minion died
 * at night, a dead Minion is executed again, a Minion is executed and does not die, or the Minstrel is drunk, poisoned or dead.
 *
 * The Minstrel has no card and no night row. The trigger is read from the state immediately BEFORE a new Day execution and the Life Event the
 * execution recorded, and recorded in the SAME commit as one game-rule fact (the Mastermind's pattern; PO ruling 2026-11-12: EVERYONE IS DRUNK
 * is a fact, no disc per seat), so one Undo takes it back. The drunkenness itself is derived by the Rules Query (rulesQuery.ts
 * `minstrelDrunk`): nothing is written on any player, so every consumer of "does this ability work" reads it, and it ends by itself when the
 * Minstrel stops functioning or when the fact expires on entering Night D+2.
 *
 * What cannot be settled here is the Storyteller's: an executed Recluse or Spy (it may register as a Minion) or a Minstrel whose sobriety is not
 * recorded. The fact is then NOT recorded, and the Day card asks one Yes / No question (PO decision Q5 A, `minstrelQuestion`).
 */

export type MinstrelCaptureResult = { ok: true; game: StorytellerLobbyRecord } | { ok: false; message: string };
const accepted = (game: StorytellerLobbyRecord): MinstrelCaptureResult => ({ ok: true, game });
const participants = (game: StorytellerLobbyRecord) => Object.values(game.players).filter((player) => !player.isEmpty && !!player.participantId);
const sameGame = (before: StorytellerLobbyRecord, after: StorytellerLobbyRecord) => before.code === after.code && before.scriptId === after.scriptId;

/** The one answer the rules can give about a Day execution that killed `executed`, read from the game `game`. */
export type MinstrelVerdict = { kind: "none" } | { kind: "triggers"; source: STPlayerRecord } | { kind: "asks"; reason: string };

/**
 * Whether the death of `executed` (a player truly alive in `game`) by execution triggers a Minstrel, read from `game` (the state before it
 * for a capture, the state now for the Day row). No Minstrel in play, a Traveller, a player who certainly does not register as a Minion, or
 * no Minstrel who is truly alive: none. A player who may register as a Minion, or a Minstrel whose functioning is unknown: the Storyteller's.
 */
export function minstrelVerdict(game: StorytellerLobbyRecord, executed: STPlayerRecord, environment: RulesQueryEnvironment): MinstrelVerdict {
  if (executed.isTraveler || !executed.participantId) return { kind: "none" };
  const minstrels = participants(game).filter((player) => player.actualRole === "minstrel" && player.id !== executed.id && isTrulyAlive(player)
    && !!environment.registry.get(player.actualRole) && isCanonicalRole(environment.registry.get(player.actualRole)!));
  if (!minstrels.length) return { kind: "none" };
  const query = createRulesQuery(game, environment);
  const registers = query.registersAsType(bindingOf(executed), "minion", "minstrel");
  if (registers.known && !registers.value) return { kind: "none" };
  let working: STPlayerRecord | undefined;
  let unknown: string | undefined;
  for (const minstrel of minstrels) {
    const functions = query.abilityFunctions(bindingOf(minstrel));
    if (!functions.known) unknown ??= functions.reason;
    else if (functions.value) working ??= minstrel;
  }
  if (!working && !unknown) return { kind: "none" };
  if (!registers.known) return { kind: "asks", reason: `${executed.name || "The executed player"} may have registered as a Minion.` };
  if (working) return { kind: "triggers", source: working };
  return { kind: "asks", reason: unknown! };
}

/**
 * Called only while accepting a NEW Day execution, with the snapshot immediately before it (`before`) and the result after every consequence
 * (`after`). Records `minstrelEveryoneDrunk` when the executed player was truly alive, truly died, registered as a Minion for certain and a
 * Minstrel who was truly alive, sober and healthy was in play. A second trigger while the fact is in force renews it. Never ends anything.
 */
export function captureMinstrelDrunk(before: StorytellerLobbyRecord, after: StorytellerLobbyRecord, eventId: string, environment: RulesQueryEnvironment): MinstrelCaptureResult {
  if (!sameGame(before, after) || before.phase !== "day" || after.phase !== "day" || before.day !== after.day) return accepted(after);
  if (before.lifeEventWindow.events.some((event) => event.id === eventId)) return accepted(after);
  const event = after.lifeEventWindow.events.find((event) => event.id === eventId);
  if (!event || event.kind !== "execution" || event.outcome !== "died" || event.moment.day !== before.day) return accepted(after);
  const executed = before.players[event.subject.playerId];
  // A Zombuul's first execution only registers (BM-2): the TRUE life decides, as for the Mastermind.
  if (!executed || executed.isEmpty || executed.participantId !== event.subject.participantId || !isTrulyAlive(executed)) return accepted(after);
  const now = after.players[executed.id];
  if (!now || now.participantId !== executed.participantId || isTrulyAlive(now)) return accepted(after);
  const verdict = minstrelVerdict(before, executed, environment);
  if (verdict.kind !== "triggers") return accepted(after);
  const renew = (after.gameRuleFacts ?? []).some((fact) => fact.type === MINSTREL_EVERYONE_DRUNK);
  const result = planCapturedMinstrelFact(after, {
    intents: [...(renew ? [{ kind: "remove" as const, type: MINSTREL_EVERYONE_DRUNK }] : []), { kind: "apply", type: MINSTREL_EVERYONE_DRUNK }],
    context: { provenance: { sourcePlayer: verdict.source.id, sourceCharacter: verdict.source.actualRole } },
    resolutionId: eventId,
  });
  if (!result.ok) return { ok: false, message: result.message };
  return accepted(result.changed ? applyGameRuleFactPlan(after, result.plan) : after);
}

/**
 * The fact is tied to its execution (like the Mastermind's). While that Day's execution record is still held, a retraction or amendment of the
 * execution, or a correction that brings the executed player back to life, takes the fact away in the same commit (a correction History
 * record). Undo needs nothing here. A fact the Storyteller recorded by hand (no execution named) is theirs and is never reconciled.
 */
export function reconcileMinstrelDrunk(game: StorytellerLobbyRecord): MinstrelCaptureResult {
  if (game.phase !== "day" && game.phase !== "night") return accepted(game);
  const holds = (fact: GameRuleFactRecord): boolean => {
    if (!fact.resolutionId || fact.recordedAt.phase !== "day") return true;
    if (lifeEventCoverageAt(game, { phase: "day", day: fact.recordedAt.day }).status !== "covered") return true;
    const event = game.lifeEventWindow.events.find((event) => event.id === fact.resolutionId);
    if (!event || event.kind !== "execution" || event.outcome !== "died" || event.moment.day !== fact.recordedAt.day) return false;
    const subject = game.players[event.subject.playerId];
    return !!subject && !subject.isEmpty && subject.participantId === event.subject.participantId && !isTrulyAlive(subject);
  };
  const stale = (game.gameRuleFacts ?? []).filter((fact) => fact.type === MINSTREL_EVERYONE_DRUNK && !holds(fact));
  if (!stale.length) return accepted(game);
  const result = planGameRuleFactTransaction(game, { intents: stale.map((fact) => ({ kind: "remove" as const, type: fact.type })), correction: true });
  if (!result.ok) return { ok: false, message: result.message };
  if (!result.changed) return accepted(game);
  // A renewal replaced an earlier fact (its removal is in History under the renewing execution's id). When the renewing execution is taken
  // back, the earlier trigger still stands if its own execution does and its boundary has not passed: it is put back as it was.
  const now = currentLiveMoment(game);
  const restored: GameRuleFactRecord[] = [];
  for (const fact of stale) {
    let id = fact.resolutionId;
    for (let hops = 0; id && hops < 8; hops += 1) {
      const earlier = game.history.find((record): record is GameRuleFactHistoryRecord => record.category === "gameRuleFact"
        && record.ruleFactType === MINSTREL_EVERYONE_DRUNK && record.ruleFactOperation === "remove" && !record.correction && record.resolutionId === id);
      const item = earlier?.change.item;
      if (!item) break;
      if (item.expiresAt && now && momentOrdinal(item.expiresAt) <= momentOrdinal(now)) break;
      if (holds(item)) { restored.push(item); break; }
      id = item.resolutionId;
    }
  }
  if (!restored.length || !now) return accepted(applyGameRuleFactPlan(game, result.plan));
  const history: GameRuleFactHistoryRecord[] = restored.map((item) => cloneOwned({
    id: historyId(), category: "gameRuleFact" as const, moment: { ...now }, ruleFactType: item.type, ruleFactOperation: "apply" as const,
    change: { kind: "added" as const, item }, correction: true as const,
  }));
  return accepted(applyGameRuleFactPlan(game, { facts: [...result.plan.facts, ...restored], history: [...result.plan.history, ...history] }));
}

/**
 * PO decision Q5 A: the one Yes / No the Day card asks when today's execution killed a player the rules cannot settle as a Minion (a Recluse or
 * Spy) or a Minstrel's functioning is not recorded. Only while the Day is open, no fact answers it yet and a Minstrel is in play. Read from the
 * current game: the executed player's registration and the Minstrel's state are the ones the Storyteller sees now.
 */
export function minstrelQuestion(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): { executed: STPlayerRecord; reason: string } | null {
  if (game.phase !== "day") return null;
  if (gameRuleFactActive(game, MINSTREL_EVERYONE_DRUNK) || gameRuleFactActive(game, MINSTREL_NOT_TRIGGERED)) return null;
  const event = [...game.lifeEventWindow.events].reverse().find((event) => event.kind === "execution" && event.outcome === "died" && event.moment.phase === "day" && event.moment.day === game.day);
  if (!event) return null;
  const executed = game.players[event.subject.playerId];
  if (!executed || executed.isEmpty || executed.participantId !== event.subject.participantId || isTrulyAlive(executed)) return null;
  // The Minstrel's state is read as it is now (its sobriety could not have changed by the execution of someone else, except a Minion Minstrel
  // killed by it); the executed player counted as alive when it was dealt with.
  const verdict = minstrelVerdict({ ...game, players: { ...game.players, [executed.id]: { ...executed, alive: true } } }, executed, environment);
  return verdict.kind === "asks" ? { executed, reason: verdict.reason } : null;
}
