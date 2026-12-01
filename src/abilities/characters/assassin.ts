import type { AbilityDescriptor } from "../semantics";
import { mayorBounceApplies } from "./passiveRules";
import { scarletWomanSuccession } from "./scarletWoman";
import { ask, deathAttempt, deathOf, firstParticipant, lifeOperation, requireLivingActor, tokenOutcome } from "./shared";

/**
 * Assassin -- GUIDED (BM-5a, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Assassin (snapshot 2026-11-11)
 * Spec: planning/bm5/BM5_BUILD_PROPOSAL.md (PO approved 2026-12-01).
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (Section 3, the shared death rule).
 *
 * "Once per game, at night*, choose a player: they die, even if for some reason they could not." Other nights only; the Professor's card
 * (a tap on the board, "Not Tonight" shakes the head and uses nothing). A choice SPENDS the one use, whoever the Assassin is: a drunk,
 * poisoned or simulated Assassin kills nobody but still loses the ability ("they use their ability, but nothing happens").
 *  - The kill goes through the shared death gate with the `assassin` cause, which goes around the Sailor, Fool, Soldier, Tea Lady and the
 *    Zombuul's hidden life (LS-2a) and is stopped only by a Pit-Hag night's own question. No Grandmother rider (a Minion's kill is not a Demon's).
 *  - A dead target: nothing happens, the use is spent. Itself: allowed, the Assassin dies.
 *  - A working Mayor (the Storyteller may choose a different player dies) and a death a Scarlet Woman could answer stay by hand (PO decision Q4).
 *  - The Goon: a WORKING Assassin that chooses the Goon kills it and the Goon turns evil (the shared Goon rider still marks the Assassin drunk
 *    and flips the alignment, but the Assassin's own kill resolves first: GOON_RESOLVES_FIRST in goon.ts).
 * The ability is spent with the `useAbility` Life intent, so the NO ABILITY token, the vanishing night row and Undo all follow the shared rules.
 */
export const ASSASSIN_TARGET = "target";

export const ASSASSIN: AbilityDescriptor = {
  roleId: "assassin",
  timing: ["otherNight"],
  invocation: "wake",
  usage: { kind: "oncePerGame" },
  inputs: [{ id: ASSASSIN_TARGET, kind: "participant", source: "player", label: "The player to kill" }],
  hooks: ["targeting", "death"],
  presentation: { complexity: "simple", action: "Once per game, choose a player: they die, even if protected" },
  evaluator: (context) => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    const { query } = context;
    const use = { kind: "useAbility" as const, target: context.actor.binding };
    const spent = () => tokenOutcome(context, "assassin", [lifeOperation([use])]);
    if (context.simulated || !context.functioning) return spent();
    const target = firstParticipant(context.inputs, ASSASSIN_TARGET);
    const alive = query.trulyAlive(target);
    if (!alive.known) return { kind: "unsupported", message: `${alive.reason} Resolve the Assassin's choice manually.` };
    if (!alive.value) return spent();
    if (mayorBounceApplies(query, target)) {
      return { kind: "unsupported", message: "The Mayor may have another player die instead, and the Assassin's page does not say how that works: resolve the whole action manually." };
    }
    const death = deathAttempt(context, target, "assassin");
    if (death.kind === "ask") return ask(death.message, death.requirement);
    if (death.kind === "survives") return spent();
    const succession = scarletWomanSuccession(query, target, undefined, false);
    if (succession.kind !== "none") {
      return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
    }
    return tokenOutcome(context, "assassin", [lifeOperation([use, deathOf(target, death)])]);
  },
};
