import type { StorytellerLobbyRecord } from "./types";
import { isTrulyAlive } from "./lifeState";
import type { RulesQueryEnvironment } from "./rulesQuery";
import { validVictoryEvidence, victoryCoverageEligibility } from "./victoryEvidence";
import { bindingOf, createRulesQuery } from "./rulesQuery";
import { executionsAt } from "./lifeEvents";
import { twinPairOf } from "./twinPair";
import { SAINT_EXECUTION_GOOD_TEAM_LOST, SAINT_EXECUTION_EVIL_TEAM_LOST, MAYOR_DAY_END_GOOD_TEAM_WON, RESOLVED_DEMON_DEATH_NO_SUCCESSOR as DEMON_DEATH_NO_SUCCESSOR, isSaintNonqualifyingEvidenceType,
  KLUTZ_CHOICE_RULING, KLUTZ_EVIL_TEAM_LOST, KLUTZ_GOOD_TEAM_LOST, VORTOX_DUSK_RULING, VORTOX_WORKING_AT_DUSK, isMastermindFinalDayType } from "./gameRuleFactRegistry";

export type EndGameEligibility = { kind: "verified"; team: "good" | "evil"; reason: "saint" | "mayor" | "demonDeath" | "twoAlive" }
  | { kind: "none" } | { kind: "unknown"; reason: string };
const unknown = (reason: string): EndGameEligibility => ({ kind: "unknown", reason });

/** Read-only assistance for the existing End control. No winner is recorded,
 * and uncertain succession or missing historical qualification stays manual. SV-4d: no route proposes "good wins" while the Evil
 * Twin's block holds ("Good can't win if both Twins live"): that proposal becomes the Storyteller's call. */
export function endGameEligibility(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): EndGameEligibility {
  const result = baseEligibility(game, environment);
  if (result.kind !== "verified") return result;
  // SV-5q: the Mastermind's final day. While its fact stands (the Demon's execution, the final Day, the Night after it) no proposal is
  // made from the ordinary routes: "evil does not win from two players being alive, and good did not win by killing the Demon". Its own
  // lines say who wins. (A Mastermind is not on the reviewed list either; this holds whatever the list says.)
  if ((game.gameRuleFacts ?? []).some((fact) => isMastermindFinalDayType(fact.type))) return unknown("The Mastermind’s final day decides the game.");
  // SV-5q: an advisory line that names the other team, or asks for a ruling, withholds the verified proposal (Q19 A: those lines keep
  // "Check before ending the game"; they must never sit beside a plain winner they contradict).
  const klutzToday = (type: string) => game.phase === "day" && (game.gameRuleFacts ?? []).some((fact) => fact.type === type && fact.recordedAt?.phase === "day" && fact.recordedAt.day === game.day);
  if (klutzToday(KLUTZ_CHOICE_RULING) || klutzToday(result.team === "good" ? KLUTZ_GOOD_TEAM_LOST : KLUTZ_EVIL_TEAM_LOST))
    return unknown("The Klutz’s choice needs the Storyteller’s ruling beside this ending.");
  if (result.team === "good" && vortoxAdvisory(game)) return unknown("The Vortox’s no-execution ending needs the Storyteller’s ruling beside this ending.");
  if (result.team !== "good") return result;
  const block = twinGoodWinBlock(game, environment);
  if (block) return unknown(block.reason);
  // The Good Twin was executed today with a functioning Evil Twin: evil wins, so no route may propose good (the block above no longer
  // holds once the Good Twin is dead).
  return twinAdvisory(game, environment) ? unknown("The Good Twin was executed: the Evil Twin's ending needs the Storyteller's ruling.") : result;
}

/** What the Evil Twin's "Good can't win if both Twins live" asks of a "good wins" proposal: `blocked` (the Evil Twin functions and both
 * Twins live), or `unknown` (the pair needs the Storyteller before anything is proposed), or null (nothing in the way). Never a winner. */
export type GoodWinBlock = { kind: "blocked"; reason: string } | { kind: "unknown"; reason: string };
export const TWINS_BLOCK_GOOD_WIN = "The Evil Twin and the Good Twin are both alive: good cannot win";

export function twinGoodWinBlock(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): GoodWinBlock | null {
  const pair = twinPairOf(game.players);
  if (pair.kind === "none") return null;
  if (pair.kind === "many") return { kind: "unknown", reason: "More than one Evil Twin is in play: the Twins need manual adjudication." };
  // A dead Evil Twin (even one a Vigormortis lets keep its ability) leaves the Twins no longer both alive.
  if (!isTrulyAlive(pair.evil)) return null;
  if (!pair.valid) return { kind: "unknown", reason: pair.reason };
  if (!isTrulyAlive(pair.other!)) return null;
  const functions = createRulesQuery(game, environment).abilityFunctions(bindingOf(pair.evil));
  if (!functions.known) return { kind: "unknown", reason: functions.reason };
  return functions.value ? { kind: "blocked", reason: TWINS_BLOCK_GOOD_WIN } : null;
}

/**
 * SV-4d: the Evil Twin's lines for the End control (a reminder only; it records nothing and ends nothing). "If the good player is
 * executed, evil wins": the Good Twin's execution this Day. An execution that did not kill is the Storyteller's ruling. The block on
 * "good wins" has its own line.
 */
export function twinAdvisory(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): string | null {
  if (game.phase !== "day") return null;
  const afterDemon = saintAfterDemonLine(game, environment);
  if (afterDemon) return afterDemon;
  const pair = twinPairOf(game.players);
  if (pair.kind !== "single" || !pair.valid || !pair.good) return null;
  const good = pair.good;
  const evil = pair.evil;
  const query = createRulesQuery(game, environment);
  // The Evil Twin character may sit on the good-aligned player (the alignments swapped): their execution is the Storyteller's ruling.
  if (good.id === evil.id) {
    const own = executionsAt(game, { phase: "day", day: game.day });
    return (own.status === "known" ? own.events : own.recorded).some((event) => event.kind === "execution" && event.subject.participantId === good.participantId)
      ? "The Good Twin was executed, and holds the Evil Twin character. Your ruling" : null;
  }
  // Dead without a retained ability: nothing left to fire. A Vigormortis-kept Evil Twin still has its ability.
  if (!isTrulyAlive(evil)) { const kept = query.retainsAbility(bindingOf(evil)); if (!kept.known || !kept.value) return null; }
  const events = executionsAt(game, { phase: "day", day: game.day });
  const executed = (events.status === "known" ? events.events : events.recorded).filter((event) => event.kind === "execution" && event.subject.participantId === good.participantId);
  if (!executed.length) return null;
  const functions = query.abilityFunctions(bindingOf(evil));
  if (functions.known && !functions.value) return null;
  const died = executed.some((event) => event.kind === "execution" && event.outcome === "died");
  if (functions.known && died) return "The Good Twin was executed. Evil wins. Check before ending the game";
  return "The Good Twin was executed but may not have died, or the Evil Twin's ability is in doubt. Your ruling";
}

/**
 * With the Demon dead and the Evil Twin's block holding, play goes on, so a Saint's execution that Day still matters ("if you die by
 * execution, your team loses"). The qualification evidence is not captured once no Demon lives (the existing rule), so this is a
 * reminder only: it names no winner and records nothing; the Storyteller checks the Saint.
 */
function saintAfterDemonLine(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): string | null {
  if (twinGoodWinBlock(game, environment)?.kind !== "blocked") return null;
  const players = Object.values(game.players).filter((player) => !player.isEmpty && !!player.participantId && !player.isTraveler);
  const isDemon = (player: (typeof players)[number]) => environment.registry.get(player.actualRole)?.type === "demon";
  if (players.some((player) => isTrulyAlive(player) && isDemon(player)) || !players.some((player) => !player.alive && isDemon(player))) return null;
  const events = executionsAt(game, { phase: "day", day: game.day });
  const saint = (events.status === "known" ? events.events : events.recorded).some((event) => event.kind === "execution" && event.outcome === "died" && event.actualRoleAtEvent === "saint");
  return saint ? "The Saint was executed after the Demon died, and both Twins live. Check before ending the game" : null;
}

/**
 * SV-4d: the line for a "good wins" route the Evil Twin's block withheld, other than the Demon's death (whose own line carries it):
 * the same wording, naming the route. Null when nothing was withheld.
 */
export function withheldGoodWinLine(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): string | null {
  const base = baseEligibility(game, environment);
  if (base.kind !== "verified" || base.team !== "good" || base.reason === "demonDeath") return null;
  const block = twinGoodWinBlock(game, environment);
  if (!block) return null;
  const route = base.reason === "saint" ? "The Saint was executed" : "The Mayor’s condition is met";
  return block.kind === "blocked" ? `${route}. ${TWINS_BLOCK_GOOD_WIN}` : `${route}. The Twins need your ruling: ${block.reason}`;
}

function baseEligibility(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment): EndGameEligibility {
  if (game.phase !== "day" && game.phase !== "night") return { kind: "none" };
  const coverage = victoryCoverageEligibility(game, environment);
  if (coverage.kind === "manual") return unknown(coverage.reason);
  const evidence = validVictoryEvidence(game);
  const positive = evidence.filter(fact => !isSaintNonqualifyingEvidenceType(fact.type));
  if (positive.length > 1) return unknown("Competing game-ending evidence needs Storyteller adjudication.");
  if (positive.length === 1 && positive[0]!.type !== DEMON_DEATH_NO_SUCCESSOR) {
    const type = positive[0]!.type;
    const saint = type === SAINT_EXECUTION_GOOD_TEAM_LOST || type === SAINT_EXECUTION_EVIL_TEAM_LOST;
    return { kind: "verified", reason: saint ? "saint" : "mayor", team: type === SAINT_EXECUTION_EVIL_TEAM_LOST || type === MAYOR_DAY_END_GOOD_TEAM_WON ? "good" : "evil" };
  }
  const players = Object.values(game.players).filter(player => !player.isEmpty && !!player.participantId);
  // BM-2: the TRUE life. A Zombuul who registers as dead is a living Demon ("the game continues"), and counts for "two alive" ("the
  // game continues if just two other players are alive"). https://wiki.bloodontheclocktower.com/Zombuul
  const living = players.filter(player => isTrulyAlive(player) && !player.isTraveler);
  const demons = living.filter(player => environment.registry.get(player.actualRole)?.type === "demon");
  // An older or corrected execution has no event-time functioning/team proof.
  if (game.lifeEventWindow.events.some(event => event.kind === "execution" && event.outcome === "died" && event.actualRoleAtEvent === "saint" && !evidence.some(fact => isSaintNonqualifyingEvidenceType(fact.type) && fact.resolutionId === event.id)))
    return unknown("The Saint execution has no retained qualification evidence.");
  if (demons.length === 0) {
    if (!positive.some(fact => fact.type === DEMON_DEATH_NO_SUCCESSOR))
      return unknown("The Demon death has no retained proof that succession fully resolved.");
    // If ordinary Good and Evil conditions occur simultaneously, Good wins.
    return { kind: "verified", team: "good", reason: "demonDeath" };
  }
  if (demons.length > 1) return unknown("Multiple Demons need manual adjudication.");
  return living.length <= 2 ? { kind: "verified", team: "evil", reason: "twoAlive" } : { kind: "none" };
}

/**
 * A reminder only (it never says who wins and records nothing): every Demon is dead but the rules cannot prove the game is over --
 * a Scarlet Woman or Mastermind is still alive, or the death's succession was not recorded. Lets the End control carry its
 * discreet "!" so the Storyteller checks, instead of the cue silently missing.
 */
export function demonGoneAdvisory(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment, twins = true): string | null {
  if (game.phase !== "day" && game.phase !== "night") return null;
  const players = Object.values(game.players).filter(player => !player.isEmpty && !!player.participantId && !player.isTraveler);
  const demon = (player: (typeof players)[number]) => environment.registry.get(player.actualRole)?.type === "demon";
  // BM-2: a Zombuul who registers as dead is a living Demon: nothing to advise.
  if (players.some(player => isTrulyAlive(player) && demon(player)) || !players.some(player => !player.alive && demon(player))) return null;
  const living = (role: string) => players.some(player => isTrulyAlive(player) && player.actualRole === role);
  if (living("scarletwoman")) return "The Demon is dead, but a Scarlet Woman is alive. Check before ending the game";
  if (living("mastermind")) return "The Demon is dead, but the Mastermind is alive. Check before ending the game";
  if (twins && twinGoodWinBlock(game, environment)?.kind === "blocked") return `The Demon is dead. ${TWINS_BLOCK_GOOD_WIN}`;
  return "The Demon is dead. Check whether the game has ended";
}

/**
 * SV-1c: a reminder only (it records nothing and ends nothing), carried on the End control's "!" like the line above. The Klutz's
 * recorded public choice: "if they are evil, your team loses" -- or, for an evil Klutz, good wins. A choice that may register either
 * way is the Storyteller's ruling. https://wiki.bloodontheclocktower.com/Klutz
 */
export function klutzAdvisory(game: Pick<StorytellerLobbyRecord, "phase" | "day" | "gameRuleFacts">, block: GoodWinBlock["kind"] | null = null): string | null {
  // Only during the Day the Klutz chose: once the Storyteller lets play go on into the night, the line goes (the fact stays).
  if (game.phase !== "day") return null;
  const has = (type: string) => (game.gameRuleFacts ?? []).some((fact) => fact.type === type && fact.recordedAt?.phase === "day" && fact.recordedAt.day === game.day);
  if (has(KLUTZ_CHOICE_RULING)) return "The Klutz chose a player who may register as evil. Your ruling";
  if (has(KLUTZ_GOOD_TEAM_LOST)) return "The Klutz chose an evil player. Evil wins. Check before ending the game";
  // SV-4d: the Evil Twin's block on "good wins" (the caller reads it: it needs the whole game).
  if (has(KLUTZ_EVIL_TEAM_LOST)) return block === "blocked" ? `The Klutz chose an evil player. ${TWINS_BLOCK_GOOD_WIN}. Check before ending the game`
    : block === "unknown" ? "The Klutz chose an evil player. Good may win, but the Twins need your ruling. Check before ending the game" : "The Klutz chose an evil player. Good wins. Check before ending the game";
  return null;
}

export const VORTOX_NO_EXECUTION_LINE = "No one was executed today and the Vortox was alive at dusk. Evil wins. Check before ending the game";
export const VORTOX_NO_EXECUTION_RULING_LINE = "No one was executed today and a Vortox was alive at dusk, but its ability or today’s record is in doubt. Your ruling";

/**
 * SV-5l: a reminder only (it records nothing and ends nothing), carried on the End control's "!" like the Klutz's line. The Vortox's
 * "Each day, if no-one is executed, evil wins": the Vortox's state at dusk is the captured fact (`captureVortoxNoExecution`); the
 * Day's executions are read live from the record, so an execution recorded late takes the line away and a retracted one brings it
 * back. Shown through the Night that follows that Day. What happens to the Vortox after dusk does not matter: the ending was at dusk.
 * https://wiki.bloodontheclocktower.com/Vortox
 */
export function vortoxAdvisory(game: Pick<StorytellerLobbyRecord, "phase" | "day" | "gameRuleFacts" | "lifeEventWindow" | "players">): string | null {
  if (game.phase !== "night") return null;
  const day = game.day - 1;
  const fact = (game.gameRuleFacts ?? []).find((fact) => (fact.type === VORTOX_WORKING_AT_DUSK || fact.type === VORTOX_DUSK_RULING) && fact.recordedAt?.phase === "day" && fact.recordedAt.day === day);
  if (!fact) return null;
  const source = fact.provenance?.sourceParticipant;
  if (source?.kind !== "participant") return null;
  const player = game.players[source.playerId];
  if (!player || player.isEmpty || player.participantId !== source.participantId) return null;
  const executions = executionsAt(game, { phase: "day", day });
  if ((executions.status === "known" ? executions.events : executions.recorded).length) return null;
  return fact.type === VORTOX_WORKING_AT_DUSK && executions.status === "known" ? VORTOX_NO_EXECUTION_LINE : VORTOX_NO_EXECUTION_RULING_LINE;
}
