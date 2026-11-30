import type { EffectIntent } from "./effectResolution";
import type { EffectRecord, RoleId, STPlayerRecord } from "./types";

/**
 * BM-3c: the Grandmother's Grandchild (https://wiki.bloodontheclocktower.com/Grandmother), DERIVED from the stored `grandchild` Effect and the
 * players' current characters; nothing here is stored or rewritten.
 *
 * "While preparing the first night, choose the Grandchild by marking any good character with the GRANDCHILD reminder." The reminder is a
 * source-free Storyteller fact (the Red Herring's and the Evil Twin's pattern) on the player the Storyteller chose. It names the Grandmother it
 * was chosen for and her identity epoch, so a Grandmother who stopped being the Grandmother (a Pit-Hag, a Barber swap) leaves the fact inert,
 * and a new one never inherits it. The app never removes the reminder by itself (PO ruling 2026-11-12 11:50Z): who the Grandchild is
 * stays what the Storyteller chose, and the Grandmother still knows the character she was shown.
 *
 * PO decision 1 A (2026-11-30): the Grandchild is a good Townsfolk or Outsider, never a Traveller (the page's Summary).
 */
export const GRANDCHILD_EFFECT = "grandchild";
/** The Effect parameter naming the Grandmother the marker was chosen for. */
export const GRANDCHILD_GRANDMOTHER = "grandmother";
/** The Effect parameter holding that Grandmother's identity epoch when it was chosen. */
export const GRANDCHILD_EPOCH = "grandmotherIdentityEpoch";

type Seated = STPlayerRecord & { participantId: string };
const seated = (player: STPlayerRecord | undefined): player is Seated => !!player && !player.isEmpty && !!player.participantId;

export type GrandchildLink =
  /** No Grandmother character is in play. */
  | { kind: "none" }
  /** More than one Grandmother: by hand. */
  | { kind: "many" }
  | {
    kind: "single";
    /** The player holding the Grandmother character (alive or dead). */
    grandmother: STPlayerRecord;
    /** The player marked as this Grandmother's Grandchild, or null. */
    grandchild: STPlayerRecord | null;
    /** The marker Effect behind `grandchild`. */
    marker: EffectRecord | null;
    /** The marker stands: exactly one, naming this Grandmother with her current identity epoch. */
    valid: boolean;
    /** Why there is no standing Grandchild (for the Night card), or "". */
    reason: string;
    /** How many players carry a GRANDCHILD reminder naming this Grandmother. */
    markers: number;
  };

/** Every active `grandchild` Effect on a seated player, whoever it names. */
export function grandchildMarkers(players: Readonly<Record<string, STPlayerRecord>>): { holder: Seated; effect: EffectRecord }[] {
  return Object.values(players).flatMap((holder) => seated(holder)
    ? holder.effects.filter((effect) => effect.type === GRANDCHILD_EFFECT && effect.state === "active").map((effect) => ({ holder, effect })) : []);
}

/** The Grandmother a marker names (participant, epoch), or null (a marker with no readable name stays inert). */
const namedGrandmother = (effect: EffectRecord): { participantId: string; epoch: string } | null => {
  const named = effect.parameters?.[GRANDCHILD_GRANDMOTHER];
  const epoch = effect.parameters?.[GRANDCHILD_EPOCH];
  return named?.kind === "participant" && named.participants.length === 1 && epoch?.kind === "text" && epoch.value
    ? { participantId: named.participants[0]!.participantId, epoch: epoch.value } : null;
};

/** Whether `effect` names exactly this player as the Grandmother she is now (same participation, same identity epoch). */
const namesGrandmother = (effect: EffectRecord, grandmother: STPlayerRecord): boolean => {
  const named = namedGrandmother(effect);
  return !!named && named.participantId === grandmother.participantId && !!grandmother.packetEpoch && named.epoch === grandmother.packetEpoch;
};

export function grandchildLinkOf(players: Readonly<Record<string, STPlayerRecord>>): GrandchildLink {
  const grandmothers = Object.values(players).filter((player): player is Seated => seated(player) && player.actualRole === "grandmother");
  if (!grandmothers.length) return { kind: "none" };
  if (grandmothers.length > 1) return { kind: "many" };
  const grandmother = grandmothers[0]!;
  const marked = grandchildMarkers(players).filter(({ holder, effect }) => holder.participantId !== grandmother.participantId && namesGrandmother(effect, grandmother));
  const found = marked.length === 1 ? marked[0]! : null;
  const none = (reason: string): GrandchildLink => ({ kind: "single", grandmother, grandchild: found?.holder ?? null, marker: found?.effect ?? null, valid: false, reason, markers: marked.length });
  if (marked.length > 1) return none("More than one player carries the GRANDCHILD reminder for this Grandmother.");
  if (!found) return none("No player is marked as the Grandchild.");
  return { kind: "single", grandmother, grandchild: found.holder, marker: found.effect, valid: true, reason: "", markers: 1 };
}

/**
 * The Grandmother whose Grandchild `player` is: the single Grandmother in play (alive or dead) whose standing marker is on this player. Null for
 * anyone else, for a second Grandmother, and for a marker that names a character-changed or replaced Grandmother.
 */
export function grandmotherOf(players: Readonly<Record<string, STPlayerRecord>>, player: STPlayerRecord | undefined): STPlayerRecord | null {
  if (!seated(player)) return null;
  const link = grandchildLinkOf(players);
  return link.kind === "single" && link.valid && link.grandchild?.participantId === player.participantId ? link.grandmother : null;
}

/** Whether the Storyteller may choose this player as the Grandchild: seated, not a Traveller, not the Grandmother, a good Townsfolk or Outsider. */
export function mayBeGrandchild(player: STPlayerRecord | undefined, grandmother: STPlayerRecord, teamOf: (roleId: RoleId) => string | undefined): player is Seated {
  if (!seated(player) || player.isTraveler || player.id === grandmother.id || player.actualAlignment !== "good" || !player.actualRole) return false;
  const team = teamOf(player.actualRole);
  return team === "townsfolk" || team === "outsider";
}

/**
 * Choosing the Grandchild at setup: ONE transaction that takes every earlier GRANDCHILD marker away (a redeal changed who the Grandmother is)
 * and puts the new one on the chosen player, naming the Grandmother and her identity epoch.
 */
export function grandchildIntents(game: { players: Readonly<Record<string, STPlayerRecord>> }, grandmother: { playerId: string; participantId: string }, target: { playerId: string; participantId: string },
  teamOf: (roleId: RoleId) => string | undefined): { ok: true; intents: EffectIntent[] } | { ok: false; message: string } {
  const owner = game.players[grandmother.playerId];
  const chosen = game.players[target.playerId];
  if (!seated(owner) || owner.participantId !== grandmother.participantId || owner.actualRole !== "grandmother" || !owner.packetEpoch) return { ok: false, message: "The Grandmother changed. Review the setup." };
  if (!seated(chosen) || chosen.participantId !== target.participantId) return { ok: false, message: "The chosen player changed. Choose again." };
  if (!mayBeGrandchild(chosen, owner, teamOf)) return { ok: false, message: "The Grandchild is a good Townsfolk or Outsider, never a Traveller or the Grandmother." };
  const remove = grandchildMarkers(game.players).map(({ holder, effect }) => ({ kind: "remove" as const, target: { playerId: holder.id, participantId: holder.participantId }, effectId: effect.id }));
  return { ok: true, intents: [...remove, { kind: "apply", target: { playerId: chosen.id, participantId: chosen.participantId },
    effect: { type: GRANDCHILD_EFFECT, lifetime: { kind: "manual" }, parameters: {
      [GRANDCHILD_GRANDMOTHER]: { kind: "participant", participants: [{ playerId: owner.id, participantId: owner.participantId }] },
      [GRANDCHILD_EPOCH]: { kind: "text", value: owner.packetEpoch },
    } } }] };
}
