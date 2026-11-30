import { useRef } from "react";
import type { RoleRegistry } from "@/data/roleRegistry";
import { usePrivacyStore } from "@/stores/privacyStore";
import { captureCharacterActionContext, useStorytellerStore } from "@/stores/storytellerStore";
import { grandchildLinkOf } from "@/stores/grandchildPair";
import type { NightStep } from "@/rules/night/nightOrder";
import type { StorytellerLobbyRecord } from "@/stores/types";
import { flash } from "../v6Store";
import { presentCharacter, report } from "../info/actions";
import { WakeTokensRow } from "./WakeTokensRow";

type Props = {
  game: StorytellerLobbyRecord; registry: RoleRegistry; step: Extract<NightStep, { kind: "player" }>;
  visible: boolean; resolved: boolean; onResolved: (game: StorytellerLobbyRecord) => void;
};

/**
 * BM-3c: the Grandmother's first-night card (https://wiki.bloodontheclocktower.com/Grandmother), the Evil Twin card's single-token row.
 * "Wake the Grandmother, show the GRANDCHILD character token and point at the Grandchild." The row names the Grandchild and carries their TRUE
 * character token; tapping it opens the existing player-safe reveal. PO decision 2 A (2026-11-30): showing the token completes the step in
 * the same tap (one Undo), so the Completed pill appears at once and there is no Done button. The reveal itself records nothing; only the
 * step's status is written, as the Night card always does. A deceived Grandmother (a Drunk or Marionette who believes it) has no Grandchild:
 * the card shows nothing here and the Storyteller shows any good character by hand. Hidden in Privacy Mode, like every Night step.
 */
export function GrandmotherNightAction({ game, registry, step, visible, resolved, onResolved }: Props) {
  const privacy = usePrivacyStore((s) => s.enabled);
  const live = useRef({ game, visible });
  live.current = { game, visible };
  if (!visible || privacy) return null;
  // Review fix: a seat with no token to show (deceived, two Grandmothers, a broken link) is the Storyteller's by hand; Done closes the step.
  const byHand = (note: string) => <div className="gv-choice"><hr className="gv-choice-divider" />
    <p className="gv-choice-note">{note}</p>
    {!resolved && <div className="gv-choice-actions" role="group" aria-label="The Grandmother">
      <button className="gv-choice-confirm" type="button" onClick={() => {
        const current = useStorytellerStore.getState().game;
        if (!live.current.visible || usePrivacyStore.getState().enabled || !current || current !== live.current.game) { flash("The game changed. Tap Done again."); return; }
        const result = useStorytellerStore.getState().setNightStepStatus(game.day, step.stepKey, "done", captureCharacterActionContext());
        if (!result.ok) { flash(result.message); return; }
        onResolved(useStorytellerStore.getState().game!);
      }}>Done</button>
    </div>}</div>;
  if (step.isDeceived) return byHand("This seat is not the real Grandmother tonight: show a Grandchild token by hand if you wish.");
  const link = grandchildLinkOf(game.players);
  if (link.kind === "many") return byHand("More than one Grandmother is in play: show each Grandchild by hand.");
  if (link.kind !== "single" || link.grandmother.participantId !== step.participantId) return null;
  const nameOf = (name: string | undefined, seat: number) => name || `Seat ${seat + 1}`;
  if (!link.valid || !link.grandchild) return byHand(`${link.reason} Mark the Grandchild with the existing effect controls, then show their token.`);
  const grandchild = link.grandchild;
  const role = registry.get(grandchild.actualRole ?? "");
  if (!role) return null;
  const show = () => {
    const current = useStorytellerStore.getState().game;
    if (!live.current.visible || usePrivacyStore.getState().enabled || !current || current !== live.current.game) { flash("The game changed. Tap the token again."); return; }
    // Browser-check fix: commit the step first and open the reveal after it, so the reveal captures the committed game. Opened before,
    // the commit changed the game under it and the player view showed "Information changed".
    if (!resolved) {
      const result = useStorytellerStore.getState().setNightStepStatus(game.day, step.stepKey, "done", captureCharacterActionContext());
      if (!result.ok) { flash(result.message); return; }
      onResolved(useStorytellerStore.getState().game!);
    }
    const stale = presentCharacter("Your Grandchild", role.id);
    if (stale) report(stale);
  };
  const name = nameOf(link.grandmother.name, link.grandmother.seat);
  return <div className="gv-choice">
    <hr className="gv-choice-divider" />
    <WakeTokensRow name={name} first={{ heading: `Grandchild: ${nameOf(grandchild.name, grandchild.seat)}`, role, onOpen: show }} />
  </div>;
}
