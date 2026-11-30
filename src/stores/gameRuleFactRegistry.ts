import type { GameRuleFactType, LiveGameMoment, GameRuleFactRecord, StorytellerLobbyRecord, LifeEvent } from "./types";
import { isTrulyAlive } from "./lifeState";

/**
 * Phase 10G: the Game Rule Fact REGISTRY (PHASE10G Section 4.2) -- the only
 * place a fact type acquires meaning. Pure data plus the one intrinsic-lifetime
 * rule, with no store/schema imports, so BOTH the planner (gameRuleFacts.ts)
 * and the persisted-game schema (schemas.ts) read the same definitions: a
 * recovered registered fact must have exactly the lifetime the planner would
 * have given it (ASTRA-10G-004). An unregistered type has no definition here
 * and so no lifetime semantics either.
 */

/** When an applied fact expires, resolved ONCE at application. */
export type GameRuleFactExpiryRule =
  /** No automatic expiry -- the Storyteller removes it. */
  | "none"
  /** Recorded on Night N: expires on entering Day N (the following Day). */
  | "followingDay"
  /** A Day qualification remains available through the immediately following Night. */
  | "nextDay"
  /** Retained exactly as long as its current/previous-phase Life Event. */
  | "lifeEventWindow"
  /** SV-5m: recorded on Day N, kept through the following Night, Day N+1 and the Night after it: expires on entering Day N+2. */
  | "finalDay"
  /** BM-4b: recorded on Day N ("until dusk tomorrow"): kept through Night N+1 and Day N+1, expires on entering Night N+2. */
  | "duskTomorrow";

export type GameRuleFactDefinition = {
  type: GameRuleFactType;
  /** Short Storyteller-facing name. */
  label: string;
  /** What it means, in one sentence (presentation only). */
  description: string;
  /** The live phases in which the fact may be applied. */
  applicablePhases: readonly ("night" | "day")[];
  expiry: GameRuleFactExpiryRule;
  /** Recorded only by the atomic qualifying-event planner, never generic fact apply. */
  captureOnly?: true;
};

export const PIT_HAG_ARBITRARY_DEATHS = "pitHagArbitraryDeaths";
/** The character id the Pit-Hag records as the source of its changes and attacks (provenance.sourceCharacter, effect.sourceCharacter). */
export const PIT_HAG_SOURCE = "pithag";
export const TOYMAKER_DEMON_SKIP_OCCURRED = "toymakerDemonSkipOccurred";
export const SAINT_EXECUTION_GOOD_TEAM_LOST = "saintExecutionGoodTeamLost";
export const SAINT_EXECUTION_EVIL_TEAM_LOST = "saintExecutionEvilTeamLost";
export const SAINT_EXECUTION_GOOD_TEAM_NOT_QUALIFIED = "saintExecutionGoodTeamNotQualified";
export const SAINT_EXECUTION_EVIL_TEAM_NOT_QUALIFIED = "saintExecutionEvilTeamNotQualified";
export const MAYOR_DAY_END_GOOD_TEAM_WON = "mayorDayEndGoodTeamWon";
export const MAYOR_DAY_END_EVIL_TEAM_WON = "mayorDayEndEvilTeamWon";
export const RESOLVED_DEMON_DEATH_NO_SUCCESSOR = "resolvedDemonDeathNoSuccessor";
/** SV-1c: the Klutz's public choice (https://wiki.bloodontheclocktower.com/Klutz), recorded with the Klutz as its source. Not game-ending
 * evidence yet (SV-5): the End control only carries an advisory line. A good choice, or a drunk or poisoned Klutz, records no fact. */
export const KLUTZ_GOOD_TEAM_LOST = "klutzGoodTeamLost";
export const KLUTZ_EVIL_TEAM_LOST = "klutzEvilTeamLost";
export const KLUTZ_CHOICE_RULING = "klutzChoiceRuling";
/** SV-2b: the Fang Gu's official ONCE token (https://wiki.bloodontheclocktower.com/Fang_Gu), as a game-rule fact with no disc (PO ruling
 * 2026-11-12): the first Outsider a Fang Gu killed has become the Fang Gu. "This reminder stays there for the rest of the game. Don't
 * remove it, even if the Fang Gu dies or changes character." Recorded only inside the Fang Gu's resolution. */
export const FANG_GU_ONCE = "fangGuOnce";
/** SV-5l: the Vortox's "Each day, if no-one is executed, evil wins" (https://wiki.bloodontheclocktower.com/Vortox). What cannot be read
 * back later is the Vortox's state when the Day ended (poison from a Poisoner expires at dusk), so that is what is captured, only at
 * the Day-to-Night boundary, with the Vortox as its source, recorded at the Day it names. Whether anyone was executed that Day is read
 * live from the execution record (kept through the following Night), so a late-recorded or retracted execution counts either way.
 * Not game-ending evidence yet (the endings part promotes it): the End control carries an advisory line, and the Storyteller ends the
 * game. RULING: the Vortox's functioning at dusk was not known. */
export const VORTOX_WORKING_AT_DUSK = "vortoxWorkingAtDusk";
export const VORTOX_DUSK_RULING = "vortoxDuskRuling";
export const VORTOX_DAY_END_TYPES = [VORTOX_WORKING_AT_DUSK, VORTOX_DUSK_RULING] as const;
export const isVortoxDayEndType = (type: string): boolean => (VORTOX_DAY_END_TYPES as readonly string[]).includes(type);
/** SV-5m: the Mastermind's "If the Demon dies by execution (ending the game), play for 1 more day. If a player is then executed, their
 * team loses" (https://wiki.bloodontheclocktower.com/Mastermind). Captured only inside the accepted execution of the last living Demon,
 * with the Mastermind as its source and that execution's Life Event id as its `resolutionId` (so Undo, a retraction or an amendment of
 * the execution takes it away: `reconcileMastermindFinalDay`). Recorded on the Day of the execution and kept through the final Day and the
 * Night after it. RULING: the ability may have triggered (its functioning was not known, a jinx, a Zombuul, an unresolved succession):
 * the Storyteller decides. Not game-ending evidence: the End control carries advisory lines, and the Storyteller ends the game. */
export const MASTERMIND_FINAL_DAY = "mastermindFinalDay";
export const MASTERMIND_FINAL_DAY_RULING = "mastermindFinalDayRuling";
export const MASTERMIND_FINAL_DAY_TYPES = [MASTERMIND_FINAL_DAY, MASTERMIND_FINAL_DAY_RULING] as const;
export const isMastermindFinalDayType = (type: string): boolean => (MASTERMIND_FINAL_DAY_TYPES as readonly string[]).includes(type);
/** BM-3b: the Gossip's public statement of the Day (https://wiki.bloodontheclocktower.com/Gossip), the Storyteller's own call, recorded with the
 * Gossip as its source and kept through that Night. TRUE is what tonight's wake reads (PO ruling 2026-11-12 02:29Z: a game-rule fact, no disc);
 * FALSE exists only so the Day row shows its done pill and stops asking: no Gossip death follows from it. Both end on entering the next Day. */
export const GOSSIP_TRUE_STATEMENT = "gossipTrueStatement";
export const GOSSIP_FALSE_STATEMENT = "gossipFalseStatement";
/** BM-4b: the Minstrel's "When a Minion dies by execution, all other players (except Travellers) are drunk until dusk tomorrow"
 * (https://wiki.bloodontheclocktower.com/Minstrel), PO ruling 2026-11-12: EVERYONE IS DRUNK is a game-rule fact, no disc per seat. Captured
 * inside the accepted execution (the Mastermind's pattern) with the Minstrel as its source and that execution's Life Event id as its
 * `resolutionId`, or recorded by hand with the official token (reminderRuleFacts.ts; no source, no resolutionId). The Rules Query reads it as a
 * DERIVED impairment of every non-Traveller but a Minstrel, while a Minstrel is truly alive and functioning (rulesQuery.ts `minstrelDrunk`).
 * Recorded on Day D, it ends on entering Night D+2. A second Minion executed on Day D+1 renews it.
 * MINSTREL_NOT_TRIGGERED: the Storyteller's "No" to the one question asked when the executed player may have registered as a Minion (a Recluse
 * or Spy): it only gives the Day row its done pill; no drunkenness follows from it. Recorded on Day D, kept through the next Night. */
export const MINSTREL_EVERYONE_DRUNK = "minstrelEveryoneDrunk";
export const MINSTREL_NOT_TRIGGERED = "minstrelNotTriggered";
export const VICTORY_EVIDENCE_TYPES = [SAINT_EXECUTION_GOOD_TEAM_LOST, SAINT_EXECUTION_EVIL_TEAM_LOST, SAINT_EXECUTION_GOOD_TEAM_NOT_QUALIFIED, SAINT_EXECUTION_EVIL_TEAM_NOT_QUALIFIED, MAYOR_DAY_END_GOOD_TEAM_WON, MAYOR_DAY_END_EVIL_TEAM_WON, RESOLVED_DEMON_DEATH_NO_SUCCESSOR] as const;
export const isVictoryEvidenceType = (type: string): boolean => (VICTORY_EVIDENCE_TYPES as readonly string[]).includes(type);
/** SV-5p: the Demons whose death the resolved-death proof covers. The Imp on Day and Night (its night self-pass is checked); the four
 * Sects & Violets Demons on the Day only (an execution or a Slayer's shot; Q20 A): a night death of one stays the Storyteller's check. */
/** BM-2: the Zombuul's REAL death (never its first, which only registers) is proved on the Day, like the S&V Demons'. */
export const PROVED_DEMONS = ["imp", "fanggu", "nodashii", "vigormortis", "vortox", "zombuul"] as const;
export const isProvedDemon = (role: unknown): boolean => typeof role === "string" && (PROVED_DEMONS as readonly string[]).includes(role);
export const isDayOnlyProvedDemon = (role: unknown): boolean => isProvedDemon(role) && role !== "imp";
export const isSaintNonqualifyingEvidenceType = (type: string): boolean => type === SAINT_EXECUTION_GOOD_TEAM_NOT_QUALIFIED || type === SAINT_EXECUTION_EVIL_TEAM_NOT_QUALIFIED;

/**
 * The original two Phase 10G facts plus the seven finite B8 qualifications
 * approved by the temporal-evidence extension. B8 facts are capture-only.
 *  - pitHagArbitraryDeaths: a functioning Pit-Hag made a Demon tonight, so
 *    deaths tonight are arbitrary (matrix Section 12). Night only; expires on
 *    entering the following Day.
 *  - toymakerDemonSkipOccurred: the Demon has made the Toymaker's required
 *    no-attack skip (matrix Section 16). The POSITIVE fact only -- "skip still
 *    required" is derived, never stored. No automatic expiry.
 */
export const GAME_RULE_FACT_REGISTRY: ReadonlyMap<GameRuleFactType, GameRuleFactDefinition> = new Map<GameRuleFactType, GameRuleFactDefinition>([
  [PIT_HAG_ARBITRARY_DEATHS, {
    type: PIT_HAG_ARBITRARY_DEATHS,
    label: "Arbitrary deaths tonight",
    description: "A Pit-Hag made a Demon tonight: deaths tonight are arbitrary -- the Storyteller decides each death.",
    applicablePhases: ["night"],
    expiry: "followingDay",
  }],
  [TOYMAKER_DEMON_SKIP_OCCURRED, {
    type: TOYMAKER_DEMON_SKIP_OCCURRED,
    label: "Toymaker skip made",
    description: "The Demon has chosen not to attack at least once, satisfying the Toymaker's required skip.",
    applicablePhases: ["night", "day"],
    expiry: "none",
  }],
  ...VICTORY_EVIDENCE_TYPES.filter(type => type !== RESOLVED_DEMON_DEATH_NO_SUCCESSOR).map(type => [type, {
    type, label: "Game-ending qualification", description: "Verified qualification at an authoritative event or Day-end boundary; the Storyteller declares the winner.",
    applicablePhases: ["day"] as const, expiry: "nextDay" as const, captureOnly: true as const,
  }] as const),
  [RESOLVED_DEMON_DEATH_NO_SUCCESSOR, {
    type: RESOLVED_DEMON_DEATH_NO_SUCCESSOR, label: "Demon death resolved", description: "A verified complete death resolution left no living Demon and no unresolved successor.",
    applicablePhases: ["night", "day"], expiry: "lifeEventWindow", captureOnly: true,
  }],
  [KLUTZ_GOOD_TEAM_LOST, {
    type: KLUTZ_GOOD_TEAM_LOST, label: "The Klutz chose an evil player",
    description: "A sober and healthy good Klutz publicly chose an evil player: the good team loses. The Storyteller ends the game.",
    applicablePhases: ["day"], expiry: "none",
  }],
  [KLUTZ_EVIL_TEAM_LOST, {
    type: KLUTZ_EVIL_TEAM_LOST, label: "The evil Klutz chose an evil player",
    description: "A sober and healthy evil Klutz publicly chose an evil player: the evil team loses and good wins. The Storyteller ends the game.",
    applicablePhases: ["day"], expiry: "none",
  }],
  [KLUTZ_CHOICE_RULING, {
    type: KLUTZ_CHOICE_RULING, label: "The Klutz's choice is your ruling",
    description: "The Klutz publicly chose a player who may register as good or evil: the Storyteller rules whether the Klutz's team loses.",
    applicablePhases: ["day"], expiry: "none",
  }],
  [FANG_GU_ONCE, {
    type: FANG_GU_ONCE, label: "ONCE",
    description: "A Fang Gu has taken an Outsider's place; it cannot happen again this game.",
    // Night: the jump. Day too (SV-2c): the Storyteller may place the ONCE token by hand at any time, and it records this fact.
    applicablePhases: ["night", "day"], expiry: "none",
  }],
  [GOSSIP_TRUE_STATEMENT, {
    type: GOSSIP_TRUE_STATEMENT, label: "The Gossip's statement was true",
    description: "The Gossip made a true public statement today: if the Gossip is sober and healthy tonight, a player dies. It ends when the next Day begins.",
    applicablePhases: ["day"], expiry: "nextDay",
  }],
  [GOSSIP_FALSE_STATEMENT, {
    type: GOSSIP_FALSE_STATEMENT, label: "The Gossip's statement was false",
    description: "The Gossip made a false public statement today: nobody dies from it tonight. It ends when the next Day begins.",
    applicablePhases: ["day"], expiry: "nextDay",
  }],
  ...VORTOX_DAY_END_TYPES.map(type => [type, {
    type, label: type === VORTOX_WORKING_AT_DUSK ? "A Vortox was alive, sober and healthy at dusk" : "A Vortox at dusk: your ruling",
    description: type === VORTOX_WORKING_AT_DUSK
      ? "When the Day ended, a sober and healthy Vortox was alive: if nobody was executed that Day, evil wins. The Storyteller ends the game."
      : "When the Day ended, a Vortox was alive but whether its ability worked is the Storyteller's ruling.",
    applicablePhases: ["day"] as const, expiry: "nextDay" as const, captureOnly: true as const,
  }] as const),
  [MINSTREL_EVERYONE_DRUNK, {
    type: MINSTREL_EVERYONE_DRUNK, label: "EVERYONE IS DRUNK",
    description: "A Minion died by execution while a sober and healthy Minstrel was alive: every other player (except Travellers) is drunk until dusk tomorrow.",
    applicablePhases: ["day"], expiry: "duskTomorrow",
  }],
  [MINSTREL_NOT_TRIGGERED, {
    type: MINSTREL_NOT_TRIGGERED, label: "The Minstrel did not trigger",
    description: "The Storyteller ruled that the executed player did not register as a Minion: nobody is drunk from the Minstrel.",
    applicablePhases: ["day"], expiry: "nextDay",
  }],
  ...MASTERMIND_FINAL_DAY_TYPES.map(type => [type, {
    type, label: type === MASTERMIND_FINAL_DAY ? "The Mastermind's final day" : "The Mastermind's final day: your ruling",
    description: type === MASTERMIND_FINAL_DAY
      ? "The last Demon died by execution while a sober and healthy Mastermind was alive: play goes on for one more day. Then, if a good player is executed, evil wins; if an evil player or nobody is executed, good wins. The Storyteller ends the game."
      : "The last Demon died by execution and a Mastermind may have kept the game going for one more day: the Storyteller's ruling.",
    applicablePhases: ["day"] as const, expiry: "finalDay" as const, captureOnly: true as const,
  }] as const),
]);

export const gameRuleFactDefinition = (type: unknown): GameRuleFactDefinition | undefined =>
  typeof type === "string" && GAME_RULE_FACT_REGISTRY.has(type) ? GAME_RULE_FACT_REGISTRY.get(type) : undefined;

/**
 * The exact expiry boundary of a registered fact recorded at `recordedAt`
 * (resolved once, at application). Undefined means the fact never expires
 * automatically.
 */
export function registeredGameRuleFactExpiry(definition: GameRuleFactDefinition, recordedAt: LiveGameMoment): LiveGameMoment | undefined {
  if (definition.expiry === "followingDay" && recordedAt.phase === "night") return { phase: "day", day: recordedAt.day };
  if (definition.expiry === "nextDay" && recordedAt.phase === "day") return { phase: "day", day: recordedAt.day + 1 };
  if (definition.expiry === "lifeEventWindow") return { phase: recordedAt.phase, day: recordedAt.day + 1 };
  if (definition.expiry === "finalDay" && recordedAt.phase === "day") return { phase: "day", day: recordedAt.day + 2 };
  if (definition.expiry === "duskTomorrow" && recordedAt.phase === "day") return { phase: "night", day: recordedAt.day + 2 };
  return undefined;
}

/** Current evidence is self-contained in the existing finite fact shape. Saint
 * resolutionId deliberately names the EXACT execution LifeEvent.id, not its
 * possibly shared action resolutionId. History snapshots are not current facts
 * and therefore do not need a still-retained event. No text carries mechanics. */
export function victoryEvidenceInvalidReason(game: Pick<StorytellerLobbyRecord, "players" | "phase" | "day" | "lifeEventWindow">, fact: GameRuleFactRecord): string | null {
  if (!isVictoryEvidenceType(fact.type)) return null;
  const source = fact.provenance?.sourceParticipant;
  const saint = fact.type === SAINT_EXECUTION_GOOD_TEAM_LOST || fact.type === SAINT_EXECUTION_EVIL_TEAM_LOST || isSaintNonqualifyingEvidenceType(fact.type);
  const demon = fact.type === RESOLVED_DEMON_DEATH_NO_SUCCESSOR;
  const claimed = fact.provenance?.sourceCharacter;
  const role = demon ? (isProvedDemon(claimed) ? claimed! : "imp") : saint ? "saint" : "mayor";
  if (!source || source.kind !== "participant" || !source.participantId || fact.provenance?.sourceCharacter !== role || fact.provenance.reason !== undefined || fact.provenance.note !== undefined) return "Qualification requires its exact character and durable participant source.";
  const player = game.players[source.playerId];
  if (!player || player.isEmpty || player.participantId !== source.participantId) return "Qualification source no longer belongs to this game.";
  if (player.actualRole !== role) return "Qualification source character no longer matches its captured identity.";
  if (!demon) {
    const team = fact.type === SAINT_EXECUTION_GOOD_TEAM_LOST || fact.type === SAINT_EXECUTION_GOOD_TEAM_NOT_QUALIFIED || fact.type === MAYOR_DAY_END_GOOD_TEAM_WON ? "good" : "evil";
    if (player.actualAlignment !== team) return "Qualification source team no longer matches its captured identity.";
  }
  if ((!demon && fact.recordedAt.phase !== "day") || fact.expiresAt?.phase !== fact.recordedAt.phase || fact.expiresAt.day !== fact.recordedAt.day + 1) return "Qualification has an invalid lifetime.";
  if (demon) {
    if (isDayOnlyProvedDemon(role) && fact.recordedAt.phase !== "day") return "This Demon's death is proved only on the Day.";
    const event = game.lifeEventWindow.events.find(event => event.id === fact.resolutionId);
    if (!event || !(event.kind === "death" || event.kind === "execution" && event.outcome === "died") || event.actualRoleAtEvent !== role || event.moment.phase !== fact.recordedAt.phase || event.moment.day !== fact.recordedAt.day || event.subject.participantId !== source.participantId || event.subject.playerId !== source.playerId) return "Demon resolution must reference its exact retained Demon death.";
    if (player.actualRole !== role || isTrulyAlive(player) || Object.values(game.players).some(player => !player.isEmpty && isTrulyAlive(player) && player.actualRole === role)) return "Demon resolution requires its dead Demon identity and no living Demon of that character.";
  } else if (saint) {
    const event = game.lifeEventWindow.events.find(event => event.id === fact.resolutionId);
    if (!event || event.kind !== "execution" || event.outcome !== "died" || event.actualRoleAtEvent !== "saint" || event.moment.day !== fact.recordedAt.day || event.subject.participantId !== source.participantId || event.subject.playerId !== source.playerId) return "Saint qualification must reference its exact retained execution death.";
  } else {
    if (fact.resolutionId !== undefined) return "Mayor qualification references a Day-end boundary, not a Life Event.";
    if (game.phase !== "ended" && (game.phase !== "night" || game.day !== fact.recordedAt.day + 1)) return "Mayor qualification is valid only after its exact Day-end boundary.";
    const coverage = game.lifeEventWindow.coverageFrom;
    if (coverage.day > fact.recordedAt.day || game.lifeEventWindow.events.some(event => event.kind === "execution" && event.moment.day === fact.recordedAt.day)) return "Mayor qualification requires its covered Day with no execution.";
  }
  return null;
}

/** Only this narrow pair can coexist: a Saint did NOT qualify earlier, then
 * the last Demon died. The negative Saint evidence remains necessary so its
 * execution is never reinterpreted after impairment expires. */
export function victoryEvidenceCollectionInvalidReason(facts: readonly GameRuleFactRecord[], events?: readonly LifeEvent[]): string | null {
  const evidence = facts.filter(fact => isVictoryEvidenceType(fact.type));
  if (evidence.length <= 1) return null;
  if (evidence.length === 2) {
    const demon = evidence.find(fact => fact.type === RESOLVED_DEMON_DEATH_NO_SUCCESSOR);
    const saint = evidence.find(fact => isSaintNonqualifyingEvidenceType(fact.type));
    if (demon && saint) {
      const ordinal = (moment: LiveGameMoment) => moment.day * 2 - (moment.phase === "night" ? 1 : 0);
      if (ordinal(demon.recordedAt) < ordinal(saint.recordedAt)) return "Resolved Demon death cannot precede the retained Saint execution.";
      if (events && ordinal(demon.recordedAt) === ordinal(saint.recordedAt) && events.findIndex(event => event.id === demon.resolutionId) <= events.findIndex(event => event.id === saint.resolutionId)) return "Resolved Demon death must follow the exact retained Saint execution.";
      return null;
    }
  }
  return "Only a resolved Demon death and one nonqualifying Saint execution may coexist.";
}
