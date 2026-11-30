import { isInitialRevealComplete } from "@/stores/identity";
import { redHerringSetup } from "@/rules/setup/redHerringSetup";
import { twinSetup } from "@/rules/setup/twinSetup";
import { grandmotherSetup } from "@/rules/setup/grandmotherSetup";
import { conflictingDrunkDisguise } from "@/rules/setup/revealReadiness";
import { isPostDeal, type SetupAction, type SetupContext, type SetupFinding } from "@/rules/setup/setupContext";

export type SetupCommandResult = { ok: true } | { ok: false; message: string };
export function setupReadiness(findings: SetupFinding[], action: SetupAction): SetupCommandResult {
  const blockers = findings.filter(f => f.severity === "blocker" && (!f.actions || f.actions.includes(action)));
  return blockers.length ? { ok: false, message: blockers[0]!.message } : { ok: true };
}
/** Operation prerequisites, never BOTC judgment. Shared by UI and commands. */
export function readinessFindings(context: SetupContext): SetupFinding[] {
  const { game, population: p, pool, ordinary, travelers } = context;
  const out: SetupFinding[] = [];
  const block = (code: string, message: string, actions?: SetupAction[]) =>
    out.push({ code, message, actions, source: "shared", severity: "blocker" });
  if (game.phase !== "setup") block("not-setup", "This game is no longer in setup.");
  if (p.targetNonTravelerCount === null) block("target-unspecified", "Set the intended non-Traveler count before starting.");
  else if (p.targetNonTravelerCount !== p.occupiedNonTravelerCount)
    block("population-mismatch", `Reconcile the target (${p.targetNonTravelerCount}) with ${p.occupiedNonTravelerCount} occupied ordinary seats.`);
  if (p.emptyPlannedSeatCount) block("empty-seats", "Fill or remove unused ordinary seats before starting.");
  if (!ordinary.length) block("no-recipients", "Seat at least one ordinary player before starting.");
  if (!pool.length || pool.length !== ordinary.length)
    block("pool-recipients", `Deal needs one pooled role for each occupied ordinary seat (${pool.length} roles, ${ordinary.length} recipients).`, ["deal"]);
  // Initial ordinary distribution is always the randomized deal; there is no
  // manual initial-assignment workflow. day > 0 or a recorded setupRolesDealt
  // is the only trustworthy evidence that one already happened.
  if (!isPostDeal(game)) block("not-dealt", "Deal the pool before beginning Night 1.", ["begin"]);
  // Explicit Reveal is a separate, deliberate act from Deal. Scoped to only
  // fire once dealt so its message never competes with "not-dealt" for a
  // fresh, un-dealt Setup.
  else if (!isInitialRevealComplete(game)) block("not-revealed", "Reveal roles before beginning Night 1.", ["begin"]);
  if (ordinary.some(p => !p.actualRole)) block("missing-assignments", "Assign an actual role to every ordinary player before beginning Night 1.", ["begin"]);
  // Phase 9 Setup finalization (FINAL SETUP INTEGRATION REVISION, Section
  // 5): ordinary Deal and Traveler setup are parallel workflows -- a
  // Traveler missing their character must never block dealing the ordinary
  // bag, only beginning Night 1.
  if (travelers.some(p => !p.actualRole)) block("missing-traveler-role", "Assign an actual Traveler role before beginning Night 1.", ["begin"]);
  if (isPostDeal(game)) {
    if (conflictingDrunkDisguise(context))
      block("drunk-shown-in-play", "Choose an unused Townsfolk as the Drunk's shown role for ordinary Trouble Brewing setup.", ["begin"]);
    const herring = redHerringSetup(context);
    if (herring.status === "missing" || herring.status === "invalid")
      block("red-herring", herring.message, ["begin"]);
    // SV-4c: the Evil Twin's Good Twin is chosen while setting up, before Night 1, like the Red Herring.
    const twin = twinSetup(context);
    if (twin.status === "missing" || twin.status === "invalid")
      block("good-twin", twin.message, ["begin"]);
    // BM-3c: the Grandmother's Grandchild is chosen while preparing the first night, like the Good Twin.
    const grandchild = grandmotherSetup(context);
    if (grandchild.status === "missing" || grandchild.status === "invalid")
      block("grandchild", grandchild.message, ["begin"]);
  }
  return out;
}
