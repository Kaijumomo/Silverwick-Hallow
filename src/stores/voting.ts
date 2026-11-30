import { applyLifePlan, planLifeTransaction, type LifeIntent, type LifeRefusal } from "./lifeResolution";
import { planRecordedLifeOutcome } from "./deathResolution";
import { executionAdvice, executionChoiceFor, executionDeathKnown, executionSpendsAbility } from "./executionAdvice";
import { participantRefOf } from "./participants";
import { boundParticipant, createRulesQuery, type QueryAnswer, type RulesQueryEnvironment } from "./rulesQuery";
import type { CurrentParticipantRef, StorytellerLobbyRecord } from "./types";
import type { VoteResponse, VotingBinding, VotingDayState, VotingIntent, VotingRound } from "./votingTypes";
import { isCanonicalRole } from "@/data/canonical";
import { invalidateVotingLifeEvidence, planRemovedVotingReminders } from "./sourceAbilityLifecycle";
import { interactionCoverageEligibility } from "@/abilities/automationEligibility";
import { isTrulyAlive } from "./lifeState";
export type { VotingDayState, VotingIntent, VotingRound } from "./votingTypes";

export type VotingPlanResult = { ok: true; changed: boolean; game: StorytellerLobbyRecord; manualReason?: string } | LifeRefusal;
const refuse = (message: string): LifeRefusal => ({ ok: false, code: "refused", message });
const stale = (): LifeRefusal => ({ ok: false, code: "stale", message: "The voting context changed. Review the current round and try again." });
const canonical = (id: string, environment?: RulesQueryEnvironment): boolean => {
  const role = environment?.registry.get(id);
  return !!role && isCanonicalRole(role);
};

export type VirginNominationOutcome = { kind: "trigger" | "noExecution" } | { kind: "manual"; reason: string };
/** Qualification only: the caller separately checks first-use availability.
 * A pending first nomination has already consumed the ability in verified
 * cases, so abilityUsed is deliberately not a registration/impairment input.
 * https://wiki.bloodontheclocktower.com/Virgin */
export function virginNominationOutcome(game: StorytellerLobbyRecord, nominator: VotingBinding, nominee: VotingBinding, environment?: RulesQueryEnvironment): VirginNominationOutcome {
  const source = boundParticipant(game, nominee);
  const actor = boundParticipant(game, nominator);
  const manual = (reason: string): VirginNominationOutcome => ({ kind: "manual", reason });
  if (!environment || !source || !actor || !isTrulyAlive(source) || source.actualRole !== "virgin" || !canonical("virgin", environment))
    return manual("Resolve this first nomination using the official character instructions.");
  const query = createRulesQuery(game, environment);
  const coverage = interactionCoverageEligibility(query);
  if (coverage.kind === "manual") return coverage;
  if (query.modifierGate("virgin", ["voting", "registration", "death"]).kind !== "clear")
    return manual("A rule affecting this nomination needs Storyteller judgment.");
  const functioning = query.abilityFunctions(nominee);
  if (!functioning.known) return manual(functioning.reason);
  if (!functioning.value) return { kind: "noExecution" };
  const townsfolk = query.registersAsType(nominator, "townsfolk", "virgin");
  return townsfolk.known ? { kind: townsfolk.value ? "trigger" : "noExecution" } : manual(townsfolk.reason);
}

/** Shared preflight for the Night UI, selection planner and live vote weight.
 * Known false means an impaired invocation with no modifier; unknown requires
 * the entire character action to remain Manual. */
export function bureaucratActionEligibility(game: StorytellerLobbyRecord, source: VotingBinding, environment?: RulesQueryEnvironment): QueryAnswer<boolean> {
  const player = boundParticipant(game, source);
  if (!player || !isTrulyAlive(player) || player.actualRole !== "bureaucrat" || !environment || !canonical("bureaucrat", environment))
    return { known: false, reason: "This Bureaucrat action is not verified." };
  const query = createRulesQuery(game, environment);
  const coverage = interactionCoverageEligibility(query, ["bureaucrat"]);
  if (coverage.kind === "manual") return { known: false, reason: coverage.reason };
  if (query.modifierGate("bureaucrat", ["targeting", "voting"]).kind !== "clear")
    return { known: false, reason: "Run this Bureaucrat action manually, then continue to the next character." };
  return query.abilityFunctions(source);
}

export function freshVotingDay(day: number, coverage: "known" | "unknown" = "known"): VotingDayState {
  return { day, revision: 0, coverage, rounds: [], activeRoundId: null, block: null, modifiers: [] };
}
export function currentVotingState(game: StorytellerLobbyRecord): VotingDayState {
  if (game.voting?.day === game.day) return game.voting;
  const state = freshVotingDay(game.day, game.voting ? "known" : "unknown");
  state.modifiers = (game.voting?.modifiers ?? []).filter(m => m.appliesDay >= game.day);
  return state;
}
export function activeVotingRound(game: StorytellerLobbyRecord): VotingRound | null {
  const state = currentVotingState(game);
  return state.rounds.find(r => r.id === state.activeRoundId) ?? null;
}
export function currentVoter(game: StorytellerLobbyRecord): CurrentParticipantRef | null {
  const round = activeVotingRound(game);
  return round?.status === "voting" && !round.virginPending ? round.order[round.responses.length] ?? null : null;
}

/** Concurrent Life changes invalidate only the affected token refund. This
 * is persisted safety metadata, not a second authority for Life. Called by
 * the store for non-voting game mutations; restoring a full voting snapshot
 * (Undo/remote recovery) keeps that snapshot's matching evidence. */
export function reconcileVotingDependencies(previous: StorytellerLobbyRecord | null, next: StorytellerLobbyRecord): StorytellerLobbyRecord {
  if (!previous?.voting || previous.voting !== next.voting) return next;
  const voting = next.voting!;
  const modifiers = voting.modifiers.filter(m => {
    const source = boundParticipant(next, m.source);
    return m.appliesDay >= next.day && !!source && isTrulyAlive(source) && source.actualRole === "bureaucrat" && !!boundParticipant(next, m.target);
  });
  const rounds = invalidateVotingLifeEvidence(previous, next, voting.rounds);
  const changed = modifiers.length !== voting.modifiers.length || rounds.some((round, i) => round !== voting.rounds[i]);
  if (!changed) return next;
  const removed = voting.modifiers.filter(m => !modifiers.some(kept => kept.id === m.id));
  const cleanup = planRemovedVotingReminders(next, removed);
  // Validated live records produce only bound remove intents. Preserve the
  // original dependency state together if an invalid snapshot is supplied.
  if (!cleanup.ok) return next;
  return { ...cleanup.game, voting: { ...voting, rounds, modifiers, revision: voting.revision + 1 } };
}

const stableContextValue = (value: unknown): unknown => Array.isArray(value) ? value.map(stableContextValue)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, v]) => [key, stableContextValue(v)])) : value;
function tableStamp(game: StorytellerLobbyRecord, round: VotingRound, environment?: RulesQueryEnvironment): string {
  const table = game.seatOrder.map(id => {
    const p = game.players[id];
    const spentHere = round.responses.some(r => r.voter.participantId === p?.participantId && r.spentGhostVote && r.refundSafe);
    return [id, p?.participantId ?? null, p?.isEmpty ?? false, p?.alive ?? false, p?.isTraveler ?? false, spentHere ? true : p?.ghostVote ?? false];
  });
  // Pending first-nomination outcomes must not be reinterpreted after an
  // intervening character, source, impairment or modifier correction. This
  // uses the existing opaque context stamp, not another authoritative state.
  if (!round.virginPending) return JSON.stringify(table);
  const context: unknown[] = [table, game.scriptId, game.fabled, game.lorics, game.gameRuleFacts,
    Object.values(game.players).filter(p => !p.isEmpty).sort((a, b) => a.id.localeCompare(b.id)).map(p =>
      [p.id, p.participantId, p.actualRole, p.shownRole, p.packetEpoch, p.actualAlignment, p.abilityUsed, p.effects])];
  if (environment) {
    const ids = [...new Set([...Object.values(game.players).filter(p => !p.isEmpty).map(p => p.actualRole), ...game.fabled, ...game.lorics])].sort();
    context.push([ids.map(id => { const role = environment.registry.get(id); return [id, !!role && isCanonicalRole(role), role?.type]; }),
      environment.script?.characters.map(role => role.id).sort()]);
  }
  return JSON.stringify(stableContextValue(context));
}
export function votingContextChanged(game: StorytellerLobbyRecord, round: VotingRound, environment?: RulesQueryEnvironment): boolean {
  // Existing callers without a registry can still detect all Current State
  // changes; the authoritative planner additionally checks definition ownership.
  if (round.virginPending && !environment) {
    try {
      const recorded: unknown = JSON.parse(round.contextStamp);
      if (Array.isArray(recorded) && recorded.length === 7) return tableStamp(game, round) !== JSON.stringify(recorded.slice(0, 6));
    } catch { return true; }
  }
  return tableStamp(game, round, environment) !== round.contextStamp;
}

/** No Reminder labels, History, shown roles or player client input are rules sources. */
export function voteWeight(game: StorytellerLobbyRecord, voter: VotingBinding, environment?: RulesQueryEnvironment): { known: true; value: number } | { known: false; reason: string } {
  const modifiers = currentVotingState(game).modifiers.filter(m => m.appliesDay === game.day && m.target.participantId === voter.participantId);
  for (const modifier of modifiers) {
    const source = boundParticipant(game, { playerId: modifier.source.playerId, participantId: modifier.source.participantId });
    if (!source || !isTrulyAlive(source) || source.actualRole !== "bureaucrat") continue;
    if (!environment) return { known: false, reason: "Review the Bureaucrat's ability before counting this vote." };
    if (!canonical("bureaucrat", environment)) return { known: false, reason: "This Bureaucrat definition is not verified. Choose the vote contribution explicitly." };
    const functions = bureaucratActionEligibility(game, { playerId: source.id, participantId: source.participantId! }, environment);
    if (!functions.known) return functions;
    if (functions.value) return { known: true, value: 3 };
  }
  return { known: true, value: 1 };
}

function snapshot(game: StorytellerLobbyRecord, binding: VotingBinding): CurrentParticipantRef | null {
  if (!boundParticipant(game, binding)) return null;
  const ref = participantRefOf(game, binding.playerId);
  return ref?.kind === "participant" ? ref : null;
}
function life(game: StorytellerLobbyRecord, intents: LifeIntent[], environment?: RulesQueryEnvironment): VotingPlanResult {
  if (!intents.length) return { ok: true, changed: false, game };
  if (intents.length === 1 && intents[0]?.kind === "execution") {
    const only = intents[0];
    // LS-1: a Fool that survives its first death spends its ability, recorded in the same transaction as the execution.
    const spend = only.outcome === "survived" && executionSpendsAbility(game, only.playerId, environment);
    return planRecordedLifeOutcome(game, { intents: spend ? [only, { kind: "useAbility", playerId: only.playerId }] : [only] }, environment);
  }
  const result = planLifeTransaction(game, { intents }, undefined, environment);
  return !result.ok ? result : { ok: true, changed: result.changed, game: result.changed ? applyLifePlan(game, result.plan) : game };
}
function recompute(state: VotingDayState): void {
  state.block = null;
  for (const round of state.rounds) {
    round.tally = round.responses.reduce((n, r) => n + r.weight, 0);
    if (round.status === "voting" || round.status === "abandoned" || round.result === "virgin") continue;
    if (round.mode === "exile") { round.result = round.tally >= round.threshold ? "exilePassed" : "exileFailed"; continue; }
    if (round.tally < round.threshold || (state.block && round.tally < state.block.tally)) { round.result = "belowThreshold"; continue; }
    if (state.block && round.tally === state.block.tally) {
      round.result = "tie";
      state.block = { nominee: null, tally: round.tally, roundId: round.id };
    } else {
      round.result = "block";
      state.block = { nominee: round.nominee, tally: round.tally, roundId: round.id };
    }
  }
}
function advanceCursor(game: StorytellerLobbyRecord, round: VotingRound): void {
  if (round.virginPending || round.status !== "voting") return;
  while (round.responses.length < round.order.length) {
    const ref = round.order[round.responses.length]!;
    const player = boundParticipant(game, { playerId: ref.playerId, participantId: ref.participantId });
    // A departed/replaced participant is deliberately skipped, never rebound.
    if (player && (round.mode === "exile" || player.alive || player.ghostVote)) break;
    round.responses.push({ voter: ref, choice: "skipped", weight: 0, spentGhostVote: false, refundSafe: false, lifeSafe: true });
  }
  if (round.responses.length === round.order.length) round.status = "outcome";
}

/** Pure, bounded coordinator. The caller owns one persistence preflight and commit. */
export function planVoting(game: StorytellerLobbyRecord, intent: VotingIntent, environment?: RulesQueryEnvironment): VotingPlanResult {
  if (!intent || typeof intent !== "object" || game.code !== intent.code || game.day !== intent.day) return stale();
  const before = currentVotingState(game);
  if (before.revision !== intent.expectedRevision) return stale();
  const modifierAction = intent.kind === "bureaucrat" || intent.kind === "removeModifier";
  if (game.phase !== "day" && !(modifierAction && game.phase === "night")) return refuse("Voting is available during the Day.");
  const state: VotingDayState = JSON.parse(JSON.stringify(before));
  let next = game;
  let manualReason: string | undefined;
  const commit = (): VotingPlanResult => {
    // Life composed by voting (notably exile) also invalidates earlier
    // responses' evidence. The response intentionally corrected right now
    // receives the freshly validated evidence built below.
    const reconciled = reconcileVotingDependencies(game, next);
    for (const round of state.rounds) for (const response of round.responses) {
      if (intent.kind === "correctResponse" && intent.roundId === round.id && intent.voter.participantId === response.voter.participantId) continue;
      const prior = reconciled.voting?.rounds.find(r => r.id === round.id)?.responses.find(r => r.voter.participantId === response.voter.participantId);
      if (prior && !prior.lifeSafe) { response.lifeSafe = false; response.refundSafe = false; }
    }
    state.modifiers = state.modifiers.filter(m => {
      const source = boundParticipant(next, m.source);
      return m.appliesDay >= game.day && !!source && isTrulyAlive(source) && source.actualRole === "bureaucrat" && !!boundParticipant(next, m.target);
    });
    recompute(state);
    state.revision++;
    const removed = (game.voting?.modifiers ?? []).filter(m => !state.modifiers.some(kept => kept.id === m.id));
    const cleanup = planRemovedVotingReminders(next, removed);
    if (!cleanup.ok) return refuse(cleanup.message);
    return { ok: true, changed: true, game: { ...cleanup.game, voting: state }, ...(manualReason ? { manualReason } : {}) };
  };
  if (intent.kind === "bureaucrat") {
    const source = snapshot(game, intent.source); const target = snapshot(game, intent.target);
    const player = boundParticipant(game, intent.source);
    if (!source || !target) return stale();
    if (source.participantId === target.participantId) return refuse("The Bureaucrat must choose another player.");
    // BM-4c: not applied through the ability coordinator, so the Goon's rule is the Storyteller's, by hand (as the Butler's pick).
    if (boundParticipant(game, intent.target)?.actualRole === "goon") return refuse("The chosen player is the Goon: the Goon's rule (the first player to choose them is drunk until dusk) is resolved by hand.");
    if (player?.actualRole !== "bureaucrat" || !isTrulyAlive(player)) return refuse("Choose a living current Bureaucrat as the source.");
    if (!canonical("bureaucrat", environment)) return refuse("This character is not the verified Bureaucrat. Use an explicit voting adjustment instead.");
    const functioning = bureaucratActionEligibility(game, intent.source, environment);
    if (!functioning.known)
      return refuse("Run this Bureaucrat action manually, then continue to the next character.");
    if (!intent.modifierId || intent.modifierId.length > 200) return refuse("Invalid modifier identity.");
    if (state.modifiers.some(m => m.id === intent.modifierId)) return refuse("That modifier already exists.");
    state.modifiers = state.modifiers.filter(m => m.source.participantId !== source.participantId || m.appliesDay !== game.day);
    if (state.modifiers.length >= 20) return refuse("At most 20 voting modifiers can be recorded.");
    if (functioning.value) state.modifiers.push({ id: intent.modifierId, kind: "bureaucrat", source, target, appliesDay: game.day });
    return commit();
  }
  if (intent.kind === "removeModifier") {
    if (!state.modifiers.some(m => m.id === intent.modifierId)) return { ok: true, changed: false, game };
    state.modifiers = state.modifiers.filter(m => m.id !== intent.modifierId);
    return commit();
  }
  if (intent.kind === "execution") {
    if (game.lifeEventWindow.events.some(e => e.kind === "execution" && e.moment.day === game.day))
      return refuse("An execution has already occurred today. Use the existing Life controls for an exceptional correction.");
    const active = state.rounds.find(r => r.id === state.activeRoundId);
    if (active && (active.status !== "outcome" || active.mode !== "nomination")) return refuse("Finish the current vote before recording an execution.");
    if (active && votingContextChanged(game, active, environment)) return stale();
    if (!snapshot(game, intent.target)) return stale();
    const planned = life(game, [{ kind: "execution", playerId: intent.target.playerId, outcome: intent.outcome, confirmations: intent.confirmations }], environment);
    if (!planned.ok) return planned;
    next = planned.game;
    manualReason = planned.manualReason;
    if (active) { active.status = "acknowledged"; state.activeRoundId = null; }
    return commit();
  }
  if (intent.kind === "begin") {
    if (state.activeRoundId) return refuse("Finish or abandon the current vote first.");
    if (state.coverage === "unknown" && !intent.confirmUnknown) return refuse("Earlier nominations today are unknown. Confirm their eligibility before beginning.");
    if (!intent.roundId || intent.roundId.length > 200 || state.rounds.some(r => r.id === intent.roundId)) return refuse("Use a new round identity.");
    if (state.rounds.length >= 100) return refuse("This Day has reached its 100-round recording limit.");
    const nominator = snapshot(game, intent.nominator); const nominee = snapshot(game, intent.nominee);
    if (!nominator || !nominee) return stale();
    const from = boundParticipant(game, intent.nominator)!; const to = boundParticipant(game, intent.nominee)!;
    if (intent.mode !== "nomination" && intent.mode !== "exile") return refuse("Choose a nomination or exile.");
    if (intent.mode === "nomination") {
      if (game.lifeEventWindow.events.some(e => e.kind === "execution" && e.moment.day === game.day)) return refuse("An execution has already occurred today. Continue to Night or use the existing exceptional Life controls.");
      if (!from.alive) return refuse("Only a living player can nominate.");
      if (to.isTraveler) return refuse("Use exile for a Traveler.");
      if (state.rounds.some(r => r.mode === "nomination" && r.nominator.participantId === nominator.participantId)) return refuse("This player has already nominated today.");
      if (state.rounds.some(r => r.mode === "nomination" && r.nominee.participantId === nominee.participantId)) return refuse("This player has already been nominated today.");
    } else {
      if (!to.isTraveler || !to.alive) return refuse("Choose a living Traveler to exile.");
      if (state.rounds.some(r => r.mode === "exile" && r.nominee.participantId === nominee.participantId)) return refuse("This Traveler has already faced exile today.");
    }
    const seated = game.seatOrder.flatMap(id => { const r = participantRefOf(game, id); return r?.kind === "participant" ? [r] : []; });
    if (!seated.length || seated.length > 20) return refuse("Voting supports 1–20 occupied seats.");
    const pivot = seated.findIndex(p => p.participantId === nominee.participantId);
    if (pivot < 0) return stale();
    const order = [...seated.slice(pivot + 1), ...seated.slice(0, pivot + 1)];
    const alive = seated.filter(p => game.players[p.playerId]!.alive).length;
    const round: VotingRound = {
      id: intent.roundId, mode: intent.mode, nominator, nominee, order, responses: [],
      threshold: Math.max(1, intent.mode === "exile" ? Math.ceil(seated.length / 2) : Math.ceil(alive / 2)),
      status: "voting", result: null, tally: 0,
      virginPending: intent.mode === "nomination" && isTrulyAlive(to) && to.actualRole === "virgin" && canonical("virgin", environment) && !to.abilityUsed, contextStamp: "",
      executionEventIds: game.lifeEventWindow.events.filter(e => e.kind === "execution" && e.moment.day === game.day).map(e => e.id),
    };
    // Verified non-triggers need no extra interaction. A trigger waits only
    // for the Storyteller's actual death outcome; uncertain interactions stay
    // wholly manual until the existing explicit Virgin resolution is used.
    if (round.virginPending) {
      const outcome = virginNominationOutcome(game, intent.nominator, intent.nominee, environment);
      if (outcome.kind !== "manual") {
        const planned = life(next, [{ kind: "useAbility", playerId: to.id }], environment);
        if (!planned.ok) return planned;
        next = planned.game;
        if (outcome.kind === "noExecution") round.virginPending = false;
        // The Storyteller screens ask for this: when the rules positively establish that the execution kills the Townsfolk nominator (no Fool,
        // sober Sailor, Pacifist in play or unknown protection), the execution is recorded in this same commit, so nothing is left to ask and
        // one Undo reverses everything. A planner confirmation (an additional execution) or a manual reason keeps the explicit Virgin question.
        if (intent.autoVirgin && outcome.kind === "trigger" && !executionAdvice(next, intent.nominator.playerId, environment)
          && !executionChoiceFor(next, intent.nominator.playerId, environment).length && executionDeathKnown(next, intent.nominator.playerId, environment)) {
          const executed = life(next, [{ kind: "execution", playerId: intent.nominator.playerId, outcome: "died" }], environment);
          if (executed.ok && !executed.manualReason) { next = executed.game; round.virginPending = false; round.status = "outcome"; round.result = "virgin"; }
        }
      }
    }
    state.rounds.push(round); state.activeRoundId = round.id;
    round.contextStamp = tableStamp(next, round, environment);
    if (round.contextStamp.length > 12000) return refuse("This nomination's context exceeds the recording limit. Resolve the character interaction manually using the existing Life controls.");
    advanceCursor(next, round);
    return commit();
  }
  const round = state.rounds.find(r => r.id === intent.roundId);
  if (!round || (intent.kind !== "correctResponse" && state.activeRoundId !== round.id)) return stale();
  const laterExecution = game.lifeEventWindow.events.some(e => e.kind === "execution" && e.moment.day === game.day && !round.executionEventIds.includes(e.id));
  if (laterExecution && (intent.kind === "correctResponse" || intent.kind === "undoLast" || intent.kind === "respond" || intent.kind === "virgin")) return refuse("An execution followed this vote. Review the execution through Life correction before changing earlier voting.");
  if (intent.kind === "correctResponse" && round.mode === "exile" && game.lifeEventWindow.events.some(e => e.kind === "exile" && e.moment.day === game.day && e.subject.participantId === round.nominee.participantId)) return refuse("This exile has already been resolved. Review its Life outcome before correcting the supporting vote.");
  if (intent.kind === "acknowledgeContext") {
    if (round.status !== "voting" && round.status !== "outcome") return stale();
    if (round.virginPending && votingContextChanged(game, round, environment))
      return refuse("The first nomination changed before its outcome was recorded. Undo the intervening change or resolve it through the existing Life controls; it cannot be reinterpreted automatically.");
    const seated = Object.values(game.players).filter(p => !p.isEmpty);
    round.threshold = Math.max(1, round.mode === "exile" ? Math.ceil(seated.length / 2) : Math.ceil(seated.filter(p => p.alive).length / 2));
    round.contextStamp = tableStamp(game, round, environment);
    advanceCursor(game, round);
    return commit();
  }
  // Corrections must not implicitly acknowledge an active round's changed
  // table: only acknowledgeContext refreshes its threshold and skips a
  // departed current voter. Historical rounds retain their recorded
  // threshold; their corrections still pass the identity/Life checks.
  if (intent.kind !== "abandon" && state.activeRoundId === round.id && votingContextChanged(game, round, environment)) return { ok: false, code: "stale", message: "The table changed during this vote. Review and acknowledge the updated voting context first." };
  if (intent.kind === "acknowledge") {
    if (round.status !== "outcome") return refuse("Record every eligible response first.");
    round.status = "acknowledged"; state.activeRoundId = null;
    return commit();
  }
  if (intent.kind === "abandon") {
    round.status = "abandoned"; round.virginPending = false; state.activeRoundId = null;
    return commit();
  }
  if (intent.kind === "virgin") {
    if (!round.virginPending) return refuse("There is no pending first Virgin nomination.");
    if (!snapshot(game, round.nominee) || !snapshot(game, round.nominator)) return stale();
    if (game.players[round.nominee.playerId]?.actualRole !== "virgin") return stale();
    const qualification = virginNominationOutcome(game, round.nominator, round.nominee, environment);
    if (qualification.kind === "trigger" && !intent.execute) return refuse("This functioning Virgin executes the Townsfolk nominator. Record whether they died, or correct the game through Undo.");
    if (qualification.kind === "noExecution" && intent.execute) return refuse("This nomination does not trigger the Virgin's execution ability.");
    // Consumption for a manual interaction belongs to the explicit resolution,
    // never to an incomplete automatic outcome. Plan both before committing.
    if (!game.players[round.nominee.playerId]!.abilityUsed) {
      const consumed = life(next, [{ kind: "useAbility", playerId: round.nominee.playerId }], environment);
      if (!consumed.ok) return consumed;
      next = consumed.game;
    }
    const intents: LifeIntent[] = [];
    if (intent.execute) {
      if (!intent.outcome) return refuse("Choose the actual execution outcome.");
      intents.push({ kind: "execution", playerId: round.nominator.playerId, outcome: intent.outcome, confirmations: intent.confirmations });
    }
    const planned = life(next, intents, environment); if (!planned.ok) return planned;
    next = planned.game; manualReason = planned.manualReason; round.virginPending = false;
    if (intent.execute) { round.status = "outcome"; round.result = "virgin"; }
    else advanceCursor(next, round);
    round.contextStamp = tableStamp(next, round, environment);
    return commit();
  }
  if (intent.kind === "exileOutcome") {
    if (round.mode !== "exile" || round.status !== "outcome" || round.result !== "exilePassed") return refuse("This exile has not passed.");
    if (!snapshot(game, round.nominee)) return stale();
    const planned = life(game, [{ kind: "exile", playerId: round.nominee.playerId, outcome: intent.outcome }], environment);
    if (!planned.ok) return planned;
    next = planned.game; round.status = "acknowledged"; state.activeRoundId = null;
    return commit();
  }
  if (round.virginPending) return refuse("Resolve the Virgin's first nomination before voting.");
  if (intent.kind === "undoLast") {
    let index = round.responses.length - 1;
    while (index >= 0 && round.responses[index]!.choice === "skipped") index--;
    if (index < 0) return refuse("No response has been recorded.");
    const response = round.responses[index]!;
    if (response.spentGhostVote) {
      if (!response.refundSafe) return refuse("This player's Life changed after the vote. Correct the token separately before changing this response.");
      if (!snapshot(game, response.voter)) return stale();
      const planned = life(game, [{ kind: "restoreGhostVote", playerId: response.voter.playerId }], environment);
      if (!planned.ok) return planned; next = planned.game;
    }
    round.responses = round.responses.slice(0, index); round.status = "voting"; round.result = null;
    round.contextStamp = tableStamp(next, round, environment);
    // Do not skip the response just undone; it remains the current voter.
    return commit();
  }
  if (intent.kind !== "respond" && intent.kind !== "correctResponse") return refuse("Unknown voting action.");
  if (intent.choice !== "yes" && intent.choice !== "no") return refuse("Choose Yes or No.");
  const voter = snapshot(game, intent.voter); if (!voter) return stale();
  let index = round.responses.length;
  if (intent.kind === "correctResponse") {
    index = round.responses.findIndex(r => r.voter.participantId === voter.participantId);
    if (index < 0 || round.responses[index]!.choice === "skipped") return refuse("There is no accepted response to correct.");
  } else if (round.status !== "voting" || round.order[index]?.participantId !== voter.participantId) return stale();
  const old = round.responses[index];
  if (intent.kind === "correctResponse" && old && !old.lifeSafe) return refuse("This player's Life changed after the recorded response. Review that change before correcting earlier voting.");
  const player = boundParticipant(game, intent.voter)!;
  if (round.mode === "nomination" && !player.alive && !player.ghostVote && !old?.spentGhostVote) return refuse("This player's dead vote is already spent.");
  let weight = 0;
  if (intent.choice === "yes") {
    const derived = round.mode === "exile" ? { known: true as const, value: 1 } : voteWeight(game, intent.voter, environment);
    if (intent.weightOverride !== undefined && (!Number.isInteger(intent.weightOverride) || intent.weightOverride < -20 || intent.weightOverride > 20)) return refuse("Use a vote weight between -20 and 20.");
    if (round.mode === "exile" && intent.weightOverride !== undefined && intent.weightOverride !== 1) return refuse("Exile support is always one per participant.");
    if (!derived.known && intent.weightOverride === undefined) return refuse(derived.reason);
    weight = intent.weightOverride ?? (derived.known ? derived.value : 1);
  }
  const spend = round.mode === "nomination" && intent.choice === "yes" && !player.alive;
  if (old?.spentGhostVote && !old.refundSafe && !spend) return refuse("This player's Life changed after the vote. Correct the token separately before changing this response.");
  const intents: LifeIntent[] = [];
  if (old?.spentGhostVote && !spend) intents.push({ kind: "restoreGhostVote", playerId: player.id });
  if (spend && !old?.spentGhostVote) intents.push({ kind: "spendGhostVote", playerId: player.id });
  const planned = life(game, intents, environment); if (!planned.ok) return planned; next = planned.game;
  const response: VoteResponse = { voter: old?.voter ?? voter, choice: intent.choice, weight, spentGhostVote: spend, refundSafe: spend && (old?.spentGhostVote ? old.refundSafe : true), lifeSafe: true };
  if (old && JSON.stringify(old) === JSON.stringify(response)) return { ok: true, changed: false, game };
  round.responses[index] = response;
  round.contextStamp = tableStamp(next, round, environment);
  if (intent.kind === "respond") advanceCursor(next, round);
  return commit();
}
