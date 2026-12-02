import { isTrulyAlive } from "@/stores/lifeState";
import type { AbilityOperation, ParticipantBinding } from "@/stores/abilityResolution";
import type { AbilityDescriptor, AbilityEvaluation } from "../semantics";
import { grandmotherFollows } from "./grandmotherRider";
import { mayorBounceApplies } from "./passiveRules";
import { demonMayorBounce } from "./mayorBounce";
import { scarletWomanSuccession } from "./scarletWoman";
import { ask, deathAttempt, deathOf, lifeOperation, nothing, outcome, participantsOf, nameOf, requireLivingActor, survivedOutcome, tokenOutcome } from "./shared";

/**
 * Po -- GUIDED (BM-5b, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Po (snapshot 2026-11-11)
 * Spec: planning/bm5/BM5_BUILD_PROPOSAL.md (PO approved 2026-12-01; decision 3: three taps, ONE commit, no extra confirm, one Undo).
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (Section 3, the shared death rule; the Demon rider is the Grandmother's).
 *
 * "Each night*, you may choose a player: they die. If your last choice was no-one, choose 3 players tonight." Other nights only.
 *  - THE CHARGE: choosing nobody records ONE Storyteller fact `poCharged` on the Po's own seat (official 3 ATTACKS token), whether or not the
 *    ability works (a drunk or poisoned Po that chose nobody is still charged). It is removed by the three-attack action whether or not it
 *    killed anyone, and goes with the Po's character (stores/sourceAbilityLifecycle.ts). An Exorcised night commits nothing, so it neither
 *    charges nor clears ("it does not count as no-one"). A failed attack never charges: only a choice of nobody does.
 *  - UNCHARGED: one player (an ordinary Demon death through the shared gate, with the Grandmother's rider) or nobody (the charge).
 *  - CHARGED: exactly three DIFFERENT players, in order, in ONE commit. Each attack is judged against the state the earlier ones left
 *    (a death, a Fool's spend, a Grandmother's linked death), a dead target does nothing, a protected one does not die. A Goon named at a
 *    later place cuts the sequence there (the Shabaloth's rule, goon.ts), and named first makes the whole ability drunk. A drunk or
 *    poisoned Po's three kill nobody and still clear the charge.
 *  - The two inputs: the card sends exactly one shape (one player, nobody, or three players); the other input is an empty answer.
 *  - A working Mayor struck by ONE attack is the Demon's rule (the Imp's card, mayorBounce.ts). A working Mayor among a charged Po's three targets, the Po killing
 *    itself in a charged sequence, and a death a Scarlet Woman could answer stay by hand.
 */
export const PO_CHARGED = "poCharged";
export const PO_TARGET = "target";
export const PO_TRIPLE = "triple";

const removeCharge = (charges: readonly { id: string }[], po: ParticipantBinding): AbilityOperation[] =>
  charges.length ? [{ domain: "effect", intents: charges.map((effect) => ({ kind: "remove" as const, target: po, effectId: effect.id })) }] : [];

export const PO: AbilityDescriptor = {
  roleId: "po",
  timing: ["otherNight"],
  invocation: "wake",
  usage: { kind: "unlimited" },
  inputs: [
    { id: PO_TARGET, kind: "participant", source: "player", count: 1, allowNone: true, noneLabel: "Nobody", label: "Tonight's attack, or nobody" },
    { id: PO_TRIPLE, kind: "participant", source: "player", count: 3, allowNone: true, constraints: ["distinct"], label: "The three players to kill, in order" },
  ],
  hooks: ["targeting", "death"],
  independentFacts: [PO_CHARGED],
  presentation: { complexity: "simple", action: "Choose a player to kill, or nobody" },
  evaluator: (context): AbilityEvaluation => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    // A Drunk who believes they are the Po is not the Po: nothing is remembered.
    if (context.simulated) return nothing();
    const { query } = context;
    const me = context.actor.binding;
    const charges = (query.participant(me)?.effects ?? []).filter((effect) => effect.type === PO_CHARGED && effect.state === "active");
    const one = participantsOf(context.inputs, PO_TARGET) ?? [];
    const three = participantsOf(context.inputs, PO_TRIPLE) ?? [];

    if (!charges.length) {
      if (three.length) return { kind: "illegal", message: "The Po is not charged: they choose one player, or nobody." };
      // Nobody: the charge is recorded whether or not the ability works (a Storyteller fact, not an outcome of the ability).
      if (!one.length) {
        return outcome([{ domain: "effect", intents: [{ kind: "apply", target: me, effect: { type: PO_CHARGED, lifetime: { kind: "manual" } } }] }]);
      }
      if (!context.functioning) return nothing();
      const target = one[0]!;
      const alive = query.trulyAlive(target);
      if (!alive.known) return { kind: "unsupported", message: `${alive.reason} Resolve the Po's choice manually.` };
      if (!alive.value) return nothing();
      // The Mayor: the Demon's rule, as the Imp's (PO decision 2026-12-02). The Night card asks "Mayor Dies / Another Player Dies" when the Mayor is
      // tapped; without that answer (any other route) the whole action stays by hand.
      const bounce = demonMayorBounce(context, target, "The Po would die through the Mayor's bounce: not modeled. Resolve the whole action manually.");
      if (bounce.kind === "result") return bounce.result;
      if (bounce.kind === "none" && mayorBounceApplies(query, target)) return { kind: "unsupported", message: "The Mayor may have another player die instead: resolve the whole action manually." };
      const victim = bounce.kind === "victim" ? bounce.victim : target;
      const mayorDies = bounce.kind === "victim" && bounce.mayorDies;
      const death = mayorDies ? { kind: "dies" as const } : deathAttempt(context, victim, "demon");
      if (death.kind === "ask") return ask(death.message, death.requirement);
      if (death.kind === "survives" && victim !== target) {
        if (death.spend) return { kind: "unsupported", message: `${nameOf(context, victim)} survives and uses up their ability: this is not modeled for a Mayor's bounce. Resolve the whole action manually.` };
        return { kind: "illegal", message: `${nameOf(context, victim)} is protected and does not die. Choose another player.` };
      }
      if (death.kind === "survives") return survivedOutcome(death);
      const succession = scarletWomanSuccession(query, victim);
      if (succession.kind !== "none") return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
      const rider = grandmotherFollows(context, victim, death);
      if (rider.kind === "ask") return ask(rider.message, rider.requirement);
      if (rider.kind === "unsupported") return { kind: "unsupported", message: rider.message };
      return tokenOutcome(context, "po", [lifeOperation([deathOf(victim, death)]), ...rider.operations]);
    }

    // Charged: three different players, in order, and the charge goes in the same commit.
    if (one.length || three.length !== 3) return { kind: "illegal", message: "The Po is charged: they choose three players." };
    const clear = removeCharge(charges, me);
    if (!context.functioning) return outcome(clear);
    if (three.some((target) => target.participantId === me.participantId)) {
      return { kind: "unsupported", message: "The Po chose itself among the three attacks: whether the rest follow is not modeled -- resolve the whole action manually." };
    }
    if (three.some((target) => mayorBounceApplies(query, target))) {
      return { kind: "unsupported", message: "The Mayor may have another player die instead: resolve the whole action manually." };
    }
    // BM-4c (the Goon): a Goon named at a later place cuts the sequence there; the attacks before it resolve, it and the rest do not.
    const attacked = context.goonFrom === undefined ? three : three.slice(0, context.goonFrom);
    const deaths: { target: ParticipantBinding; death: Extract<ReturnType<typeof deathAttempt>, { kind: "dies" }> }[] = [];
    const spends: ParticipantBinding[] = [];
    const segments: AbilityOperation[] = [];
    let flushedSpends = 0, flushedDeaths = 0;
    const pending = () => [...spends.slice(flushedSpends).map((target) => ({ kind: "useAbility" as const, target })),
      ...deaths.slice(flushedDeaths).map(({ target, death }) => deathOf(target, death))];
    let current = query;
    const ids = three.map((target) => target.participantId);
    for (const [index, target] of attacked.entries()) {
      const chosen = current.participant(target);
      if (!chosen || !isTrulyAlive(chosen)) continue;
      const scope = { id: `po:${index + 1}:${JSON.stringify(ids)}`, label: `attack ${index + 1}` };
      const death = deathAttempt(context, target, "demon", current, scope);
      if (death.kind === "ask") return ask(death.message, death.requirement);
      if (death.kind === "survives") { if (death.spend) spends.push(target); continue; }
      const succession = scarletWomanSuccession(current, target);
      if (succession.kind !== "none") return { kind: "unsupported", message: succession.kind === "manual" ? succession.reason : "A Scarlet Woman succession for this Demon is not modeled -- resolve manually." };
      deaths.push({ target, death });
      const rider = grandmotherFollows(context, target, death, current, `po:${index + 1}`);
      if (rider.kind === "ask") return ask(rider.message, rider.requirement);
      if (rider.kind === "unsupported") return { kind: "unsupported", message: rider.message };
      if (rider.operations.length) {
        segments.push(lifeOperation(pending()), ...rider.operations);
        flushedSpends = spends.length; flushedDeaths = deaths.length;
        for (const gm of rider.died) current = current.assumingAlive(gm, false);
      }
      // If a later attack's protection depends on whether this death happened first, the order matters: the Storyteller's whole action.
      for (const later of attacked.slice(index + 1)) {
        if (later.participantId === target.participantId) continue;
        const before = context.query.protectedFrom(later, "demon");
        const after = current.assumingAlive(target, false).protectedFrom(later, "demon");
        if (before.known !== after.known || (before.known && after.known && before.value !== after.value)) {
          return { kind: "unsupported", message: "Whether a later attack is prevented depends on an earlier death happening first -- the order matters, so resolve it manually." };
        }
      }
      current = current.assumingAlive(target, false);
    }
    const rest = pending();
    const operations: AbilityOperation[] = [...segments, ...(rest.length ? [lifeOperation(rest)] : []), ...clear];
    return tokenOutcome(context, "po", operations, operations.length > 1);
  },
};
