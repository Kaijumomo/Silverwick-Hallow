import { isCanonicalRole } from "@/data/canonical";
import type { ModifierDefinition } from "../modifiers";
import type { RulesQuery, QueryAnswer } from "@/stores/rulesQuery";
import type { ParticipantBinding } from "@/stores/abilityResolution";
import type { Alignment, EffectRecord, RoleId, RoleType } from "@/stores/types";
import { hasHiddenLife, isTrulyAlive } from "@/stores/lifeState";

/** Official Spy/Recluse almanacs: optional registration per interaction,
 * including while dead. These are possible forms, never an identity choice.
 * https://wiki.bloodontheclocktower.com/Spy
 * https://wiki.bloodontheclocktower.com/Recluse
 * The caller must verify canonical ownership and current ability functioning.
 */
const OPTIONAL_REGISTRATION: Readonly<Record<RoleId, { alignment: Alignment; types: readonly RoleType[]; whileDead: boolean }>> = {
  spy: { alignment: "good", types: ["townsfolk", "outsider"], whileDead: true },
  recluse: { alignment: "evil", types: ["minion", "demon"], whileDead: true },
};
export const passiveRegistrationOptions = (roleId: RoleId) =>
  Object.prototype.hasOwnProperty.call(OPTIONAL_REGISTRATION, roleId) ? OPTIONAL_REGISTRATION[roleId] : undefined;

/** Character Intelligence 1a/1b extends matrix Section 3 of
 * PHASE10F_CHARACTER_RULES_MATRIX.md. Official rule references:
 * https://wiki.bloodontheclocktower.com/Soldier
 * https://wiki.bloodontheclocktower.com/Vortox
 * Other protections below deliberately have NO resolver. No token text is read.
 */

/**
 * LS-1b: the life-rules table (proposal section 5.2). One row per character whose own ability changes whether a death happens;
 * the death gate (`passiveProtection`, `survivesFirstDeath`, `deathOutcome`) reads these rows and names no character. Adding a
 * character is adding a row (plus, where a rule cannot be plain data, one named helper the row points to).
 *
 * Knobs read today:
 *  - holder: "self" (the holder's own death), "neighbours" (protects others through the row's `covers` helper; without one it
 *    fails closed), "anyGood" (concerns any good player: only ever a Storyteller-choice row).
 *  - duration: "permanent" (always on) or "once" (used up by the first survival).
 *  - needsFunctioning: the holder must be sober and healthy.
 *  - causes: which death the row stops: "demon" (the Demon's attack only), "execution" (an execution only) or "any" (every cause).
 *  - bypassedBy (LS-2a): causes that go around the row ("assassin": "they die, even if for some reason they could not"). A bypassed
 *    row answers "no protection" without asking anything, and a spending row spends nothing.
 *  - decision: "auto" (the gate answers), "choice" (the Storyteller chooses; the app only shows the row's advice and the gate
 *    never answers from it) or "unmodelled" (not modelled: the whole action stays Manual while the holder's ability may work).
 *  - onSurvive: "nothing" (the death simply does not happen), "spend" (the ability is used up: abilityUsed + NO ABILITY) or (BM-2)
 *    "hiddenLife": NOT a prevention -- the table sees the death (stored life dead, ghost vote, every projection), and the player keeps a
 *    Storyteller-only hidden life (stores/lifeState.ts HIDDEN_LIFE) until their next death, which is real. The gate answers it as
 *    `dies` with `livesOn` (DeathOutcomeAnswer, DeathDecision); the Life planner records it (livesOnAfterDeath, below).
 *  - alsoCreditedTo: roles whose own protection could equally be the reason for a survival; a spending survival then becomes
 *    ambiguous and nothing is spent automatically (the Storyteller chooses).
 *  - earlyProtection: a named helper for a reviewed rule that cannot be plain data (checked before the row applies).
 *  - covers (LS-2b): for a row that protects OTHER players, the named helper that says whether the holder's ability covers this
 *    target right now, leaving out the holder's own sobriety (the gate adds that through needsFunctioning).
 * Monk and Innkeeper protection are deliberately NOT rows (PO ruling 2026-11-12 21:36Z): they are Effects (safeFromDemon, cannotDie)
 * with approved semantics, read by the Rules Query for every holder; the table is for what a character's OWN ability does to a death.
 * Knobs from the proposal not read yet (shownAs, abilityAfter, holder "chosen") arrive with the first behaviour that uses them.
 * `duration: "once"` only acts through spending rows (the Fool).
 * https://wiki.bloodontheclocktower.com/Fool
 * https://wiki.bloodontheclocktower.com/Sailor
 * https://wiki.bloodontheclocktower.com/Soldier
 * https://wiki.bloodontheclocktower.com/Assassin
 */
export type LifeRuleCause = "demon" | "execution" | "assassin" | "any";
export type LifeRule = {
  readonly holder: "self" | "neighbours" | "anyGood";
  readonly duration: "permanent" | "once";
  readonly needsFunctioning: boolean;
  readonly causes: "demon" | "execution" | "any";
  readonly bypassedBy?: readonly LifeRuleCause[];
  readonly decision: "auto" | "choice" | "unmodelled";
  readonly onSurvive: "nothing" | "spend" | "hiddenLife";
  readonly alsoCreditedTo?: readonly RoleId[];
  readonly earlyProtection?: (query: RulesQuery, target: ParticipantBinding, cause: LifeRuleCause) => boolean;
  readonly covers?: (query: RulesQuery, holder: ParticipantBinding, target: ParticipantBinding) => QueryAnswer<boolean>;
};

/** Causes that go around EVERY prevention, Effects included (the Assassin: "they die, even if for some reason they could not").
 * The Rules Query reads this instead of naming the cause, so it stays free of character names. */
const BYPASSES_EVERY_PROTECTION: ReadonlySet<LifeRuleCause> = new Set(["assassin"]);
export const causeBypassesEffectProtection = (cause: LifeRuleCause): boolean => BYPASSES_EVERY_PROTECTION.has(cause);

/** Whether a row stops a death of `cause`: not bypassed by it, and the row's causes cover it. */
export const lifeRuleStops = (rule: LifeRule, cause: LifeRuleCause): boolean =>
  !rule.bypassedBy?.includes(cause) && (rule.causes === "any" || rule.causes === cause);

/** Official Monk example: a protected Mayor cannot bounce the Imp's attack. A reviewed exception for that interaction, not general
 * precedence over other unresolved protections; uncertain or suppressed Safe stays Manual. https://wiki.bloodontheclocktower.com/Monk */
const monkProtectsFromDemon = (query: RulesQuery, target: ParticipantBinding, cause: LifeRuleCause): boolean => {
  const player = query.participant(target);
  if (!player || cause !== "demon") return false;
  return player.effects.some(effect => {
    if (effect.type !== "safeFromDemon") return false;
    const applies = query.effectApplies(target, effect);
    return applies.known && applies.value;
  });
};

/**
 * LS-2b: how a Spy or Recluse registers FOR THE TEA LADY'S ABILITY, decided by the Storyteller during setup (the PO's design,
 * 2026-11-12 23:56Z): a Storyteller fact Effect with no source on that player, set from the Prepare checklist. It never changes the
 * player's real alignment or how they register to anyone else; the Rules Query reads it for the observer "tealady" only, and only
 * while the Spy or Recluse is sober and healthy. No official token, so it is drawn nowhere.
 */
export const TEA_LADY_REGISTRATION_FACTS = { good: "registersGoodToTeaLady", evil: "registersEvilToTeaLady" } as const;
const OBSERVER_REGISTRATION_FACTS: Readonly<Record<RoleId, { readonly good: string; readonly evil: string }>> = { tealady: TEA_LADY_REGISTRATION_FACTS };

/** The stored registration decision for `observer` on these Effects: the alignment, "conflict" if both are stored, or undefined. */
export function observerRegistrationDecision(observer: RoleId | undefined, effects: readonly EffectRecord[]): Alignment | "conflict" | undefined {
  const facts = observer && Object.prototype.hasOwnProperty.call(OBSERVER_REGISTRATION_FACTS, observer) ? OBSERVER_REGISTRATION_FACTS[observer]! : undefined;
  if (!facts) return undefined;
  const good = effects.some(effect => effect.state === "active" && effect.type === facts.good);
  const evil = effects.some(effect => effect.state === "active" && effect.type === facts.evil);
  return good && evil ? "conflict" : good ? "good" : evil ? "evil" : undefined;
}

/**
 * LS-2b: whether this Tea Lady's ability covers `target` right now, leaving out her own sobriety: the target is one of her two alive
 * neighbours (the dead are skipped; never herself) and both alive neighbours are good, read as each registers TO THE TEA LADY (a Spy or
 * Recluse uses its stored setup decision). Unknown when a registration is the Storyteller's. Derived on every call, never stored, so a
 * neighbour dying or changing alignment changes the answer at once. https://wiki.bloodontheclocktower.com/Tea_Lady
 */
export function teaLadyCovers(query: RulesQuery, teaLady: ParticipantBinding, target: ParticipantBinding): QueryAnswer<boolean> {
  const sides = query.aliveNeighbours(teaLady);
  if (!sides.known) return sides;
  const neighbours = [sides.value.left, sides.value.right].filter((side): side is ParticipantBinding => !!side);
  if (!neighbours.some(side => side.participantId === target.participantId)) return { known: true, value: false };
  let undetermined: string | null = null;
  for (const neighbour of neighbours) {
    const alignment = query.registration(neighbour, "tealady").alignment;
    if (alignment.known) {
      if (alignment.value !== "good") return { known: true, value: false };
      continue;
    }
    const player = query.participant(neighbour);
    const role = player && query.roleOf(player.actualRole);
    // A Spy or Recluse with no setup decision: the reason names the missing decision (proposal section 8b, point 2).
    undetermined ??= player && role && isCanonicalRole(role) && passiveRegistrationOptions(player.actualRole) && !observerRegistrationDecision("tealady", player.effects)
      ? `Decide how the ${role.name} registers for the Tea Lady, then record the result by hand.` : alignment.reason;
  }
  return undetermined ? { known: false, reason: undetermined } : { known: true, value: true };
}

const unmodelledDeathReason = (roleName: string): string => `${roleName} death interactions are not modeled. Resolve the whole action manually.`;

/**
 * The Mayor's bounce, TB's Demon attack: "If you die at night, another player might die instead." The Storyteller decides, so the app only
 * says WHEN the choice is open: a living Mayor whose ability certainly works (a drunk or poisoned Mayor simply dies; an uncertain one is
 * the Storyteller's whole action by hand) and that nothing else protects (a Monk's protection or a Tea Lady's: nobody dies and there is no
 * bounce, as the death gate already answers first). It is exactly the case where the shared death gate still says "Mayor death interactions
 * are not modeled" for a certainly working Mayor. https://wiki.bloodontheclocktower.com/Mayor
 */
export function mayorBounceApplies(query: RulesQuery, target: ParticipantBinding): boolean {
  const player = query.participant(target);
  if (!player || !isTrulyAlive(player) || player.actualRole !== "mayor") return false;
  const working = query.abilityFunctions(target);
  if (!working.known || !working.value) return false;
  const gate = query.deathOutcome(target, "demon");
  return !gate.known && gate.reason === unmodelledDeathReason(query.roleOf("mayor")?.name ?? "Mayor");
}

const ASSASSIN = ["assassin"] as const;
const GAP = { holder: "self", duration: "permanent", needsFunctioning: true, causes: "any", decision: "unmodelled", onSurvive: "nothing" } as const;
export const LIFE_RULES: Readonly<Partial<Record<RoleId, LifeRule>>> = Object.freeze({
  soldier: { holder: "self", duration: "permanent", needsFunctioning: true, causes: "demon", bypassedBy: ASSASSIN, decision: "auto", onSurvive: "nothing" },
  sailor: { holder: "self", duration: "permanent", needsFunctioning: true, causes: "any", bypassedBy: ASSASSIN, decision: "auto", onSurvive: "nothing" },
  fool: { holder: "self", duration: "once", needsFunctioning: true, causes: "any", bypassedBy: ASSASSIN, decision: "auto", onSurvive: "spend", alsoCreditedTo: ["pacifist"] },
  // LS-2d: "When a good player is executed, the Storyteller chooses whether they die or live." A Storyteller-choice row: the gate never
  // answers from it; the execution prompt shows its note (executionChoiceNames) while a Pacifist is alive, impaired or not, as before.
  // https://wiki.bloodontheclocktower.com/Pacifist
  pacifist: { holder: "anyGood", duration: "permanent", needsFunctioning: true, causes: "execution", bypassedBy: ASSASSIN, decision: "choice", onSurvive: "nothing" },
  // Not modelled: the whole action stays Manual while the holder's ability may be working.
  mayor: { ...GAP, earlyProtection: monkProtectsFromDemon },
  lleech: GAP,
  // BM-2: "The 1st time you die, you live but register as dead." Every cause (the page: "for any reason"); the Assassin kills for real
  // (PO table ruling 2026-11-12 14:07Z, page silent); a drunk or poisoned Zombuul dies for real ("If a drunk or poisoned Zombuul dies,
  // good wins"). `once` is the hidden life itself: a player who already registers as dead has used it. https://wiki.bloodontheclocktower.com/Zombuul
  zombuul: { holder: "self", duration: "once", needsFunctioning: true, causes: "any", bypassedBy: ASSASSIN, decision: "auto", onSurvive: "hiddenLife" },
  // LS-2b: "If both your alive neighbors are good, they can't die." Every cause but the Assassin. Not the Tea Lady herself.
  tealady: { holder: "neighbours", duration: "permanent", needsFunctioning: true, causes: "any", bypassedBy: ASSASSIN, decision: "auto", onSurvive: "nothing", covers: teaLadyCovers },
});
export const lifeRuleOf = (roleId: RoleId): LifeRule | undefined =>
  Object.prototype.hasOwnProperty.call(LIFE_RULES, roleId) ? LIFE_RULES[roleId] : undefined;

/** Whether a row's answer follows the seating (a row that protects neighbours): the protection-dependency stamp then includes the
 * seating and every alignment. */
export const lifeRuleReadsSeating = (roleId: RoleId): boolean => lifeRuleOf(roleId)?.holder === "neighbours";

/** Every role some row names as an equally possible reason for a survival (the Pacifist for the Fool). */
export const lifeRuleCreditedRoles: ReadonlySet<RoleId> = new Set(Object.values(LIFE_RULES).flatMap(rule => rule?.alsoCreditedTo ?? []));

/** An automatic life rule whose holder is not on the reviewed list (a Sailor's nightly drunk choice is not modelled): wherever the
 * whole roster must be reviewed before automating, this is the row-driven version of "the Sailor keeps it Manual". */
export const lifeRuleNeedsRosterReview = (roleId: RoleId): boolean => {
  const rule = lifeRuleOf(roleId);
  return !!rule && rule.decision === "auto" && !REVIEWED_INTERACTION_ROLES.has(roleId);
};

/** Characters whose ability passively poisons their nearest Townsfolk neighbours
 * (derived by the Rules Query from the seating, never stored).
 * https://wiki.bloodontheclocktower.com/No_Dashii */
export const isNeighbourPoisoner = (roleId: RoleId): boolean => roleId === "nodashii";

/** SV-3a: characters whose GAINED ability makes every player who truly holds the gained character drunk, while the gainer is alive
 * and its ability functions (derived by the Rules Query, never stored). "If this character is in play, they are drunk." "If the
 * Philosopher then dies or becomes drunk or poisoned, the player they are making drunk becomes sober again." "If the Philosopher
 * chose a character that was not in play at the time but is in play now, that character is drunk."
 * https://wiki.bloodontheclocktower.com/Philosopher */
export const drunksGainedCharacter = (roleId: RoleId): boolean => roleId === "philosopher";

/** BM-4b: the character whose game-rule fact (EVERYONE IS DRUNK) makes every other non-Traveller player drunk while it is alive and functioning.
 * "When a Minion dies by execution, all other players (except Travellers) are drunk until dusk tomorrow." https://wiki.bloodontheclocktower.com/Minstrel */
export const makesEveryoneDrunk = (roleId: RoleId): boolean => roleId === "minstrel";

/**
 * SV-3b (PO decision Q2 A, 2026-11-21): the gained abilities the app runs exactly as the real character's step, by the player who
 * gained them. Each is a wake that reads nothing of its holder's own character: the Snake Charmer swaps the holder's actual
 * character (so a Philosopher who chooses the Demon becomes it, and "the Demon becomes a poisoned Philosopher"), the Town Crier and
 * the Oracle deliver information recorded with the performed character. Every other gained ability is the Storyteller's, by hand.
 */
const GAINED_ABILITIES_RUN = new Set<RoleId>(["snakecharmer", "towncrier", "oracle"]);
export const runsGainedAbility = (roleId: RoleId): boolean => GAINED_ABILITIES_RUN.has(roleId);

/**
 * SV-3 (independent check, finding 1): the gained abilities whose every interaction was reviewed for a Philosopher who holds them
 * (docs/ai/SECTS_AND_VIOLETS_SV3_PAIRS.md): the good characters of Sects & Violets. The engine reads passive, life and registration
 * rules from a player's actual character, so a gained Soldier, Mayor, Virgin, Fool, Tea Lady or Monk (custom scripts) would be
 * silently ignored: any other gained ability sends the action to the Storyteller (Manual), with its reason.
 */
const GAINED_ABILITIES_REVIEWED = new Set<RoleId>(["clockmaker", "dreamer", "snakecharmer", "mathematician", "flowergirl", "towncrier", "oracle",
  "savant", "seamstress", "artist", "juggler", "sage", "mutant", "sweetheart", "barber", "klutz"]);
export const gainedAbilityReviewed = (roleId: RoleId): boolean => GAINED_ABILITIES_REVIEWED.has(roleId);

/**
 * LS-1: a "survives once" row (the Fool). The holder is genuinely alive and shown alive, so nothing is hidden: the row only says
 * "this death does not happen and the ability is spent". It applies when the ability has not been used and (if the row needs it)
 * functions; a drunk or poisoned holder dies for real. Another character's protection is checked FIRST by the caller: "If another
 * character's ability protects the Fool from death, the Fool does not use their ability."
 * https://wiki.bloodontheclocktower.com/Fool
 * known(false) for every other character, a spent holder, an impaired one, or a cause that bypasses the row; UNKNOWN when sobriety
 * cannot be established.
 */
export function survivesFirstDeath(query: RulesQuery, target: ParticipantBinding, cause?: LifeRuleCause): QueryAnswer<boolean> {
  const player = query.participant(target);
  const role = player && query.roleOf(player.actualRole);
  const rule = player && lifeRuleOf(player.actualRole);
  if (!player || !role || !isCanonicalRole(role) || !rule || rule.onSurvive !== "spend") return { known: true, value: false };
  // LS-2a: a bypassing cause (the Assassin) kills a Fool for real and spends nothing.
  if (cause !== undefined && rule.bypassedBy?.includes(cause)) return { known: true, value: false };
  if (rule.duration === "once" && player.abilityUsed) return { known: true, value: false };
  return rule.needsFunctioning ? query.abilityFunctions(target) : { known: true, value: true };
}

/**
 * BM-2: whether a death of `target` now is the Zombuul's FIRST death -- "you live but register as dead". Known true for a player the
 * table sees alive, whose actual (canonical) character has a hidden-life row, whose ability certainly works; known false for every
 * other player, a player who already registers as dead (their hidden life is spent: this death is real), a cause that bypasses the row
 * (the Assassin) or a drunk or poisoned holder (the death is real: "If a drunk or poisoned Zombuul dies, good wins"). UNKNOWN when
 * the holder's sobriety cannot be established: never guessed (the death gate asks; see deathAttempt). Another character's protection
 * is the caller's, checked first: "a Devil's Advocate-protected Zombuul keeps their first death".
 * https://wiki.bloodontheclocktower.com/Zombuul
 */
export function livesOnAfterDeath(query: RulesQuery, target: ParticipantBinding, cause?: LifeRuleCause): QueryAnswer<boolean> {
  const player = query.participant(target);
  const role = player && query.roleOf(player.actualRole);
  const rule = player && lifeRuleOf(player.actualRole);
  if (!player || !player.alive || hasHiddenLife(player) || !role || !isCanonicalRole(role) || !rule || rule.onSurvive !== "hiddenLife") return { known: true, value: false };
  if (cause !== undefined && rule.bypassedBy?.includes(cause)) return { known: true, value: false };
  return rule.needsFunctioning ? query.abilityFunctions(target) : { known: true, value: true };
}

/** BM-2: whether `roleId`'s own row is a hidden-life row (the Zombuul). */
export const lifeRuleHidesLife = (roleId: RoleId): boolean => lifeRuleOf(roleId)?.onSurvive === "hiddenLife";

/** `spendHandled`: the caller (the death gate) resolves a spending survival itself, after other protection, so the "spending rows
 * are not modelled here" gap must not fire. Every other caller keeps the Manual fallback for a spending row that would apply. */
export function passiveProtection(query: RulesQuery, target: ParticipantBinding, cause: LifeRuleCause, spendHandled = false): QueryAnswer<boolean> {
  const player = query.participant(target);
  const role = player && query.roleOf(player.actualRole);
  if (!player || !role || !isCanonicalRole(role)) return { known: false, reason: "This character's protection rules are not verified. Resolve the whole action manually." };
  for (const other of Object.values(query.game.players)) {
    const rule = !other.isEmpty && other.participantId && isTrulyAlive(other) ? lifeRuleOf(other.actualRole) : undefined;
    // A Storyteller-choice row only advises (the execution prompt); the gate never answers from it.
    if (!rule || rule.holder === "self" || rule.decision === "choice") continue;
    const definition = query.roleOf(other.actualRole);
    if (!definition || !isCanonicalRole(definition)) continue;
    const holder = { playerId: other.id, participantId: other.participantId! };
    // LS-2b: a modelled row that protects others (the Tea Lady) asks its helper; an unknown answer goes to the Storyteller.
    if (rule.decision === "auto" && rule.covers) {
      if (!lifeRuleStops(rule, cause)) continue;
      const covered = rule.covers(query, holder, target);
      if (!covered.known) return covered;
      if (!covered.value) continue;
      if (!rule.needsFunctioning) return { known: true, value: true };
      const working = query.abilityFunctions(holder);
      if (!working.known || working.value) return working;
      continue;
    }
    // Any other row that protects others fails closed (Manual) while its holder's ability may be working.
    const functioning = query.abilityFunctions(holder);
    if (!functioning.known || functioning.value) return { known: false, reason: `${definition.name} protection is not modeled. Resolve the whole action manually.` };
  }
  if (!isTrulyAlive(player)) return { known: true, value: false };
  const functioning = query.abilityFunctions(target);
  const rule = lifeRuleOf(player.actualRole);
  if (!rule || rule.holder !== "self") return { known: true, value: false };
  // BM-2: a hidden-life row never prevents the death the table sees (livesOnAfterDeath decides what is recorded).
  if (rule.onSurvive === "hiddenLife") return { known: true, value: false };
  if (rule.earlyProtection?.(query, target, cause)) return { known: true, value: true };
  if (rule.decision === "unmodelled") {
    if (!functioning.known || functioning.value) return { known: false, reason: unmodelledDeathReason(role.name) };
    return { known: true, value: false };
  }
  // A Storyteller-choice row is advice only (see above), and a bypassing cause goes around the row without asking anything.
  if (rule.decision === "choice" || rule.bypassedBy?.includes(cause)) return { known: true, value: false };
  // A spending row is not a prevention row: callers that cannot spend the ability (curses, direct protection questions) keep asking.
  if (rule.onSurvive === "spend") {
    if (spendHandled) return { known: true, value: false };
    const survives = survivesFirstDeath(query, target, cause);
    if (!survives.known || survives.value) return { known: false, reason: `The ${role.name} survives its first death and then loses its ability: this attempt must go through the death gate. Resolve manually.` };
    return { known: true, value: false };
  }
  if (!lifeRuleStops(rule, cause)) return { known: true, value: false };
  return rule.needsFunctioning ? functioning : { known: true, value: true };
}

/**
 * SV-5h: the Vortox's "Townsfolk abilities yield false info" (https://wiki.bloodontheclocktower.com/Vortox): known true while any Vortox
 * in play is alive, canonical and functioning (sober and healthy), and `roleId` -- the ability being PERFORMED (a gained ability
 * counts: a Philosopher who chose the Oracle performs the Oracle) -- is a canonical Townsfolk. The receiver's own drunkenness or poisoning
 * does not lift it ("even if they are drunk or poisoned, it must be false"); whether the receiver really has the ability (a Drunk only
 * shown a Townsfolk does not) is the caller's. Unknown when a living Vortox's functioning is unknown. Derived on every read, never
 * stored: the Vortox dying, or becoming drunk or poisoned, ends it at once.
 */
export function townsfolkInformationFalse(query: RulesQuery, roleId: string): QueryAnswer<boolean> {
  const receiver = query.roleOf(roleId);
  if (!receiver || !isCanonicalRole(receiver) || receiver.type !== "townsfolk") return { known: true, value: false };
  let unknown: string | null = null;
  for (const source of query.inPlay("vortox")) {
    const player = query.participant(source)!;
    const role = query.roleOf(player.actualRole);
    if (!role || !isCanonicalRole(role) || !isTrulyAlive(player)) continue;
    const functioning = query.abilityFunctions(source);
    if (!functioning.known) { unknown ??= functioning.reason; continue; }
    if (functioning.value) return { known: true, value: true };
  }
  return unknown ? { known: false, reason: unknown } : { known: true, value: false };
}

/** The Vortox's information modifier. A Townsfolk ability whose descriptor declares its truth (`falseAnswersTaught`) is NOT gated: the
 * ability coordinator applies the shared false-information rule to it (src/abilities/falseInformation.ts). Every other Townsfolk
 * information step stays wholly Manual while the rule applies, and so does every step while a Vortox's functioning is unknown.
 * Actual character and functioning matter; script membership and shown identity do not.
 */
export function passiveInformationModifiers(query: RulesQuery, roleId: string, falseAnswersTaught = false): ModifierDefinition[] {
  const rule = townsfolkInformationFalse(query, roleId);
  if (rule.known && (!rule.value || falseAnswersTaught)) return [];
  return [{ id: "character:vortox", source: "character", label: "Vortox information", scopes: ["information"] }];
}

/** Bounded reviewed interaction envelope, NOT a character automation catalog.
 * TB roles have either a query/evaluator-owned interaction or no extra passive
 * effect on the existing Night ability scopes. Mayor is checked at its death
 * target. Supported non-TB evaluators retain their existing rule-fact/query seams.
 * Everything else, including homebrew, remains whole-action Manual until its
 * relevant interactions have been reviewed. Dead unreviewed roles also remain
 * Manual: death does not prove their earlier effects have ended.
 */
export const REVIEWED_INTERACTION_ROLES: ReadonlySet<string> = new Set([
  "washerwoman", "librarian", "investigator", "chef", "empath", "fortuneteller", "undertaker", "monk", "ravenkeeper", "virgin", "slayer", "soldier", "mayor",
  "butler", "drunk", "recluse", "saint", "poisoner", "spy", "scarletwoman", "baron", "imp",
  "cultleader", "pithag", "alhadikhia", "harlot", "vortox",
  // Treacherous 30th: Innkeeper -- its cannotDie / drunk Effects are read through the shared protection and impairment queries.
  "innkeeper", "fool", "nodashii", "vigormortis", "gambler", "shabaloth", "witch", "godfather", "moonchild", "golem", "towncrier", "oracle", "professor", "assassin", "po", "pukka",
  // LS-2b: the Tea Lady's protection is a life-rules row (neighbours, registration TO the Tea Lady with the setup decisions); an
  // unknown registration goes to the Storyteller through the death gate's existing question.
  "tealady",
  // LS-2c: the Devil's Advocate's protection is a sourced survivesExecution Effect read by the death gate for executions only.
  "devilsadvocate",
  // SV-1a: the Sage only receives information when the Demon killed them (a verified Night trigger); it changes no other character.
  "sage",
  // SV-1b: the Sweetheart's DRUNK is a sourced drunk Effect read through the shared impairment query (whileSourceHasAbility).
  "sweetheart",
  // SV-1c: the Klutz's public Day choice reads registration through the shared query and records a fact; it changes no other ability.
  "klutz",
  // SV-1d: the Barber's swap is one Role resolution through the Pit-Hag's seam, after the Barber died; it changes no other ability.
  "barber",
  // SV-2a: the Snake Charmer's swap is one Role and Alignment resolution through the Pit-Hag's and the Cult Leader's seams; the
  // permanent POISONED it gives the old Demon is a sourced poisoned Effect read through the shared impairment query.
  "snakecharmer",
  // SV-2b: the Fang Gu's kill goes through the shared Demon death gate; its one jump into an Outsider is one Life, Role and Alignment
  // resolution that records the ONCE game-rule fact. It changes no other ability.
  "fanggu",
  // SV-3a: the Philosopher's choice records a gained-ability Effect on itself; the player who truly holds the gained character is
  // drunk through the shared impairment query (derived, like the No Dashii's poison). It changes no other ability.
  "philosopher",
  // SV-4a: the Cerenovus records a sourced MAD Effect (the character it is mad about being rides on the Effect); the mad player is executed
  // only by the Storyteller's own judgment through the shared execution command. It changes no other ability.
  "cerenovus",
  // SV-4c: the Evil Twin's pair is a source-free TWIN fact the Storyteller chooses at setup; the pair and its ability are derived from the two
  // players' alignments and impairment (stores/twinPair.ts), and the Night card only shows the reveals. It changes no other ability.
  "eviltwin",
  // Marionette has no ability effects of its own: it is an evil Minion who believes they are good, and every query reads its ACTUAL role and alignment.
  "marionette",
  // Information-only characters (Sects & Violets / Bad Moon Rising): each only reads game state and changes none, so it has no
  // passive effect on another character's ability. Their own answers stay with the Storyteller (REVIEWED_MANUAL, classification.ts).
  "clockmaker", "dreamer", "mathematician", "flowergirl", "savant", "seamstress", "artist", "juggler", "mutant", "chambermaid",
  // BM-1a: the Pacifist has no night step; its Storyteller-choice row only decides whether the execution prompt asks (executionChoiceFor).
  "pacifist",
  // BM-1b: the Sailor's nightly DRUNK is one sourced drunk Effect read through the shared impairment query; "can't die" is its life-rules row.
  "sailor",
  // BM-1c: the Exorcist records a source-free CHOSEN fact; the Demon's ordinary wake is suppressed by ONE shared planner rule (exorcisedDemonReason).
  "exorcist",
  // BM-2: the Zombuul's first death is its life-rules row (a hidden life recorded by the Life planner, read by the truth readers through
  // isTrulyAlive); its attack goes through the shared Demon death gate; its wake reads the Day's deaths from the Life Event Window.
  "zombuul",
  // BM-3a: the Tinker's death is the Storyteller's own tap on its seat, run through the shared death gate (cause "any"); no night row, no other effect.
  "tinker",
  // BM-3b: the Gossip's statement is a game-rule fact the Storyteller records; its death goes through the shared death gate (cause "any").
  "gossip",
  // BM-3c: the Grandmother's first-night reveal and its GRANDCHILD fact; the linked death is the shared Demon rider (BM-3d), run through the death gate.
  "grandmother",
  // BM-4a: the Courtier's DRUNK is one sourced drunk Effect (days: 3, whileSourceFunctions) read through the shared impairment query.
  "courtier",
  // BM-4b: the Minstrel has no night step and no descriptor: a Minion's execution records ONE game-rule fact (stores/minstrelDrunk.ts), and the
  // Rules Query derives every other non-Traveller player's drunkenness from it while a Minstrel is alive and functioning (rulesQuery.ts).
  "minstrel",
  // BM-4c: the Goon has no night step: the shared rider in the ability coordinator (abilities/characters/goon.ts) makes the first chooser
  // drunk until dusk and turns the Goon to their alignment, in the chooser's own commit.
  "goon",
]);
