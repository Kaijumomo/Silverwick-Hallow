import { isCanonicalRole } from "@/data/canonical";
import { applyEffectPlan, planEffectTransaction, type EffectPlan } from "./effectResolution";
import { applyReminderPlan, planReminderTransaction, type ReminderPlan } from "./reminderResolution";
import { historyId } from "./history";
import { isTrulyAlive } from "./lifeState";
import { planButlerReminderCleanup } from "./butlerReminders";
import type { RulesQueryEnvironment } from "./rulesQuery";
import type { CurrentParticipantRef, ParticipantId, StorytellerLobbyRecord } from "./types";
import type { VotingModifier, VotingRound } from "./votingTypes";

/** Mechanical life of a possibly missing seat (a hidden life counts as alive: the Vigormortis keeps its Minion's ability while it lives on). */
const isLiving = (player: StorytellerLobbyRecord["players"][string] | undefined): boolean => !!player && isTrulyAlive(player);

/** One shared comparison for Life evidence, including ordered transitions
 * whose final alive/dead value happens to equal their starting value. */
export function invalidateVotingLifeEvidence(previous: StorytellerLobbyRecord, next: StorytellerLobbyRecord, rounds: VotingRound[]): VotingRound[] {
  const stamp = (game: StorytellerLobbyRecord, ref: CurrentParticipantRef) => {
    const seated = game.players[ref.playerId];
    const player = seated && !seated.isEmpty && seated.participantId === ref.participantId ? seated : undefined;
    return JSON.stringify([player?.alive, player?.ghostVote, player?.exiled,
      game.lifeEventWindow.events.filter(e => e.subject.participantId === ref.participantId)]);
  };
  return rounds.map(round => {
    const responses = round.responses.map(response => response.lifeSafe && stamp(previous, response.voter) !== stamp(next, response.voter)
      ? { ...response, refundSafe: false, lifeSafe: false } : response);
    return responses.some((response, i) => response !== round.responses[i]) ? { ...round, responses } : round;
  });
}

/** Ephemeral composition of existing domain plans, never persisted. */
export type SourceAbilityLossPlan = {
  effects: EffectPlan[];
  reminders: ReminderPlan[];
  removedVotingModifiers: string[];
};

/** Only explicitly linked Bureaucrat notation follows its modifier. A matching
 * label, source or artwork alone is never mechanical authority. */
export function planRemovedVotingReminders(game: StorytellerLobbyRecord, removed: readonly VotingModifier[], nextHistoryId = historyId):
  { ok: true; game: StorytellerLobbyRecord; plans: ReminderPlan[] } | { ok: false; message: string } {
  let working = game;
  const plans: ReminderPlan[] = [];
  for (const modifier of removed) {
    const target = working.players[modifier.target.playerId];
    const reminderId = `voting-${modifier.id}`;
    if (!target || target.isEmpty || target.participantId !== modifier.target.participantId || !target.reminders.some(r => r.id === reminderId)) continue;
    const result = planReminderTransaction(working, { intents: [{ kind: "remove", target: { playerId: target.id, participantId: target.participantId }, reminderId }] },
      { historyId: nextHistoryId, reminderId: () => "unused" });
    if (!result.ok) return result;
    if (result.changed) { plans.push(result.plan); working = applyReminderPlan(working, result.plan); }
  }
  return { ok: true, game: working, plans };
}

/** Official Abilities: death and changing character end these persistent
 * abilities; temporary impairment only changes derived applicability. This
 * narrow policy intentionally covers no other character or effect type.
 * `characterChange`: the loss is a change of character (not a death or a resurrection). The Sweetheart's DRUNK ends only then:
 * "This ability works while the Sweetheart is dead" (SV-1b). The Philosopher's gained ability ends the same way (SV-3a).
 * https://wiki.bloodontheclocktower.com/Abilities */
export function planSourceAbilityLoss(
  game: StorytellerLobbyRecord,
  lostIn: ReadonlySet<ParticipantId>,
  environment: RulesQueryEnvironment | undefined,
  nextHistoryId: () => string,
  resolutionId?: string,
  characterChange = false,
): { ok: true; plan: SourceAbilityLossPlan } | { ok: false; message: string } {
  let working = game;
  const effects: EffectPlan[] = [];
  // A Minion the Vigormortis just killed keeps its ability: dying does not end what it sourced (its HAS ABILITY Effect, held
  // while that Vigormortis lives, is checked against the pre-death state of this very plan).
  const keeps = (id: ParticipantId): boolean => Object.values(game.players).some((holder) => !holder.isEmpty && holder.participantId === id &&
    holder.effects.some((effect) => effect.type === "retainsAbility" && effect.state === "active" && effect.sourceCharacter === "vigormortis" &&
      effect.sourceParticipant?.kind === "participant" && game.players[effect.sourceParticipant.playerId]?.participantId === effect.sourceParticipant.participantId &&
      isLiving(game.players[effect.sourceParticipant.playerId]) && lostIn.has(id) && !lostIn.has(effect.sourceParticipant.participantId)));
  const lost: ReadonlySet<ParticipantId> = new Set([...lostIn].filter((id) => !keeps(id)));
  for (const player of Object.values(game.players)) {
    if (player.isEmpty || !player.participantId) continue;
    for (const effect of player.effects) {
      const source = effect.sourceParticipant;
      if (source?.kind !== "participant" || !lost.has(source.participantId)) continue;
      const sourcePlayer = game.players[source.playerId];
      if (!sourcePlayer || sourcePlayer.isEmpty || sourcePlayer.participantId !== source.participantId) continue;
      // A protected-baseline save may retain an old sourced effect after an
      // earlier character change. Any new source ability transition ends that
      // residue too; requiring the current role to match would revive it when
      // the source changes back to the recorded character.
      // BM-5c: the Pukka's POISONED (the pending victim, and a dead victim's until-dawn poison) ends with the Pukka's ability: a Pukka that dies or
      // changes character takes its poison and its pending death away ("a new Pukka starts with no victim").
      const supported = effect.sourceCharacter === "poisoner" && effect.type === "poisoned" || effect.sourceCharacter === "pukka" && effect.type === "poisoned" || effect.sourceCharacter === "monk" && effect.type === "safeFromDemon" ||
        effect.sourceCharacter === "innkeeper" && (effect.type === "cannotDie" || effect.type === "drunk") ||
        effect.sourceCharacter === "vigormortis" && (effect.type === "poisoned" || effect.type === "retainsAbility") || effect.sourceCharacter === "witch" && effect.type === "witchCurse" ||
        // SV-4a: the Cerenovus's MAD applies only while it functions, so a Cerenovus that dies or changes character takes it away (a
        // Vigormortis-kept Cerenovus is excluded above, like the Witch).
        effect.sourceCharacter === "cerenovus" && effect.type === "mad" ||
        effect.sourceCharacter === "devilsadvocate" && effect.type === "survivesExecution" ||
        // BM-1b: the Sailor's DRUNK ends with the Sailor's ability ("abilities are lost immediately on death, poisoning, or drunkenness").
        effect.sourceCharacter === "sailor" && effect.type === "drunk" ||
        // BM-4a: the Courtier's DRUNK ends with the Courtier's ability (death or a change of character), like the Sailor's.
        effect.sourceCharacter === "courtier" && effect.type === "drunk" ||
        // BM-4c: the Goon's DRUNK ends with the Goon's ability (death or a change of character), like the Sailor's.
        effect.sourceCharacter === "goon" && effect.type === "drunk" ||
        characterChange && effect.sourceCharacter === "sweetheart" && effect.type === "drunk" ||
        // SV-3a: a Philosopher who changes character no longer has what it gained ("They do not become that character"; a new
        // Philosopher starts fresh). Death does not end it: a gained ability that works while dead still works.
        characterChange && effect.sourceCharacter === "philosopher" && effect.type === "gainedAbility" ||
        // SV-5f: a Juggler who changes character before their Night has no ability to learn the count, so the guesses (and their CORRECT
        // tokens) go. Death does not end them: the dead Juggler simply does not wake, and they expire at dawn (the Cannibal jinx may read them).
        characterChange && effect.sourceCharacter === "juggler" && (effect.type === "jugglerGuess" || effect.type === "jugglerGuessesDone");
      const definition = effect.sourceCharacter ? environment?.registry.get(effect.sourceCharacter) : undefined;
      if (!supported || !definition || !isCanonicalRole(definition)) continue;
      const result = planEffectTransaction(working, { intents: [{ kind: "remove", target: { playerId: player.id, participantId: player.participantId }, effectId: effect.id }],
        ...(resolutionId ? { resolutionId } : {}), context: { provenance: { reason: "Source ability ended" } } },
      { historyId: nextHistoryId, effectId: () => "unused" });
      if (!result.ok) return result;
      if (result.changed) { effects.push(result.plan); working = applyEffectPlan(working, result.plan); }
    }
  }
  // BM-5b: the Po's 3 ATTACKS sits on the Po's own seat with no source, so it goes with the Po's character ("a new Po starts uncharged").
  // A death keeps it (a dead Po does not wake, and the Professor's resurrection finds the Po as it was).
  if (characterChange) {
    for (const player of Object.values(working.players)) {
      if (player.isEmpty || !player.participantId || !lost.has(player.participantId)) continue;
      for (const effect of player.effects.filter((candidate) => candidate.type === "poCharged")) {
        const result = planEffectTransaction(working, { intents: [{ kind: "remove", target: { playerId: player.id, participantId: player.participantId }, effectId: effect.id }],
          ...(resolutionId ? { resolutionId } : {}), context: { provenance: { reason: "Source ability ended" } } },
        { historyId: nextHistoryId, effectId: () => "unused" });
        if (!result.ok) return result;
        if (result.changed) { effects.push(result.plan); working = applyEffectPlan(working, result.plan); }
      }
    }
  }
  const removed = (game.voting?.modifiers ?? []).filter(m => lost.has(m.source.participantId));
  const reminders = planRemovedVotingReminders(working, removed, nextHistoryId);
  if (!reminders.ok) return reminders;
  const butler = planButlerReminderCleanup(reminders.game, lost, nextHistoryId, resolutionId);
  if (!butler.ok) return butler;
  return { ok: true, plan: { effects, reminders: [...reminders.plans, ...butler.plans], removedVotingModifiers: removed.map(m => m.id) } };
}

export function applySourceAbilityLossPlan(game: StorytellerLobbyRecord, plan?: SourceAbilityLossPlan, previous: StorytellerLobbyRecord = game): StorytellerLobbyRecord {
  if (!plan) return game;
  let next = game;
  for (const effect of plan.effects) next = applyEffectPlan(next, effect);
  for (const reminder of plan.reminders) next = applyReminderPlan(next, reminder);
  if (next.voting && plan.removedVotingModifiers.length) next = { ...next, voting: { ...next.voting,
    rounds: invalidateVotingLifeEvidence(previous, next, next.voting.rounds),
    modifiers: next.voting.modifiers.filter(m => !plan.removedVotingModifiers.includes(m.id)), revision: next.voting.revision + 1 } };
  return next;
}
