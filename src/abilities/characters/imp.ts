import { needsShownIdentity } from "@/stores/identity";
import { participantStepKey } from "@/stores/nightProgress";
import { toldRoleChangeIntents } from "@/stores/roleResolution";
import type { AbilityDescriptor, AbilityEvaluation, AbilityEvaluationContext } from "../semantics";
import type { ParticipantBinding } from "@/stores/abilityResolution";
import type { RulesQuery } from "@/stores/rulesQuery";
import { answerOf, ask, deathAttempt, mayorBounceOffered, firstParticipant, followUpParticipant, lifeOperation, nameOf, nothing, subjectId, survivedOutcome, tokenOutcome, requireLivingActor, deathOf } from "./shared";
import { grandmotherFollows } from "./grandmotherRider";
import { scarletWomanSuccession } from "./scarletWoman";
import { isTrulyAlive } from "@/stores/lifeState";

/**
 * Imp -- GUIDED, with the narrow Scarlet Woman dependency.
 * docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md Sections 6 and 18.1.
 *
 * "Each night*, choose a player: they die. If you kill yourself this way, a
 * Minion becomes the Imp." Any target (alive / dead / self).
 *  - another player: dead -> nothing; alive -> a Demon-caused death unless
 *    protected (protectedFrom "demon"; unknown -> judgment).
 *  - self: a star-pass happens ONLY if the Imp actually dies from this
 *    ability (protected -> no death, no star-pass). Then, in this order:
 *      1. the old Imp's death;
 *      2. the successor: a living canonical Scarlet Woman whose ability
 *         functions MUST be chosen when at least 5 non-Traveller players were
 *         alive immediately before the death; otherwise any living Minion
 *         (one -> deterministic; several -> the Storyteller's choice; none ->
 *         no star-pass). A non-functioning Scarlet Woman is an ordinary
 *         candidate;
 *      3. the successor's Role change to the Imp, with their perception (they
 *         are told they are the Imp);
 *      4. the new Imp's own participant-scoped Imp step tonight is marked
 *         SKIPPED in the same snapshot, so the Night Order (and the
 *         coordinator) never grant that new Imp a second attack tonight --
 *         `abilityUsed` is never faked for this.
 *  - impaired / simulated: the choice is simulated; no death, no star-pass.
 * Game end is not decided here (Section 6).
 */
export const SUCCESSOR = "successor";
/** The Mayor's bounce, asked of the Storyteller on the Imp's own card: first whether another player dies instead, then who. The ids carry
 * the Mayor, so an answer given for one Mayor can never be used for another. */
export const MAYOR_BOUNCE = "mayor:bounce";
export const MAYOR_REPLACEMENT = "mayor:replacement";
export const swFunctionsJudgment = (participantId: string) => `scarletWoman:functions:${participantId}`;

/** Ordinary perception the seam can update truthfully: shown as their own
 * character, no concealed identity. Anything else is not invented here. */
const ordinaryPerception = (query: RulesQuery, binding: ParticipantBinding) => {
  const player = query.participant(binding);
  return !!player && player.shownRole === player.actualRole && !needsShownIdentity(player.actualRole) &&
    !["drunk_fake_role_behavior", "marionette_fake_good_behavior", "fake_demon_behavior"].includes(player.behaviorMode);
};

function successor(context: AbilityEvaluationContext): { binding: ParticipantBinding } | { evaluation: AbilityEvaluation } | null {
  const { query } = context;
  const seated = query.game.seatOrder.map((id) => query.game.players[id]).filter((p) => !!p && !p.isEmpty && !!p.participantId);
  const binding = (p: (typeof seated)[number]): ParticipantBinding => ({ playerId: p!.id, participantId: p!.participantId! });
  let candidates: ParticipantBinding[] | undefined;
  const priority = scarletWomanSuccession(query, context.actor.binding);
  if (priority.kind === "manual") return { evaluation: { kind: "unsupported", message: priority.reason } };
  if (priority.kind === "successor") candidates = [priority.target];
  // Only an actual, unprevented self-death reaches here. A functioning
  // Scarlet Woman has mandatory priority; otherwise optional Minion
  // registration can change the eligible set and remains wholly Manual.
  if (!candidates) {
    candidates = [];
    const chosen = followUpParticipant(context, context.inputs, SUCCESSOR);
    if (chosen && "refusal" in chosen) return { evaluation: chosen.refusal };
    const possible = seated.filter(player => isTrulyAlive(player!) && !player!.isTraveler && player!.participantId !== context.actor.binding.participantId);
    // An existing explicit Storyteller choice of a definite Minion does not
    // depend on how an unchosen Spy/Recluse registers. With no such choice,
    // every possible candidate matters to the automatic selection.
    const relevant = chosen ? possible.filter(player => player!.participantId === chosen.binding.participantId) : possible;
    if (chosen && !relevant.length) return { evaluation: { kind: "illegal", message: "The new Imp must be an eligible living Minion." } };
    // A character that MAY register as a Minion (a Recluse) is never decided here: the Storyteller's explicit
    // choice of it is the ruling; with none made, it is offered as a possible successor and never skipped.
    const uncertain: ParticipantBinding[] = [];
    for (const player of relevant) {
      const target = binding(player);
      const registered = query.registersAsType(target, "minion", "imp");
      if (!registered.known) { if (chosen) candidates.push(target); else uncertain.push(target); continue; }
      if (registered.value) candidates.push(target);
    }
    if (chosen && !candidates.length) return { evaluation: { kind: "illegal", message: "The new Imp must be an eligible living Minion." } };
    if (uncertain.length) {
      return { evaluation: ask("The Imp died by its own ability: the Storyteller chooses which living Minion becomes the Imp (a Recluse may register as one).",
        { id: SUCCESSOR, kind: "participant", source: "storyteller", label: "The Minion who becomes the Imp" }) };
    }
  }
  if (!candidates.length) return null;
  const chosen = followUpParticipant(context, context.inputs, SUCCESSOR);
  if (chosen && "refusal" in chosen) return { evaluation: chosen.refusal };
  if (chosen && !candidates.some(c => c.participantId === chosen.binding.participantId)) {
    return { evaluation: { kind: "illegal", message: "The new Imp must be one of the eligible living Minions (a functioning Scarlet Woman first)." } };
  }
  if (candidates.length === 1) return { binding: candidates[0]! };
  if (!chosen) return { evaluation: ask("The Imp died by its own ability: the Storyteller chooses which living Minion becomes the Imp.",
    { id: SUCCESSOR, kind: "participant", source: "storyteller", label: "The Minion who becomes the Imp" }) };
  return { binding: chosen.binding };
}

export const IMP: AbilityDescriptor = {
  roleId: "imp",
  timing: ["otherNight"],
  invocation: "wake",
  usage: { kind: "unlimited" },
  inputs: [{ id: "target", kind: "participant", source: "player", label: "The player to kill" }],
  hooks: ["targeting", "death", "role"],
  presentation: { complexity: "simple", action: "Choose a player to kill" },
  evaluator: (context) => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    if (context.simulated || !context.functioning) return nothing();
    const target = firstParticipant(context.inputs, "target");
    const self = target.participantId === context.actor.binding.participantId;
    // BM-2: "attacks a dead player": nothing; a player who registers as dead but secretly lives (the Zombuul) can die for real.
    const targetAlive = context.query.trulyAlive(target);
    if (!targetAlive.known || !targetAlive.value) return nothing();
    // The Mayor: "another player might die instead". The Storyteller's Night card asks the first question as soon as a certainly working,
    // unprotected Mayor is tapped, and the answers arrive here; without the answer (any other route) the attack stays wholly Manual, as ever.
    // A protected Mayor never reaches this: the death gate answers "survives" (nobody dies, no bounce).
    let victim = target;
    let mayorDies = false;
    const bounceId = subjectId(MAYOR_BOUNCE, target);
    const bounce = !self ? answerOf(context.inputs, bounceId, "boolean") : undefined;
    if (bounce && mayorBounceOffered(context.query, target)) {
      const mayor = nameOf(context, target);
      if (bounce.value) {
        const replacementId = subjectId(MAYOR_REPLACEMENT, target);
        const chosen = followUpParticipant(context, context.inputs, replacementId);
        if (!chosen) return ask(`Choose the player who dies instead of ${mayor}.`,
          { id: replacementId, kind: "participant", source: "storyteller", label: `The player who dies instead of ${mayor}` });
        if ("refusal" in chosen) return chosen.refusal;
        const other = context.query.participant(chosen.binding)!;
        if (!isTrulyAlive(other)) return { kind: "illegal", message: "Choose a living player to die instead." };
        if (chosen.binding.participantId === target.participantId) return { kind: "illegal", message: `Choose a player other than ${mayor}.` };
        if (chosen.binding.participantId === context.actor.binding.participantId) {
          return { kind: "unsupported", message: "The Imp would die through the Mayor's bounce: whether a Minion becomes the Imp is not modeled. Resolve the whole action manually." };
        }
        victim = chosen.binding;
      } else mayorDies = true;
    }
    // A bounce is a death attempt like any other: a protected replacement does not die, and the Storyteller chooses again.
    const death = mayorDies ? { kind: "dies" as const } : deathAttempt(context, victim, "demon");
    if (death.kind === "ask") return ask(death.message, death.requirement);
    if (death.kind === "survives" && victim !== target) {
      if (death.spend) return { kind: "unsupported", message: `${nameOf(context, victim)} survives and uses up their ability: this is not modeled for a Mayor's bounce. Resolve the whole action manually.` };
      return { kind: "illegal", message: `${nameOf(context, victim)} is protected and does not die. Choose another player.` };
    }
    if (death.kind === "survives") return survivedOutcome(death);
    // BM-3d: the Grandmother of a killed Grandchild dies too, in this same plan (the shared rider; architecture-pinned). A Mayor's bounce that
    // lands on the Grandchild is a Demon's kill like any other. The Imp's own star pass is the Imp's death through the same helper.
    const rider = grandmotherFollows(context, victim, death.kind === "dies" ? death : { kind: "dies" });
    if (rider.kind === "ask") return ask(rider.message, rider.requirement);
    if (rider.kind === "unsupported") return { kind: "unsupported", message: rider.message };
    const kill = lifeOperation([death.kind === "dies" ? deathOf(victim, death) : { kind: "death", target: victim }]);
    const killed = [kill, ...rider.operations];
    if (!self) {
      const succession = scarletWomanSuccession(context.query, victim);
      if (succession.kind === "manual") return { kind: "unsupported", message: succession.reason };
      return tokenOutcome(context, "imp", succession.kind === "successor"
        ? [...killed, { domain: "role", intents: toldRoleChangeIntents(context.query.participant(succession.target)!, "imp") }]
        : killed, succession.kind === "successor");
    }

    const next = successor(context);
    if (!next) return tokenOutcome(context, "imp", killed);
    if ("evaluation" in next) return next.evaluation;
    const heir = context.query.participant(next.binding)!;
    if (!ordinaryPerception(context.query, next.binding)) {
      return { kind: "unsupported", message: `${nameOf(context, next.binding)} has a concealed identity: what they are told on becoming the Imp is not modeled -- resolve manually.` };
    }
    return tokenOutcome(context, "imp", [
      ...killed,
      { domain: "role", intents: toldRoleChangeIntents(heir, "imp") },
      { domain: "nightStep", day: context.query.game.day, stepKey: participantStepKey(next.binding.participantId, "imp"), status: "skipped" },
    ], true);
  },
};
