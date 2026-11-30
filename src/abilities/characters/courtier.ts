import { isCanonicalRole } from "@/data/canonical";
import type { AbilityOperation } from "@/stores/abilityResolution";
import type { AbilityDescriptor, AbilityEvaluation } from "../semantics";
import { answerOf, lifeOperation, outcome, requireLivingActor } from "./shared";

/**
 * Courtier -- GUIDED (BM-4a, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Courtier (snapshot 2026-11-11)
 *
 * "Once per game, at night, choose a character: they are drunk for 3 nights & 3 days." The Courtier chooses a CHARACTER, not a player,
 * and does not learn whether it worked. How to run: wake the Courtier each night until they choose; "After the Courtier chooses a
 * character to make drunk, do not wake the Courtier for the rest of the game."
 *
 * One Night step, every night until the ability is used. "Not Tonight" only closes tonight's step (nothing is used; the Courtier wakes
 * again). A pick is ONE resolution (one Undo):
 *  1. the ability is used (the Life boundary, as every once-per-game ability) -- also when the character is not in play, held only by a
 *     player who is not truly that character, or the Courtier is drunk or poisoned ("they do not get to use it again");
 *  2. when the Courtier functions and a player truly holds the chosen character (ACTUAL character: a Drunk or Marionette who only
 *     believes they are it does not count; a dead holder is still drunk), that player gets ONE sourced `drunk` Effect with the existing
 *     lifetime `days: 3` (applied on Night N, it ends on entering Night N+3: dusk after the third Day) and the persistence
 *     `whileSourceFunctions`: while the Courtier is dead, drunk, poisoned or has changed character the holder is sober again, and drunk
 *     again if the Courtier recovers within the three nights and three days (derived by the Rules Query, never rewritten).
 * The official DRUNK 1 / 2 / 3 token is drawn from the Effect by the night count (officialReminderPresentation.ts, derived). The NO
 * ABILITY token goes on when the DRUNK 3 comes off, at dusk after the third Day (PO decision 2026-11-30, the page's timing), or at
 * once when nothing was made drunk (abilityUseReminders.ts).
 * PO decision 2026-11-30 (Q6): the Courtier choosing its OWN character: nothing happens, the use is spent (becoming drunk would remove
 * the very ability that did it; the page is silent).
 * Built on the shared once-per-game and impairment rules of docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 10, the Slayer's use;
 * matrix Section 3, impairment). By hand (Manual): two living or dead holders of the chosen character (the page makes only one drunk), a character that is not a
 * verified official one.
 */
export const COURTIER_CHARACTER = "character";

export const COURTIER: AbilityDescriptor = {
  roleId: "courtier",
  timing: ["firstNight", "otherNight"],
  invocation: "wake",
  usage: { kind: "oncePerGame" },
  inputs: [{ id: COURTIER_CHARACTER, kind: "character", source: "player", label: "The character the Courtier chooses" }],
  hooks: ["targeting"],
  sourcedEffects: [{ type: "drunk", persistence: "whileSourceFunctions" }],
  presentation: { complexity: "complex", action: "Choose a character" },
  evaluator: (context): AbilityEvaluation => {
    const dead = requireLivingActor(context);
    if (dead) return dead;
    const { query } = context;
    const chosen = answerOf(context.inputs, COURTIER_CHARACTER, "character");
    if (!chosen || chosen.roleIds.length !== 1) return { kind: "illegal", message: "Choose one character." };
    const role = query.roleOf(chosen.roleIds[0]!);
    // "any character icon on their character sheet": a Townsfolk, Outsider, Minion or Demon of this script (never a Traveller).
    if (!role || (role.type !== "townsfolk" && role.type !== "outsider" && role.type !== "minion" && role.type !== "demon")) {
      return { kind: "illegal", message: "Choose a character of this script." };
    }
    if (!isCanonicalRole(role)) return { kind: "unsupported", message: "A character that is not a verified official one was chosen: resolve this choice by hand." };
    const use: AbilityOperation = lifeOperation([{ kind: "useAbility", target: context.actor.binding }]);
    // A drunk or poisoned Courtier (or a Drunk shown the Courtier) uses the ability and nobody becomes drunk; so does a pick of the
    // Courtier's own character (Q6).
    if (context.simulated || !context.functioning || role.id === context.roleId) return outcome([use]);
    const holders = query.inPlay(role.id).filter((holder) => holder.participantId !== context.actor.binding.participantId);
    if (holders.length > 1) return { kind: "unsupported", message: "More than one player holds that character. The page makes only one of them drunk: resolve this choice by hand." };
    if (!holders.length) return outcome([use]);
    const drunk: AbilityOperation = { domain: "effect", intents: [
      { kind: "apply", target: holders[0]!, effect: { type: "drunk", source: context.actor.binding, sourceCharacter: context.roleId, lifetime: { kind: "days", count: 3 } } },
    ] };
    return outcome([use, drunk], true);
  },
};
