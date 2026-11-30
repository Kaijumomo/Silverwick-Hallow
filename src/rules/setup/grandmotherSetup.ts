import { isCanonicalRole } from "@/data/canonical";
import type { ParticipantBinding } from "@/stores/abilityResolution";
import type { SetupContext } from "@/rules/setup/setupContext";
import { grandchildLinkOf, mayBeGrandchild } from "@/stores/grandchildPair";

export type GrandmotherSetup = {
  status: "missing" | "ready" | "invalid" | "manual";
  required: boolean;
  message: string;
  /** Who may be chosen as the Grandchild: a seated, good, non-Traveller Townsfolk or Outsider other than the Grandmother (PO decision 1 A). */
  eligible: ParticipantBinding[];
  grandmother?: ParticipantBinding;
  target?: ParticipantBinding;
};

/**
 * BM-3c, initial-setup readiness only (the Red Herring's and the Evil Twin's pattern, redHerringSetup.ts / twinSetup.ts): "While preparing the
 * first night, choose the Grandchild by marking any good character with the GRANDCHILD reminder." The stored `grandchild` Effect stays the sole
 * authority; this neither invents a Grandchild nor refreshes facts in play. Two Grandmothers, or a script that redefines the Grandmother, stay by hand.
 */
export function grandmotherSetup(context: SetupContext): GrandmotherSetup {
  const grandmothers = context.ordinary.filter(player => player.actualRole === "grandmother");
  const result = (status: GrandmotherSetup["status"], message: string, required = true, extra: Partial<GrandmotherSetup> = {}): GrandmotherSetup =>
    ({ status, required, message, eligible: [], ...extra });
  if (!grandmothers.length) return result("ready", "", false);
  const definition = context.registry?.get("grandmother");
  const manual = "Prepare the Grandmother's Grandchild using the existing effect controls.";
  if (grandmothers.length !== 1 || !definition || !isCanonicalRole(definition) || context.game.day !== 0) return result("manual", manual);
  const grandmother = grandmothers[0]!;
  if (!grandmother.participantId || !grandmother.packetEpoch) return result("manual", manual);
  const binding: ParticipantBinding = { playerId: grandmother.id, participantId: grandmother.participantId };
  const teamOf = (roleId: string) => context.registry?.get(roleId)?.type;
  const eligible = context.ordinary.filter(player => mayBeGrandchild(player, grandmother, teamOf)).map(player => ({ playerId: player.id, participantId: player.participantId! }));
  const withGrandmother = (status: GrandmotherSetup["status"], message: string, extra: Partial<GrandmotherSetup> = {}): GrandmotherSetup => result(status, message, true, { eligible, grandmother: binding, ...extra });
  const link = grandchildLinkOf(context.game.players);
  if (link.kind !== "single") return withGrandmother("invalid", "Correct the Grandchild in More settings: the setup fact does not name this Grandmother.");
  if (!link.valid || !link.grandchild?.participantId) {
    // An earlier marker that names another Grandmother (a redeal) is taken away by the new choice, in the same commit.
    return link.markers === 0 ? withGrandmother("missing", "Choose the Grandchild.")
      : withGrandmother("invalid", "Correct the Grandchild in More settings: one good Townsfolk or Outsider must carry the GRANDCHILD reminder.");
  }
  if (!mayBeGrandchild(link.grandchild, grandmother, teamOf)) return withGrandmother("invalid", "Correct the Grandchild in More settings: they must be a good Townsfolk or Outsider.");
  return withGrandmother("ready", "Grandchild ready.", { target: { playerId: link.grandchild.id, participantId: link.grandchild.participantId } });
}
