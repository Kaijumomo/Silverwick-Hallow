import type { AbilityOperation, ParticipantBinding } from "@/stores/abilityResolution";
import { changeAlignmentIntent } from "@/stores/alignmentResolution";
import { shownAlignmentIntent } from "@/stores/roleResolution";
import { isTrulyAlive } from "@/stores/lifeState";
import type { RulesQuery } from "@/stores/rulesQuery";
import type { Alignment, RoleId, STPlayerRecord, StorytellerLobbyRecord } from "@/stores/types";
import type { AbilityDescriptor, AbilityInputs, AbilityInputRequirement } from "../semantics";
import { COURTIER_CHARACTER } from "./courtier";

/**
 * Goon -- the shared rider (BM-4c, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Goon (snapshot 2026-11-11)
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 3, impairment; the rider is one more rule the coordinator applies).
 *
 * "Each night, the 1st player to choose you with their ability is drunk until dusk. You become their alignment." The Goon has no card and no
 * night row of its own. ONE shared rule, called by the ability coordinator for every guided night resolution (the Exorcist's and the
 * Grandmother's pattern: no character's file knows about it, architecture-pinned in goonRider.test.ts). It fires when ALL of these hold:
 *  1. the path is the Night order or a verified Night trigger (never the Day; the Slayer's, the Klutz's and the Moonchild's Day picks do not count);
 *  2. the chooser's own ability names the Goon in a player choice the app collects (the Courtier's CHARACTER choice naming the Goon character
 *     while a Goon is in play counts too, as on the page). The Storyteller's own picks (the Grandmother's, the Gossip's) and the Demon's
 *     picks for the Barber are not a player's ability choosing the Goon;
 *  3. that Goon is truly alive and its ability functions (an unknown is the Storyteller's, never "no");
 *  4. no DRUNK of this Goon is on anyone tonight (only the first chooser).
 * Then, in the same commit as the chooser's own resolution: the chooser gets ONE sourced `drunk` Effect (source the Goon, lifetime
 * `throughFollowingDay`: it ends at dusk, persistence `whileSourceFunctions`: a Goon that dies, is made drunk or poisoned or changes character
 * gives the chooser their sobriety back); their ability resolves AS DRUNK (the Courtier's page example: the Courtier is drunk and nothing
 * else follows); and if the chooser's ACTUAL alignment differs from the Goon's, the Goon's Actual Alignment becomes it, through the Cult Leader's
 * alignment seam, with the player-facing alignment told (History recorded, the Goon's own phone only). An already-impaired chooser, and a Drunk or
 * Marionette shown a character, still trigger it (the page's How to Run marks the player DRUNK whoever they are).
 * An ordered multi-attack Demon (the Shabaloth) resolves the attacks BEFORE the Goon's place and none from it (the page's example). The
 * Al-Hadikhia points at its three players all at once, so a Goon named at ANY place makes the whole ability drunk.
 * The Storyteller wakes the Goon by a "Wake the Goon" row right after the chooser, only when the alignment really changed (night order).
 */
export const GOON_SOURCE: RoleId = "goon";

/** The Goon has no ability of its own to invoke; this descriptor only declares what its rider creates. */
export const GOON: AbilityDescriptor = {
  roleId: GOON_SOURCE,
  timing: ["passive"],
  invocation: "none",
  usage: { kind: "unlimited" },
  inputs: [],
  hooks: ["targeting"],
  sourcedEffects: [{ type: "drunk", persistence: "whileSourceFunctions" }],
  presentation: { complexity: "simple", action: "None: the Goon has no night action" },
};

/**
 * Abilities that are not a player choosing the Goon with their own ability tonight: the Gossip's and the Professor's are the
 * Storyteller's resolution of a public statement or a dead choice, the Barber's picks are the Demon's, and the Day choices never reach here
 * (the path). Kept as data so a new character is an explicit decision.
 */
export const GOON_EXCLUDED_CHOICES: ReadonlySet<string> = new Set(["gossip", "barber", "professor", "klutz", "moonchild", "slayer"]);
/**
 * Choosers whose own ability resolves BEFORE the Goon's drunkenness reaches it (BM-5a): "If the Assassin attacks the Goon, the Goon dies and turns evil".
 * A working Assassin that chooses the Goon still kills it; the rider still gives the Assassin the DRUNK and the Goon the alignment. Kept as data.
 */
export const GOON_RESOLVES_FIRST: ReadonlySet<string> = new Set(["assassin"]);
/** Demons that attack several players one after the other: the Goon cuts the sequence at its place. */
const ORDERED_ATTACKS: ReadonlySet<string> = new Set(["shabaloth", "po"]);
// The Al-Hadikhia is NOT an ordered attack: it points at all three players at once ("They may point at three players ... mark these players with
// 1, 2 and 3"), and only then does any of them wake to choose to live or die. The Goon's "immediately becomes drunk" therefore comes before the
// first choice whichever place the Goon was named at, so the whole ability is drunk (no cut). https://wiki.bloodontheclocktower.com/Al-Hadikhia

export type GoonRider =
  | { kind: "none" }
  | { kind: "unsupported"; message: string }
  | {
    kind: "triggers";
    goon: ParticipantBinding;
    /** The place (0-based) of the Goon in the chooser's list of picks, for an ordered-attack Demon cut there; absent: the whole ability is drunk. */
    cutAt?: number;
  };

const none: GoonRider = { kind: "none" };

const isParticipantInput = (requirement: AbilityInputRequirement) => requirement.kind === "participant" && requirement.source === "player";

/** The players the chooser named, in order, from the descriptor's own declared player inputs. */
function namedPlayers(descriptor: Pick<AbilityDescriptor, "inputs">, inputs: AbilityInputs): ParticipantBinding[] {
  const out: ParticipantBinding[] = [];
  for (const requirement of descriptor.inputs) {
    if (!isParticipantInput(requirement)) continue;
    const value = Object.prototype.hasOwnProperty.call(inputs, requirement.id) ? inputs[requirement.id] : undefined;
    if (value?.kind === "participant") out.push(...value.participants);
  }
  return out;
}

/** Whether tonight already carries a DRUNK this Goon gave (the first chooser only). */
export function goonDrunkTonight(game: Pick<StorytellerLobbyRecord, "players" | "day" | "phase">, goon: ParticipantBinding): boolean {
  return Object.values(game.players).some((player) => !player.isEmpty && player.effects.some((effect) =>
    effect.type === "drunk" && effect.sourceCharacter === GOON_SOURCE && effect.sourceParticipant?.kind === "participant"
    && effect.sourceParticipant.participantId === goon.participantId && effect.appliedAt?.phase === "night" && effect.appliedAt.day === game.day));
}

/**
 * Decides whether the resolution of `roleId` (performed by `actor`) triggers the Goon. Pure; reads the Rules Query and the answered inputs only.
 */
export function goonRider(
  query: RulesQuery,
  request: { descriptor: Pick<AbilityDescriptor, "inputs">; roleId: RoleId; inputs: AbilityInputs; actor: ParticipantBinding; path: string },
): GoonRider {
  if (request.path === "dayEntry" || GOON_EXCLUDED_CHOICES.has(request.roleId)) return none;
  const game = query.game;
  if (game.phase !== "night") return none;
  const goons = query.inPlay(GOON_SOURCE).filter((binding) => binding.participantId !== request.actor.participantId);
  if (!goons.length) return none;
  const picks = namedPlayers(request.descriptor, request.inputs);
  // The Courtier names a CHARACTER: the in-play Goon is chosen when its character is.
  const character = request.roleId === "courtier" && Object.prototype.hasOwnProperty.call(request.inputs, COURTIER_CHARACTER) ? request.inputs[COURTIER_CHARACTER] : undefined;
  const namesGoonCharacter = character?.kind === "character" && character.roleIds.includes(GOON_SOURCE);
  const goonIds = new Set(goons.map((goon) => goon.participantId));
  const index = namesGoonCharacter ? 0 : picks.findIndex((pick) => goonIds.has(pick.participantId));
  if (index < 0) return none;
  const goon = namesGoonCharacter ? goons[0]! : goons.find((candidate) => candidate.participantId === picks[index]!.participantId)!;
  // "2 Goons": the page makes no ruling on which is chosen first; the Storyteller's by-hand token decides.
  if (goons.length > 1) return { kind: "unsupported", message: "More than one Goon is in play: resolve who is chosen by hand (place the Goon's DRUNK token)." };
  const alive = query.trulyAlive(goon);
  if (!alive.known) return { kind: "unsupported", message: `Whether the Goon is alive is not known (${alive.reason}) -- resolve this choice manually.` };
  if (!alive.value) return none;
  const works = query.abilityFunctions(goon);
  if (!works.known) return { kind: "unsupported", message: `Whether the Goon's ability works is not known (${works.reason}) -- resolve this choice manually.` };
  // An ordered attack that reaches the Goon after other picks: those attacks may kill whatever is making the Goon drunk (a Courtier, a Poisoner),
  // so whether the Goon works at ITS place is not what it is now. That dependency is the Storyteller's to resolve by hand.
  if (!works.value && index > 0 && ORDERED_ATTACKS.has(request.roleId)) {
    return { kind: "unsupported", message: "The Goon is drunk or poisoned now, but a pick before it may end that: resolve this choice by hand." };
  }
  if (!works.value) return none;
  if (goonDrunkTonight(game, goon)) return none;
  return { kind: "triggers", goon, ...(index > 0 && ORDERED_ATTACKS.has(request.roleId) ? { cutAt: index } : {}) };
}

/** Whether a rider that triggers cuts an ordered attack at a place instead of making the whole ability drunk. */
export const goonCuts = (rider: GoonRider): rider is Extract<GoonRider, { kind: "triggers" }> & { cutAt: number } => rider.kind === "triggers" && rider.cutAt !== undefined;

/**
 * The operations the rider adds to the chooser's own outcome: the chooser's DRUNK, then (when alignments differ) the Goon's Actual Alignment
 * and the alignment the Goon is told. Returns `operations: []` when the Goon could not be read (a stale seat), which the coordinator refuses.
 */
export function goonOperations(game: StorytellerLobbyRecord, chooser: ParticipantBinding, goon: ParticipantBinding): { operations: AbilityOperation[]; flips: Alignment | null } | null {
  const goonPlayer: STPlayerRecord | undefined = game.players[goon.playerId];
  const chooserPlayer: STPlayerRecord | undefined = game.players[chooser.playerId];
  if (!goonPlayer || goonPlayer.isEmpty || goonPlayer.participantId !== goon.participantId || !chooserPlayer || chooserPlayer.participantId !== chooser.participantId) return null;
  const operations: AbilityOperation[] = [{ domain: "effect", intents: [
    { kind: "apply", target: chooser, effect: { type: "drunk", source: goon, sourceCharacter: GOON_SOURCE, lifetime: { kind: "throughFollowingDay" } } },
  ] }];
  const theirs = chooserPlayer.actualAlignment;
  const flips = theirs && goonPlayer.actualAlignment !== theirs ? theirs : null;
  if (flips) operations.push(
    { domain: "alignment", intents: [changeAlignmentIntent(goonPlayer, flips)] },
    { domain: "role", intents: [shownAlignmentIntent(goonPlayer, flips)] });
  return { operations, flips };
}

/**
 * Inserts `extra` mechanical operations after the outcome's own mechanics and before its bookkeeping, and declares the order when that makes
 * more than one kind of state change (the same rule as the Mathematician's marks). An outcome that already changed two kinds of state without
 * declaring an order keeps its undeclared order, so the coordinator refuses it exactly as before.
 */
export function withRiderOperations<T extends { operations: readonly AbilityOperation[]; mechanicalOrder?: "declared" }>(
  outcome: T, extra: readonly AbilityOperation[], isMechanical: (domain: AbilityOperation["domain"]) => boolean,
): T {
  if (!extra.length) return outcome;
  const operations = [...outcome.operations];
  const firstBookkeeping = operations.findIndex((operation) => !isMechanical(operation.domain));
  operations.splice(firstBookkeeping < 0 ? operations.length : firstBookkeeping, 0, ...extra);
  const before = new Set(outcome.operations.map((operation) => operation.domain).filter(isMechanical));
  const after = new Set(operations.map((operation) => operation.domain).filter(isMechanical));
  const declare = after.size > 1 && (before.size <= 1 || outcome.mechanicalOrder === "declared");
  return { ...outcome, operations, ...(declare ? { mechanicalOrder: "declared" as const } : {}) };
}

/**
 * By hand (PO decision Q4 A, 2026-11-30): placing the Goon's official DRUNK token on a player records what the page says happened: that player
 * is drunk until dusk and the Goon becomes their alignment, in ONE commit (one Undo). Only during the Night, for the one Goon in play while
 * it is alive, and only while this Goon's DRUNK is not already on someone tonight ("the 1st player"). The rider is the same code the
 * guided path uses, so a hand placement and a guided pick leave the same state. The Storyteller's own word is the evidence: no rule is
 * checked against the player's choice. Taking the token away later removes only the DRUNK, as with every drawn Effect.
 */
export function goonDrunkByHand(game: StorytellerLobbyRecord, target: ParticipantBinding):
  { ok: true; operations: AbilityOperation[] } | { ok: false; message: string } {
  if (game.phase !== "night") return { ok: false, message: "The Goon's DRUNK is placed during the Night, when a player chooses the Goon." };
  const goons = Object.values(game.players).filter((player) => !player.isEmpty && !!player.participantId && player.actualRole === GOON_SOURCE);
  if (goons.length !== 1) return { ok: false, message: goons.length ? "More than one Goon is in play: record it by hand with the effect controls." : "There is no Goon in play." };
  const goon = goons[0]!;
  const binding: ParticipantBinding = { playerId: goon.id, participantId: goon.participantId! };
  if (binding.participantId === target.participantId) return { ok: false, message: "The Goon does not make themselves drunk." };
  if (!isTrulyAlive(goon)) return { ok: false, message: "The Goon is dead: their ability does not work." };
  if (goonDrunkTonight(game, binding)) return { ok: false, message: "The Goon's DRUNK is already on a player tonight: only the first player to choose the Goon is drunk." };
  const built = goonOperations(game, target, binding);
  return built ? { ok: true, operations: built.operations } : { ok: false, message: "The player changed. Reopen their details before continuing." };
}
