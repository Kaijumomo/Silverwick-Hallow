import { useMemo, useRef } from "react";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { COURTIER_CHARACTER } from "@/abilities/characters/courtier";
import type { StepAbility } from "@/features/abilities/abilityUi";
import { buildRegistry } from "@/data/roleRegistry";
import { iconUrlFor } from "@/data/iconUrl";
import { captureFingerprint, planAbilityResolution, type AbilityResolutionRequest } from "@/stores/abilityResolution";
import { usePrivacyStore } from "@/stores/privacyStore";
import { createRulesQuery } from "@/stores/rulesQuery";
import { captureCharacterActionContext, useStorytellerStore } from "@/stores/storytellerStore";
import type { NightStep } from "@/rules/night/nightOrder";
import type { Script, StorytellerLobbyRecord } from "@/stores/types";
import { ChoiceSlot } from "../choice/ChoiceParts";
import { useV6Ui } from "../v6Store";
import { guardGesture } from "./gestureGuard";

type Props = {
  game: StorytellerLobbyRecord; script: Script; step: Extract<NightStep, { kind: "player" }>;
  ability: Extract<StepAbility, { kind: "guided" }>; visible: boolean; resolved: boolean;
  onResolved: (game: StorytellerLobbyRecord) => void; onManual: (reason?: string) => void;
};

const PICKER_TITLE = "Choose a character";
const PICKER_KICKER = "The Courtier · any character on the script";

/**
 * BM-4a (PO 2026-11-30): the Courtier's Night card, the Philosopher's card with a wider list. "Not Tonight" (the Courtier shakes their
 * head) closes tonight's step and uses nothing, so they wake again; "Choose Character" opens the board's character picker on every
 * character of the script, and picking one commits at once (one Undo, no confirm tap). The rules, the one commit and Undo are the
 * Courtier's ability (courtier.ts) through the coordinator; a case the rules leave to the Storyteller goes by hand. After the choice the
 * card tells the Storyteller who is drunk (or that nobody is). Hidden in Privacy Mode, like every Night step.
 */
export function CourtierNightAction({ game, script, step, visible, resolved, onResolved, onManual }: Props) {
  const registry = useMemo(() => buildRegistry(script), [script]);
  const environment = useMemo(() => ({ script, registry, semantics: CANONICAL_ABILITY_SEMANTICS }), [script, registry]);
  const privacy = usePrivacyStore((s) => s.enabled);
  const actionContext = captureCharacterActionContext();
  const live = useRef({ game, visible });
  live.current = { game, visible };
  const query = useMemo(() => createRulesQuery(game, environment), [game, environment]);
  const actor = game.players[step.playerId];
  const nameOf = (playerId: string) => { const p = game.players[playerId]; return p ? p.name || `Seat ${p.seat + 1}` : "This player"; };
  const safe = () => live.current.visible && !usePrivacyStore.getState().enabled && useStorytellerStore.getState().game === live.current.game;

  if (!visible || privacy || !actor) return null;

  if (resolved) {
    // What the choice did, for the Storyteller only: who is drunk now (the Effect this Courtier applied tonight), or that nobody is.
    const holder = Object.values(game.players).find((p) => !p.isEmpty && p.effects.some((effect) => effect.type === "drunk" && effect.sourceCharacter === "courtier"
      && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === actor.participantId
      && effect.appliedAt?.phase === "night" && effect.appliedAt.day === game.day));
    const role = holder ? registry.get(holder.actualRole) : undefined;
    if (!holder || !role) {
      return actor.abilityUsed ? <div className="gv-choice"><hr className="gv-choice-divider" />
        <p className="gv-choice-note">The ability is used. Nobody is drunk.</p></div> : null;
    }
    return <div className="gv-choice">
      <hr className="gv-choice-divider" />
      <div className="gv-choice-slots"><ChoiceSlot filled label={role.name} img={iconUrlFor(role)} sub={`${nameOf(holder.id)} is drunk for 3 nights and 3 days`} /></div>
    </div>;
  }

  const fingerprintOf = (current: StorytellerLobbyRecord) => captureFingerprint(current, step.playerId, { day: current.day, stepKey: step.stepKey });
  const requestOf = (current: StorytellerLobbyRecord, roleId: string): AbilityResolutionRequest | null => {
    const fingerprint = fingerprintOf(current);
    return fingerprint ? { mode: "guided", invocationPath: "nightOrder", fingerprint, roleId: step.effectiveRoleId,
      inputs: { [COURTIER_CHARACTER]: { kind: "character", roleIds: [roleId] } }, completeStep: true } : null;
  };
  const closePicker = () => { const picker = useV6Ui.getState().picker; if (picker?.mode === "show" && picker.onPick) useV6Ui.getState().set({ picker: null }); };

  // The Courtier shakes their head: tonight's step is done, nothing is used, they wake again.
  const notTonight = () => {
    if (!safe()) return;
    const result = useStorytellerStore.getState().setNightStepStatus(game.day, step.stepKey, "done", actionContext);
    if (!result.ok) { onManual(result.message); return; }
    onResolved(useStorytellerStore.getState().game!);
  };

  // "Choose a character": the board's own character picker, every character on the script.
  const choose = () => {
    if (!safe()) return;
    guardGesture();
    useV6Ui.getState().set({ pickHover: null, picker: { mode: "show", tokensOnly: true, title: PICKER_TITLE, kicker: PICKER_KICKER,
      onPick: (roleId) => {
        const current = useStorytellerStore.getState().game;
        if (!current || current !== live.current.game || !live.current.visible || usePrivacyStore.getState().enabled) return "The game changed. Close this and choose again.";
        const request = requestOf(current, roleId);
        if (!request) return "This player is no longer seated.";
        const plan = planAbilityResolution(current, request, environment);
        if (!plan.ok && plan.code === "illegal") return plan.message;
        if (!plan.ok) { closePicker(); onManual(plan.message); return undefined; }
        const result = useStorytellerStore.getState().resolveAbility(request, CANONICAL_ABILITY_SEMANTICS, actionContext);
        if (!result.ok) return result.message;
        closePicker();
        onResolved(useStorytellerStore.getState().game!);
        return undefined;
      } } });
  };

  // Drunk or poisoned (or only shown the Courtier): the choice still uses the ability, and nobody becomes drunk.
  const functions = step.isDeceived ? { known: true as const, value: false } : query.abilityFunctions({ playerId: actor.id, participantId: actor.participantId! });
  return <div className="gv-choice">
    <hr className="gv-choice-divider" />
    {functions.known && !functions.value && <p className="gv-choice-note">{`${nameOf(actor.id)} is drunk or poisoned: a choice uses the ability and nobody becomes drunk.`}</p>}
    <div className="gv-choice-actions" role="group" aria-label="The Courtier's choice">
      <button className="gv-choice-pill" type="button" onClick={notTonight}>Not Tonight</button>
      <button className="gv-choice-confirm" type="button" onClick={choose}>Choose Character</button>
    </div>
  </div>;
}
