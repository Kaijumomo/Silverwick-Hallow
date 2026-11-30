import { useRef } from "react";
import { usePrivacyStore } from "@/stores/privacyStore";
import { captureCharacterActionContext, useStorytellerStore } from "@/stores/storytellerStore";
import type { NightStep } from "@/rules/night/nightOrder";
import type { StorytellerLobbyRecord } from "@/stores/types";
import { flash } from "../v6Store";
import { presentMessage, report } from "../info/actions";
import { YouAreRow } from "./YouAreRow";

type Props = {
  game: StorytellerLobbyRecord; step: Extract<NightStep, { kind: "global" }>;
  visible: boolean; resolved: boolean; onResolved: (game: StorytellerLobbyRecord) => void;
};

/**
 * BM-4c: "Wake the Goon" (https://wiki.bloodontheclocktower.com/Goon): the Goon's alignment changed tonight because the first player to choose
 * them was made drunk. The row names the Goon and carries the existing YOU ARE GOOD / YOU ARE EVIL token (the thumbs-up or thumbs-down); tapping
 * it opens the same player-safe reveal as every other alignment reveal, and completes the step in the same tap (one Undo), like the Grandmother's
 * token. The reveal itself records nothing; only the step's status is written. Hidden in Privacy Mode, like every Night step.
 */
export function GoonWakeAction({ game, step, visible, resolved, onResolved }: Props) {
  const privacy = usePrivacyStore((s) => s.enabled);
  const live = useRef({ game, visible });
  live.current = { game, visible };
  if (!visible || privacy) return null;
  const goon = Object.values(game.players).find((player) => !player.isEmpty && player.participantId === step.participantId);
  if (!goon || goon.actualRole !== "goon") return null;
  const alignment = goon.actualAlignment === "evil" ? "evil" : "good";
  const name = goon.name || `Seat ${goon.seat + 1}`;
  const show = () => {
    const current = useStorytellerStore.getState().game;
    if (!live.current.visible || usePrivacyStore.getState().enabled || !current || current !== live.current.game) { flash("The game changed. Tap the token again."); return; }
    // Commit the step first and open the reveal after it, so the reveal captures the committed game (the Grandmother's order).
    if (!resolved) {
      const result = useStorytellerStore.getState().setNightStepStatus(game.day, step.stepKey, "done", captureCharacterActionContext());
      if (!result.ok) { flash(result.message); return; }
      onResolved(useStorytellerStore.getState().game!);
    }
    report(presentMessage(alignment, alignment === "evil" ? "You Are Evil" : "You Are Good"));
  };
  return <div className="gv-choice">
    <hr className="gv-choice-divider" />
    <YouAreRow name={name} alignment={alignment} onAlignment={show} />
  </div>;
}
