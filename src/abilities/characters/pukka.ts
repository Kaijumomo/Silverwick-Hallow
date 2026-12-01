import type { AbilityOperation, ParticipantBinding } from "@/stores/abilityResolution";
import { isTrulyAlive } from "@/stores/lifeState";
import type { RulesQuery } from "@/stores/rulesQuery";
import type { EffectRecord } from "@/stores/types";
import type { AbilityDescriptor, AbilityEvaluation, AbilityEvaluationContext } from "../semantics";
import { grandmotherFollows } from "./grandmotherRider";
import { mayorBounceApplies } from "./passiveRules";
import { scarletWomanSuccession } from "./scarletWoman";
import { ask, deathAttempt, deathOf, lifeOperation, nothing, participantsOf, requireLivingActor, tokenOutcome } from "./shared";

/**
 * Pukka -- GUIDED (BM-5c, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Pukka (snapshot 2026-11-11)
 * Spec: planning/bm5/BM5_BUILD_PROPOSAL.md (PO approved 2026-12-01; decision 1: a Monk-protected or working-Soldier player is not poisoned;
 * decision 2: the player poisoned last night who is chosen again dies, the previous poison first).
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (Section 3, the shared death gate; impairment is derived).
 *
 * "Each night, choose a player: they are poisoned. The previously poisoned player dies then becomes healthy." Wakes on the first night too.
 *  - THE POISON: ONE sourced `poisoned` Effect on the chosen player (source this Pukka, persistence `whileSourceFunctions`, lifetime `manual`).
 *    A Pukka that is drunk, poisoned, dead or changed no longer poisons anyone (derived), and the pending death waits ("when the Pukka sobers
 *    up, the poison resumes and kills the player"). "Previously poisoned" is this Pukka's own manual Effect; nothing is read from History.
 *  - IN ONE COMMIT, in this order: (1) the previous victim, judged against the CURRENT state with the poison still on them (a poisoned Soldier,
 *    Sailor, Fool, Mayor or Tea Lady covering them protects nobody): dies (the Grandmother's rider follows, a Scarlet Woman is by hand) and
 *    keeps an until-dawn poison ("players the Pukka kills are still poisoned at their time of death": the Sage, the Ravenkeeper); survives
 *    (Innkeeper, Tea Lady, Monk): the poison ends; already dead (executed, killed another way): the poison ends, nobody dies again;
 *    (2) the chosen player gets the new poison unless a Monk's protection or a working Soldier blocks it (decision 1). A drunk, poisoned or
 *    simulated Pukka records the choice and changes nothing.
 *  - EXORCISED: "The Pukka does not wake to attack tonight, but a player still dies because of the Pukka's attack during the previous
 *    night." The planner runs this evaluator in its not-woken mode (descriptor.continuesWhenNotWoken): the tap is ignored and only (1) happens;
 *    with nothing pending the Pukka simply does not wake.
 *  - By hand: the Pukka choosing itself, a working Mayor as the previous victim, a Scarlet Woman that could take over, a Goon chosen
 *    (the shared Goon rider makes the Pukka drunk: no poison, and the previous victim's death waits).
 */
export const PUKKA_TARGET = "target";
const SOURCE = "pukka";

/** The Effect this Pukka's poison holds on its pending victim: the manual one (a dead victim's until-dawn poison is not "pending"). */
export function pukkaPending(query: RulesQuery, pukka: ParticipantBinding): { holder: ParticipantBinding; effect: EffectRecord }[] {
  const out: { holder: ParticipantBinding; effect: EffectRecord }[] = [];
  for (const player of Object.values(query.game.players)) {
    if (player.isEmpty || !player.participantId) continue;
    for (const effect of player.effects) {
      if (effect.type !== "poisoned" || effect.state !== "active" || effect.sourceCharacter !== SOURCE || effect.lifetime.kind !== "manual") continue;
      if (effect.sourceParticipant?.kind !== "participant" || effect.sourceParticipant.participantId !== pukka.participantId) continue;
      out.push({ holder: { playerId: player.id, participantId: player.participantId }, effect });
    }
  }
  return out;
}

/** Decision 1: a Monk's protection or a working Soldier stops the Pukka's poison ("protected from all other harmful effects of the Demon's
 * ability, such as poisoning"). A protection that only stops a DEATH (Innkeeper, Tea Lady, Sailor, Fool, Mayor) does not. */
export function poisonBlocked(query: RulesQuery, target: ParticipantBinding): { known: true; value: boolean } | { known: false; reason: string } {
  const player = query.participant(target);
  if (!player) return { known: false, reason: "The chosen player is no longer in that seat." };
  for (const effect of player.effects) {
    if (effect.type !== "safeFromDemon" || effect.state !== "active") continue;
    const applies = query.effectApplies(target, effect);
    if (!applies.known) return applies;
    if (applies.value) return { known: true, value: true };
  }
  if (player.actualRole === "soldier") {
    const works = query.abilityFunctions(target);
    if (!works.known) return works;
    if (works.value) return { known: true, value: true };
  }
  return { known: true, value: false };
}

const poison = (source: ParticipantBinding, lifetime: { kind: "manual" } | { kind: "untilDawn" }) =>
  ({ type: "poisoned", source, sourceCharacter: SOURCE, lifetime });

export const PUKKA: AbilityDescriptor = {
  roleId: "pukka",
  timing: ["firstNight", "otherNight"],
  invocation: "wake",
  usage: { kind: "unlimited" },
  inputs: [{ id: PUKKA_TARGET, kind: "participant", source: "player", count: 1, allowNone: true, noneLabel: "Nobody", label: "The player to poison" }],
  hooks: ["targeting", "death"],
  sourcedEffects: [{ type: "poisoned", persistence: "whileSourceFunctions" }],
  continuesWhenNotWoken: true,
  presentation: { complexity: "simple", action: "Choose a player to poison" },
  evaluator: (context: AbilityEvaluationContext): AbilityEvaluation => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    const { query } = context;
    const me = context.actor.binding;
    const notWoken = context.notWoken;
    const pending = pukkaPending(query, me);
    // The Exorcist's night: nothing is chosen, and with nobody pending the Pukka simply does not wake.
    if (notWoken !== undefined && !pending.length) return { kind: "notApplicable", message: notWoken };
    if (context.simulated || !context.functioning) return nothing();
    const chosen = notWoken !== undefined ? undefined : participantsOf(context.inputs, PUKKA_TARGET)?.[0];
    if (notWoken === undefined && !chosen) return { kind: "illegal", message: "The Pukka chooses a player to poison." };
    if (chosen && chosen.participantId === me.participantId) {
      return { kind: "unsupported", message: "The Pukka chose itself: the poison would work against the one who must keep it going -- resolve the whole action by hand." };
    }

    const life: AbilityOperation[] = [];
    const intents: ({ kind: "remove"; target: ParticipantBinding; effectId: string } | { kind: "apply"; target: ParticipantBinding; effect: ReturnType<typeof poison> })[] = [];
    let victimDies = false;

    for (const { holder, effect } of pending) {
      intents.push({ kind: "remove", target: holder, effectId: effect.id });
      const victim = query.participant(holder);
      if (!victim || !isTrulyAlive(victim)) continue;
      if (mayorBounceApplies(query, holder)) {
        return { kind: "unsupported", message: "The Mayor may have another player die instead: resolve the whole action manually." };
      }
      const death = deathAttempt(context, holder, "demon");
      if (death.kind === "ask") return ask(death.message, death.requirement);
      if (death.kind === "survives") {
        // Protected from the Pukka's death (Innkeeper, Tea Lady, Monk): "that player is no longer poisoned"; a Fool's spend is the gate's answer.
        if (death.spend) life.push(lifeOperation([{ kind: "useAbility", target: death.spend }]));
        continue;
      }
      const succession = scarletWomanSuccession(query, holder);
      if (succession.kind !== "none") {
        return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
      }
      const rider = grandmotherFollows(context, holder, death);
      if (rider.kind === "ask") return ask(rider.message, rider.requirement);
      if (rider.kind === "unsupported") return { kind: "unsupported", message: rider.message };
      life.push(lifeOperation([deathOf(holder, death)]), ...rider.operations);
      // "Players that the Pukka kills are still poisoned at their time of death."
      intents.push({ kind: "apply", target: holder, effect: poison(me, { kind: "untilDawn" }) });
      victimDies = victimDies || holder.participantId === chosen?.participantId;
    }

    // The new poison (never on the player who just died of the previous one: they already carry the until-dawn poison).
    if (chosen && !victimDies) {
      const blocked = poisonBlocked(query, chosen);
      if (!blocked.known) return { kind: "unsupported", message: `${blocked.reason} Resolve the Pukka's choice manually.` };
      if (!blocked.value) intents.push({ kind: "apply", target: chosen, effect: poison(me, { kind: "manual" }) });
    }
    if (!intents.length && !life.length) return nothing();
    const operations: AbilityOperation[] = [...life, ...(intents.length ? [{ domain: "effect" as const, intents }] : [])];
    return tokenOutcome(context, SOURCE, operations, operations.length > 1);
  },
};
