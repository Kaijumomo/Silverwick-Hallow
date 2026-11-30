import type { AbilityDescriptor } from "../semantics";
import { ask, deathAttempt, deathOf, lifeOperation, nothing, outcome, requireLivingActor, survivedOutcome, tokenOutcome } from "./shared";

/**
 * Tinker -- GUIDED (BM-3a, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Tinker
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 3, the shared death gate).
 *
 * "You might die at any time." The Storyteller may kill the Tinker whenever they like, Day or Night, never at random and never by Silverwick
 * itself: the Storyteller taps "Tinker dies" on the Tinker's own seat (PO decision 3 A: a radial item only). The Tinker has no night row and
 * no card of its own (PO decision 4 A), so this one descriptor serves both the Day entry and the Night order's explicit "procedure" path.
 *
 * "The Tinker cannot die from their ability while protected from death, as normal": the death goes through the shared gate with the cause
 * "any" (the Tea Lady, the Innkeeper, the Sailor and a Pit-Hag's Protected stop it; the Monk, who stops only the Demon, does not). A drunk or
 * poisoned Tinker has no working ability ("a drunk Tinker can no longer die randomly", Courtier page): nothing happens. It is a death, never
 * an execution, so it does not end the Day. At night the Tinker's own official DEAD token is placed ("mark DEAD and say who died at dawn, do
 * not say how"); by day it is declared at once and no token is drawn. The Storyteller's plain Kill stays for any other reason.
 */
export const TINKER: AbilityDescriptor = {
  roleId: "tinker",
  timing: ["day", "firstNight", "otherNight"],
  invocation: "procedure",
  usage: { kind: "unlimited" },
  inputs: [],
  hooks: ["death"],
  presentation: { complexity: "simple", action: "The Tinker dies" },
  evaluator: (context) => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    // A drunk, poisoned or simulated Tinker has no working ability: nobody dies from it.
    if (context.simulated || !context.functioning) return nothing();
    const me = context.actor.binding;
    const death = deathAttempt(context, me, "any");
    if (death.kind === "ask") return ask(death.message, death.requirement);
    if (death.kind === "survives") return survivedOutcome(death);
    const kill = lifeOperation([deathOf(me, death)]);
    return context.query.moment()?.phase === "night" ? tokenOutcome(context, "tinker", [kill]) : outcome([kill]);
  },
};
