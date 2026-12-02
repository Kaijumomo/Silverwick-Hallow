import { ABNORMAL_BY_HAND, ABNORMAL_EFFECT, abnormalMarkIntents, abnormalMarksOf } from "./abnormalMarks";
import { PO_CHARGED } from "@/abilities/characters/po";
import type { EffectIntent } from "./effectResolution";
import { isTrulyAlive } from "./lifeState";
import type { StorytellerLobbyRecord } from "./types";

/**
 * SV-5g (PO Q7 A, 2026-11-21: a hand-placed official ABNORMAL token counts as a real mark): the official reminder tokens whose hand
 * placement RECORDS an Effect on the player it is placed on. The twin of reminderRuleFacts.ts, which records a game-wide Rule Fact; the
 * Mathematician counts one mark per affected PLAYER, so his token becomes a per-player Effect instead.
 *
 * A command-layer mapping only, keyed by the palette entry (source character + label) the Storyteller picked. No Reminder is stored:
 * the official token is drawn from the Effect (officialReminderPresentation.ts) and removed with it, through the ordinary Effect
 * removal, in one commit and one Undo. Mechanics read the Effect, never a Reminder.
 */
/** Not an Effect type: the key of the Pukka's hand-placed POISONED token, which records a sourced `poisoned` Effect (reminderEffectIntents). */
export const PUKKA_POISONED_BY_HAND = "pukkaPoisonedByHand";

const REMINDER_EFFECTS: readonly { sourceCharacter: string; label: string; type: string }[] = [
  { sourceCharacter: "mathematician", label: "Abnormal", type: ABNORMAL_EFFECT },
  // BM-5 (PO decision Q5 A, 2026-12-01): the Po's 3 ATTACKS on its own seat is the real charge; the Pukka's POISONED is the real pending poison.
  { sourceCharacter: "po", label: "3 Attacks", type: PO_CHARGED },
  { sourceCharacter: "pukka", label: "Poisoned", type: PUKKA_POISONED_BY_HAND },
];

/** The Effect type a hand-placed official token records, if any. */
export function effectForReminder(sourceCharacter: string | undefined, label: string): string | undefined {
  if (!sourceCharacter) return undefined;
  return REMINDER_EFFECTS.find((entry) => entry.sourceCharacter === sourceCharacter && entry.label === label)?.type;
}

/** The Effect intents of placing that token on `target` by hand, or the reason it cannot be placed. */
export function reminderEffectIntents(game: StorytellerLobbyRecord, type: string, target: { playerId: string; participantId: string }):
  { ok: true; intents: EffectIntent[] } | { ok: false; message: string } {
  if (type === PO_CHARGED || type === PUKKA_POISONED_BY_HAND) return bm5Intents(game, type, target);
  if (type !== ABNORMAL_EFFECT) return { ok: false, message: "This token cannot be placed here." };
  // "Since dawn": the mark belongs to a Night or a Day, never to Setup or an ended game.
  if (game.phase !== "night" && game.phase !== "day") return { ok: false, message: "An ABNORMAL mark is placed during the Night or the Day." };
  const player = game.players[target.playerId];
  if (player && abnormalMarksOf(player).length) return { ok: false, message: "This player already has an ABNORMAL mark: it counts once." };
  const intents = abnormalMarkIntents(game.players, target, ABNORMAL_BY_HAND);
  return intents.length ? { ok: true, intents } : { ok: false, message: "The player changed. Reopen their details before continuing." };
}

/**
 * BM-5 (PO decision Q5 A): the Po's 3 ATTACKS charges the Po ("your last choice was no-one") and the Pukka's POISONED is the pending poison
 * ("the previously poisoned player dies"). Both are the Effects the guided wake writes, so a hand placement and a guided choice leave the same
 * state; the Storyteller's own word is the evidence. Taking the token away removes the Effect, as with every drawn Effect.
 */
function bm5Intents(game: StorytellerLobbyRecord, type: string, target: { playerId: string; participantId: string }):
  { ok: true; intents: EffectIntent[] } | { ok: false; message: string } {
  if (game.phase !== "night" && game.phase !== "day") return { ok: false, message: "This token is placed during the Night or the Day." };
  const player = game.players[target.playerId];
  if (!player || player.isEmpty || player.participantId !== target.participantId) return { ok: false, message: "The player changed. Reopen their details before continuing." };
  if (type === PO_CHARGED) {
    if (player.actualRole !== "po") return { ok: false, message: "The 3 ATTACKS token belongs on the Po's own seat." };
    if (player.effects.some((effect) => effect.type === PO_CHARGED && effect.state === "active")) return { ok: false, message: "The Po is already charged." };
    return { ok: true, intents: [{ kind: "apply", target, effect: { type: PO_CHARGED, lifetime: { kind: "manual" } } }] };
  }
  const holders = Object.values(game.players).filter((other) => !other.isEmpty && !!other.participantId && other.actualRole === "pukka");
  // A dead Pukka (a Scarlet Woman may have taken over) is not "in play": only the living ones count.
  const pukkas = holders.filter((other) => isTrulyAlive(other));
  if (pukkas.length !== 1) return { ok: false, message: pukkas.length ? "More than one Pukka is in play: record the poison by hand with the effect controls." : holders.length ? "The Pukka is dead: their poison does not work." : "There is no Pukka in play." };
  const pukka = pukkas[0]!;
  if (pukka.participantId === target.participantId) return { ok: false, message: "The Pukka cannot poison themselves: record that by hand with the effect controls." };
  const source = { playerId: pukka.id, participantId: pukka.participantId! };
  const held = Object.values(game.players).find((other) => !other.isEmpty && other.effects.some((effect) => effect.type === "poisoned" && effect.state === "active"
    && effect.sourceCharacter === "pukka" && effect.lifetime.kind === "manual" && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === source.participantId));
  if (held) return { ok: false, message: `${held.name || "A player"} is the Pukka's poisoned player already: take that POISONED token away first.` };
  return { ok: true, intents: [{ kind: "apply", target, effect: { type: "poisoned", source, sourceCharacter: "pukka", lifetime: { kind: "manual" } } }] };
}
