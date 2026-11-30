import type { AbilityOperation, ParticipantBinding } from "@/stores/abilityResolution";
import { grandmotherOf } from "@/stores/grandchildPair";
import type { RulesQuery } from "@/stores/rulesQuery";
import type { AbilityEvaluationContext, AbilityInputRequirement } from "../semantics";
import { createRulesQuery, type RulesQueryEnvironment } from "@/stores/rulesQuery";
import { PIT_HAG_ARBITRARY_DEATHS } from "@/stores/gameRuleFacts";
import type { StorytellerLobbyRecord } from "@/stores/types";
import { answerOf, deathAttempt, deathOf, hasPitHagProtection, nameOf, withLifeTokens, type DeathDecision } from "./shared";

/**
 * Grandmother -- the linked death (BM-3d, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Grandmother
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 3, the shared death gate; the rider is one more attempt through it).
 *
 * "If the Demon kills them, you die too." ONE shared rider, called by EVERY Demon's actual kill (Imp, Zombuul, Vortox, No Dashii, Fang Gu,
 * Vigormortis, Shabaloth, Al-Hadikhia: architecture-pinned in grandmotherRider.test.ts), so the link is decided by the same code whichever
 * Demon kills, in the same transaction as the kill, never as a later step:
 *  1. The Grandchild's death actually happens (`dies`; not protected, not prevented, not a Zombuul's first death that only registers).
 *     A protected Grandchild does not die, so nothing links.
 *  2. The victim carries a standing GRANDCHILD marker (stores/grandchildPair.ts): it names the Grandmother in play, with her current identity.
 *  3. The Grandmother is truly alive in the state after the Grandchild's death (a Grandmother killed earlier, or by an earlier kill of the same
 *     action, adds nothing).
 *  4. Her ability works (a drunk or poisoned Grandmother does not die: example 3 on the page). Unknown sobriety: the Storyteller is asked.
 *  5. The page is silent when the Grandchild is, by then, no longer good: the Storyteller is asked, nothing is pre-selected.
 *  6. Her own death is itself a death attempt through the shared gate (cause "any", scoped, against the state after the Grandchild's death):
 *     the Tea Lady, the Innkeeper and the Sailor protect her; an unknown protection asks the same Yes/No as everywhere else.
 * Then ONE extra Life operation follows the Demon's kill in the same plan, recorded under the Grandmother (so a Sage who dies this way does
 * not wake: the cause is not a Demon), with her own official DEAD token. Another death of the Grandchild (an execution, the Gossip, the
 * Tinker, the Assassin, the Godfather) never calls this: only a Demon's kill does.
 */
export type GrandmotherRider =
  | { kind: "ask"; message: string; requirement: AbilityInputRequirement }
  | { kind: "unsupported"; message: string }
  /** `operations`: the Grandmother's Life operation (recorded under her), empty when nothing links; `died`: who dies with the victim. */
  | { kind: "ok"; operations: AbilityOperation[]; died: ParticipantBinding[] };

const none: GrandmotherRider = { kind: "ok", operations: [], died: [] };
const SILENT = "The page does not say what happens when the Grandchild is no longer good when the Demon kills them";

/** The id of a judgment the rider asks. JSON-encoded like the death gate's, bound to the attempt, the pair and the protection-dependency stamp. */
const judgmentId = (kind: string, attempt: string, victim: ParticipantBinding, grandmother: ParticipantBinding, stamp: string) =>
  `grandmother:${kind}@${JSON.stringify([attempt, victim.participantId, grandmother.participantId, stamp])}`;

/**
 * Decides the linked death for ONE Demon kill of `victim` (`death` is the gate's `dies` answer for them). `query` is the state the kill is
 * evaluated against (the Demon's own hypothetical one when it kills several in turn); `attempt` tells apart the kills of one action
 * ("shabaloth:1"), so a judgment answered for one never settles another.
 */
export function grandmotherFollows(
  context: AbilityEvaluationContext,
  victim: ParticipantBinding,
  death: Extract<DeathDecision, { kind: "dies" }>,
  query: RulesQuery = context.query,
  attempt = "",
): GrandmotherRider {
  // A Zombuul's first death only registers: the table sees it, the player lives on, so nobody was killed.
  if (death.livesOn === true) return none;
  const grandchild = query.participant(victim);
  const grandmother = grandchild ? grandmotherOf(query.game.players, grandchild) : null;
  if (!grandchild || !grandmother?.participantId) return none;
  const gm: ParticipantBinding = { playerId: grandmother.id, participantId: grandmother.participantId };
  const after = query.assumingAlive(victim, false);
  const alive = after.trulyAlive(gm);
  if (!alive.known) return { kind: "unsupported", message: `Whether the Grandmother is alive is not known (${alive.reason}) -- resolve the Grandmother's linked death manually.` };
  if (!alive.value) return none;
  const stamp = after.protectionDependencyStamp(gm, "any");
  const name = nameOf(context, gm);
  const ask = (kind: string, message: string, label: string): GrandmotherRider => {
    const id = judgmentId(kind, attempt, victim, gm, stamp);
    return { kind: "ask", message, requirement: { id, kind: "boolean", source: "judgment", label } };
  };
  const works = after.abilityFunctions(gm);
  if (!works.known) {
    const ruled = answerOf(context.judgments, judgmentId("works", attempt, victim, gm, stamp), "boolean");
    if (!ruled) return ask("works", `Silverwick cannot tell whether ${name}'s Grandmother ability works (${works.reason})`,
      `${name}'s Grandmother ability works (Yes: ${name} dies too when the Demon kills their Grandchild)`);
    if (!ruled.value) return none;
  } else if (!works.value) return none;
  if (grandchild.actualAlignment !== "good") {
    const ruled = answerOf(context.judgments, judgmentId("silent", attempt, victim, gm, stamp), "boolean");
    if (!ruled) return ask("silent", `${SILENT}: you decide.`, `${name} dies too, although their Grandchild is no longer good (Yes: ${name} dies)`);
    if (!ruled.value) return none;
  }
  const scope = { id: `grandmother:${attempt}:${JSON.stringify([victim.participantId, gm.participantId])}`, label: `${name}'s linked death` };
  // A Pit-Hag made a Demon tonight: every death is the Storyteller's call, and the Storyteller has just ruled that this Demon's attack kills the
  // Grandchild. The Grandmother's death is the rule's consequence of that ruling, not a second ruling: it needs no new question (only a player the
  // Pit-Hag's Storyteller protected tonight survives, as on every arbitrary death). Her working ability was settled above.
  const arbitrary = after.gameRuleFact(PIT_HAG_ARBITRARY_DEATHS);
  const own: ReturnType<typeof deathAttempt> = arbitrary.known && arbitrary.value
    ? hasPitHagProtection(after, gm) ? { kind: "survives" } : { kind: "dies" }
    : deathAttempt(context, gm, "any", after, scope);
  if (own.kind === "ask") return { kind: "ask", message: own.message, requirement: own.requirement };
  if (own.kind === "survives") return none;
  return { kind: "ok", died: [gm], operations: [{ domain: "life", intents: [deathOf(gm, own)], source: { character: "grandmother", participant: gm } }] };
}

/** The Grandmother's own DEAD token for a Demon that draws no tokens of its own (Shabaloth, Al-Hadikhia): a reminder op to put after its mechanics. */
export const grandmotherTokens = (context: AbilityEvaluationContext, rider: Extract<GrandmotherRider, { kind: "ok" }>): AbilityOperation[] =>
  withLifeTokens(context, "grandmother", rider.operations).slice(rider.operations.length);

/**
 * The Grandmother's linked death after the Storyteller ruled, on an arbitrary night (a Pit-Hag made a Demon), that the Demon's attack kills
 * `victim` ("They Die" on the Demon's card). That ruling IS a Demon's kill, so it goes through the same rider as every guided Demon kill. The
 * Pit-Hag's own Kill pill never comes here: a Pit-Hag death is not the Demon's. Returns the operations to record after the victim's death
 * (the Grandmother's Life operation under her name, then her own DEAD token), or the reason nothing could be decided here.
 */
export function arbitraryTapGrandmother(game: StorytellerLobbyRecord, environment: RulesQueryEnvironment, demon: ParticipantBinding, roleId: string, victim: ParticipantBinding):
  { ok: true; operations: AbilityOperation[] } | { ok: false; message: string } {
  const query = createRulesQuery(game, environment);
  const player = query.participant(demon);
  if (!player) return { ok: true, operations: [] };
  const context: AbilityEvaluationContext = { actor: { binding: demon, player }, roleId, simulated: false, functioning: true, inputs: {}, judgments: {}, query, constraints: [] };
  const rider = grandmotherFollows(context, victim, { kind: "dies" }, query, "tap");
  if (rider.kind === "ask") return { ok: false, message: rider.message };
  if (rider.kind === "unsupported") return { ok: false, message: rider.message };
  return { ok: true, operations: [...rider.operations, ...grandmotherTokens(context, rider)] };
}
