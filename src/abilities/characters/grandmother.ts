import type { AbilityDescriptor, AbilityEvaluation } from "../semantics";
import { nothing, requireLivingActor } from "./shared";

/**
 * Grandmother -- GUIDED (BM-3c, Bad Moon Rising). https://wiki.bloodontheclocktower.com/Grandmother
 * Shared rules: docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (matrix Section 3, the shared death gate; Section 7, a Storyteller-fact Effect
 * established at setup like the Fortune Teller's Red Herring and the Evil Twin's TWIN).
 *
 * "You start knowing a good player & their character. If the Demon kills them, you die too." How to Run: "choose the Grandchild by marking any
 * good character with the GRANDCHILD reminder" while preparing the first night; on the first night wake the Grandmother, show the GRANDCHILD
 * character token and point at the Grandchild. The Grandchild is a good Townsfolk or Outsider (PO decision 1 A) and is never told.
 *
 * The Grandchild is chosen on the Prepare row (stores/grandchildPair.ts: one source-free GRANDCHILD Effect naming the Grandmother and her identity
 * epoch). The wake is one Night 1 row at the Grandmother's place: the Grandchild's TRUE character token and their name through the player-safe
 * reveal, and showing it completes the step (PO decision 2 A: no Done button). Showing information is presentation only and records nothing.
 * She has no other-night row at all: the linked death ("If the Demon kills them, you die too") is the shared rider on every Demon's actual kill
 * (BM-3d, stores/grandmotherRider.ts), never a step of hers.
 * A Drunk or Marionette who believes they are the Grandmother has no ability and no Grandchild: the Storyteller shows any good character by hand.
 * By hand (Manual): more than one Grandmother.
 */
export const GRANDMOTHER: AbilityDescriptor = {
  roleId: "grandmother",
  timing: ["firstNight"],
  invocation: "wake",
  usage: { kind: "unlimited" },
  inputs: [],
  hooks: ["information"],
  presentation: { complexity: "simple", action: "Show the Grandchild" },
  // The wake is bookkeeping: the Night card completes the step; a plain resolution (the workspace) records nothing.
  evaluator: (context): AbilityEvaluation => requireLivingActor(context) ?? nothing(),
};
