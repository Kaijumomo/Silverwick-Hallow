import { isCanonicalRole } from "@/data/canonical";
import type { RoleRegistry } from "@/data/roleRegistry";
import { applyReminderPlan, planReminderTransaction, type ReminderIntent } from "./reminderResolution";
import type { ReminderRecord, STPlayerRecord, StorytellerLobbyRecord } from "./types";

/** The once-per-game characters whose spent ability is noted with their own official reminder token. */
const USED_LABEL: Record<string, string> = { virgin: "No Ability", slayer: "No Ability", professor: "No Ability", assassin: "No Ability", fool: "No Ability", golem: "May Not Nominate",
  // SV-5b: "mark them with the NO ABILITY reminder" (https://wiki.bloodontheclocktower.com/Seamstress).
  seamstress: "No Ability",
  // SV-5e: "The Artist loses their ability - mark them with NO ABILITY" (https://wiki.bloodontheclocktower.com/Artist).
  artist: "No Ability",
  // BM-4a: the Courtier "loses their ability - mark them with NO ABILITY" at dusk when the DRUNK 3 comes off (PO decision 2026-11-30),
  // or at once when the use made nobody drunk. See `planAbilityUseReminders`.
  courtier: "No Ability" };
/** Characters whose NO ABILITY goes on later than the use (see planAbilityUseReminders). */
const DEFERRED_NOTATION = new Set(["courtier"]);
const supported = (role: string) => role in USED_LABEL;
/** An active DRUNK this Courtier gave: the three nights and three days are not over. */
const courtierDrunkLasts = (game: StorytellerLobbyRecord, courtier: STPlayerRecord): boolean =>
  Object.values(game.players).some(holder => !holder.isEmpty && holder.effects.some(effect => effect.type === "drunk" &&
    effect.sourceCharacter === "courtier" && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === courtier.participantId));
export const abilityUseReminderId = (player: STPlayerRecord) =>
  `ability-use:${JSON.stringify([player.participantId, player.actualRole, player.packetEpoch ?? null])}`;

/** Exact generated notation ownership, never an ability-availability query. */
export const ownsAbilityUseReminder = (player: STPlayerRecord, reminder: ReminderRecord) =>
  supported(player.actualRole) && reminder.id === abilityUseReminderId(player)
  && reminder.sourceCharacter === player.actualRole && reminder.sourceParticipant?.kind === "participant"
  && reminder.sourceParticipant.participantId === player.participantId && reminder.sourceParticipant.playerId === player.id;

/** Reflect accepted Life use/reset and Role identity transitions through the
 * existing notation planner. Removed notation stays removed until a new use;
 * no reminder is read to decide whether an ability can function or be spent. */
export function planAbilityUseReminders(previous: StorytellerLobbyRecord, next: StorytellerLobbyRecord, registry?: RoleRegistry | null):
  { ok: true; game: StorytellerLobbyRecord } | { ok: false; message: string } {
  const intents: ReminderIntent[] = [];
  for (const old of Object.values(previous.players)) {
    const player = next.players[old.id];
    if (!old.participantId || !player?.participantId || player.isEmpty || player.participantId !== old.participantId) continue;
    const changedIdentity = old.actualRole !== player.actualRole || old.packetEpoch !== player.packetEpoch;
    if (changedIdentity || !player.abilityUsed) {
      const owned = player.reminders.find(reminder => ownsAbilityUseReminder(old, reminder));
      if (owned) intents.push({ kind: "remove", target: { playerId: player.id, participantId: player.participantId }, reminderId: owned.id });
    }
    const definition = registry?.get(player.actualRole);
    const deferred = DEFERRED_NOTATION.has(player.actualRole);
    // The Courtier's token goes on at the use only when it made nobody drunk, else when the last DRUNK is gone (expired, or its source lost).
    const lastedBefore = deferred && courtierDrunkLasts(previous, old);
    const due = deferred ? player.abilityUsed && !changedIdentity && !courtierDrunkLasts(next, player) && (!old.abilityUsed || lastedBefore)
      : !old.abilityUsed && player.abilityUsed;
    if (due && !(deferred && player.reminders.some(reminder => reminder.id === abilityUseReminderId(player))) && supported(player.actualRole) && definition && isCanonicalRole(definition)) {
      const source = { playerId: player.id, participantId: player.participantId };
      intents.push({ kind: "place", target: source, reminder: { id: abilityUseReminderId(player), label: USED_LABEL[player.actualRole]!, sourceCharacter: player.actualRole, source } });
    }
  }
  if (!intents.length) return { ok: true, game: next };
  const planned = planReminderTransaction(next, { intents });
  return !planned.ok ? planned : { ok: true, game: planned.changed ? applyReminderPlan(next, planned.plan) : next };
}
