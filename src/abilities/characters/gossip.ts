import { gameRuleFactActive, storedGameRuleFact } from "@/stores/gameRuleFacts";
import { GOSSIP_FALSE_STATEMENT, GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { isTrulyAlive } from "@/stores/lifeState";
import type { ParticipantId, StorytellerLobbyRecord } from "@/stores/types";
import type { AbilityDescriptor } from "../semantics";
import { ask, deathAttempt, deathOf, firstParticipant, lifeOperation, nothing, requireLivingActor, survivedOutcome, tokenOutcome } from "./shared";
import { scarletWomanSuccession } from "./scarletWoman";

/**
 * Gossip -- GUIDED (BM-3b, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Gossip
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 3, the shared death gate).
 *
 * "Each day, you may make a public statement. Tonight, if it was true, a player dies." Silverwick never judges truth: on the Day the Storyteller
 * taps True or False on the Gossip's Day row (PO decision 5 A, day/gossip.ts), recorded as a game-rule fact with the Gossip as its source
 * (PO ruling 2026-11-12 02:29Z: no disc), gone when the next Day begins. The statement is recorded whatever the Gossip's state at that moment
 * ("made a true statement during the day while drunk or poisoned, but is sober and healthy when their ability triggers that night, the
 * Storyteller still kills a player"): only tonight's state matters.
 *
 * From Night 2 the Gossip's card exists only for a living Gossip. Without a TRUE statement from this very Gossip it does not wake. Otherwise
 * the Storyteller taps any player on the grimoire (the Imp's card): they die through the shared death gate with the cause "any" (a protected
 * player does not die; the official advice is to choose one who will), the Gossip's own official DEAD token on them, the Gossip as the source.
 * A Gossip who died in the Day, or is killed by the Demon tonight, loses the ability (the page's example 3): their true life is read tonight.
 * A drunk or poisoned Gossip tonight: the choice is simulated and nobody dies. Two Gossips in play: by hand (one statement per type is stored).
 * A Demon the Gossip kills with a Scarlet Woman in play stays by hand, as for the Vortox.
 */

/** What the Storyteller recorded for this Gossip on the Day just gone (the fact expires when the next Day begins; the Night after Day N carries day N+1): "true", "false", or null (no statement recorded). Facts of another Gossip never count. */
export function gossipStatement(game: Pick<StorytellerLobbyRecord, "gameRuleFacts" | "phase" | "day">, gossip: ParticipantId): "true" | "false" | null {
  for (const [type, value] of [[GOSSIP_TRUE_STATEMENT, "true"], [GOSSIP_FALSE_STATEMENT, "false"]] as const) {
    const fact = storedGameRuleFact(game, type);
    const source = fact?.provenance?.sourceParticipant;
    if (fact && gameRuleFactActive(game, type) && source?.kind === "participant" && source.participantId === gossip && fact.recordedAt.phase === "day") return value;
  }
  return null;
}

/** The living, real Gossips (the actual character) of the table. */
export const livingGossips = (game: Pick<StorytellerLobbyRecord, "players">) =>
  Object.values(game.players).filter((player) => !player.isEmpty && !!player.participantId && player.actualRole === "gossip" && isTrulyAlive(player));

export const GOSSIP_MANY = "More than one Gossip is in play: whose statement is whose is not modeled -- resolve manually.";
export const GOSSIP_NO_STATEMENT = "No true statement today: the Gossip does not wake.";
export const GOSSIP_FALSE_TODAY = "Today's statement was false: nobody dies.";

export const GOSSIP: AbilityDescriptor = {
  roleId: "gossip",
  timing: ["otherNight"],
  invocation: "wake",
  usage: { kind: "unlimited" },
  inputs: [{ id: "target", kind: "participant", source: "player", label: "The player who dies" }],
  hooks: ["targeting", "death"],
  presentation: { complexity: "simple", action: "Choose a player to die" },
  evaluator: (context) => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    const { query } = context;
    if (livingGossips(query.game).length > 1) return { kind: "unsupported", message: GOSSIP_MANY };
    const statement = gossipStatement(query.game, context.actor.binding.participantId);
    if (statement !== "true") return { kind: "notApplicable", message: statement === "false" ? GOSSIP_FALSE_TODAY : GOSSIP_NO_STATEMENT };
    if (context.simulated || !context.functioning) return nothing();
    const target = firstParticipant(context.inputs, "target");
    const alive = query.trulyAlive(target);
    if (!alive.known) return { kind: "unsupported", message: alive.reason };
    if (!alive.value) return { kind: "illegal", message: "Choose a player who is alive." };
    const death = deathAttempt(context, target, "any");
    if (death.kind === "ask") return ask(death.message, death.requirement);
    if (death.kind === "survives") return survivedOutcome(death);
    const succession = scarletWomanSuccession(query, target);
    if (succession.kind !== "none") return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
    return tokenOutcome(context, "gossip", [lifeOperation([deathOf(target, death)])]);
  },
};
