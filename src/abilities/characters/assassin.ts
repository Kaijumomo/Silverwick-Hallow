import { isTrulyAlive } from "@/stores/lifeState";
import type { AbilityDescriptor } from "../semantics";
import { assassinMayor, assassinMayorOffered } from "./mayorBounce";
import { participantStepKey } from "@/stores/nightProgress";
import { ASSASSIN_SUCCESSION, scarletWomanSuccession } from "./scarletWoman";
import { toldRoleChangeIntents } from "@/stores/roleResolution";
import { ask, deathAttempt, deathOf, firstParticipant, lifeOperation, nameOf, requireLivingActor, tokenOutcome } from "./shared";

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
 *  - A working Mayor ALWAYS dies, even if protected; the Storyteller may add one more death (PO ruling 2026-12-02; the Night card asks, mayorBounce.ts).
 *  - A Scarlet Woman takes over the Imp, Po or Pukka it kills in the same commit (PO ruling 2026-12-02); other Demons, and a Mayor plus a Demon in one
 *    action, stay by hand.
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
    // The Mayor (PO decision 2026-12-02): "dies, even if for some reason they could not" cannot be prevented, so a working Mayor ALWAYS dies; the
    // Storyteller keeps the option of one more death (the Mayor's redirect). The Night card asks it when the Mayor is tapped; without the answer
    // (any other route) the whole action stays by hand.
    if (assassinMayorOffered(query, target)) {
      const mayor = assassinMayor(context, target);
      if (mayor.kind === "none") return { kind: "unsupported", message: "The Mayor's ability may cause another player to die as well: resolve the whole action manually." };
      if (mayor.kind === "result") return mayor.result;
      if (mayor.kind === "mayorOnly") return tokenOutcome(context, "assassin", [lifeOperation([use, deathOf(target, { kind: "dies" })])]);
      // The extra player's death is the Mayor's redirect: an ordinary death (protections that apply to any death apply), by hand where it is not modeled.
      const extra = deathAttempt(context, mayor.extra, "any", query.assumingAlive(target, false)); // the Mayor dies in the same commit
      if (extra.kind === "ask") return ask(extra.message, extra.requirement);
      if (extra.kind === "survives") {
        if (extra.spend) return { kind: "unsupported", message: `${nameOf(context, mayor.extra)} survives and uses up their ability: this is not modeled for the Mayor's extra death. Resolve the whole action manually.` };
        return { kind: "illegal", message: `${nameOf(context, mayor.extra)} is protected and does not die. Choose another player.` };
      }
      const succession = scarletWomanSuccession(query, mayor.extra, undefined, false);
      if (succession.kind !== "none") return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
      return tokenOutcome(context, "assassin", [lifeOperation([use, deathOf(target, { kind: "dies" }), deathOf(mayor.extra, extra)])]);
    }
    const death = deathAttempt(context, target, "assassin");
    if (death.kind === "ask") return ask(death.message, death.requirement);
    if (death.kind === "survives") return spent();
    // PO decision 2026-12-02: a Scarlet Woman takes over the Imp, the Po or the Pukka the Assassin kills, in the same commit (she becomes that Demon
    // in every way, and is told). Anything uncertain, or another Demon, is the Storyteller's whole action.
    // A Scarlet Woman the dying Demon itself is impairing (the Pukka's poison) loses that impairment the moment the Demon dies, the moment her ability
    // triggers: the pages do not say whether she takes over, so it is the Storyteller's call, never decided here.
    const impairedByIt = Object.values(query.game.players).some((p) => !p.isEmpty && p.actualRole === "scarletwoman" && isTrulyAlive(p)
      && p.effects.some((effect) => effect.state === "active" && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === target.participantId));
    if (impairedByIt) return { kind: "unsupported", message: "A Scarlet Woman is impaired by the Demon being killed: whether she takes over is not decided here. Resolve the whole action manually." };
    const succession = scarletWomanSuccession(query, target, undefined, false, ASSASSIN_SUCCESSION);
    if (succession.kind === "manual") return { kind: "unsupported", message: succession.reason };
    if (succession.kind === "successor") {
      const demon = query.participant(target)!.actualRole;
      return tokenOutcome(context, "assassin", [
        lifeOperation([use, deathOf(target, death)]),
        { domain: "role", intents: toldRoleChangeIntents(query.participant(succession.target)!, demon) },
        { domain: "nightStep", day: query.game.day, stepKey: participantStepKey(succession.target.participantId, demon), status: "skipped" },
      ], true);
    }
    return tokenOutcome(context, "assassin", [lifeOperation([use, deathOf(target, death)])]);
  },
};
