import { BarberNightAction } from "@/features/nightOrder/BarberNightAction";
import { PhilosopherNightAction } from "./PhilosopherNightAction";
import { CourtierNightAction } from "./CourtierNightAction";
import { DreamerNightAction } from "./DreamerNightAction";
import { CerenovusResult } from "./CerenovusResult";
import { PitHagResult } from "./PitHagResult";
import { SailorResult } from "./SailorResult";
import { ExorcistResult } from "./ExorcistResult";
import { PitHagArbitrary } from "./PitHagArbitrary";
import { EvilTwinNightAction } from "./EvilTwinNightAction";
import { GrandmotherNightAction } from "./GrandmotherNightAction";
import { GoonWakeAction } from "./GoonWakeAction";
import { Fragment, useRef, useState, type ReactNode, type RefObject } from "react";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { AbilityWorkspace } from "@/features/abilities/AbilityWorkspace";
import { MAX_NIGHT_STEP_NOTES } from "@/stores/schemas";
import { TextLimit } from "@/components/TextLimit";
import { useStorytellerStore } from "@/stores/storytellerStore";
import { BureaucratAction } from "@/features/voting/BureaucratAction";
import { ButlerNightAction } from "@/features/nightOrder/ButlerNightAction";
import { NightInformationAction, type NightInformationHandle, type RevealHost } from "@/features/nightOrder/NightInformationAction";
import { PreparedInformationAction } from "@/features/nightOrder/PreparedInformationAction";
import { SetupInformationAction } from "@/features/nightOrder/SetupInformationAction";
import { CUSTOM_STEP_PREFIX, nightStepName } from "@/features/nightOrder/nightWork";
import { TokenInformationAction } from "@/features/info/TokenInformationAction";
import type { V6Ctx } from "../ctx";
import { useV6Ui } from "../v6Store";
import { presentCharacter, presentCharacters, presentMessage, presentSetup, report } from "../info/actions";
import { INFO_TOKENS } from "../info/tokens";
import { guardGesture } from "./gestureGuard";
import { newImpToWake } from "./newImp";
import { charactersToReveal } from "./newCharacters";
import { YouAreRow } from "./YouAreRow";
import { ChoicePrompt, ChoiceSlot, ChoiceSwapIcon } from "../choice/ChoiceParts";
import { iconUrlFor } from "@/data/iconUrl";
import type { NightEngine } from "./useNightEngine";
import { isCanonicalRole } from "@/data/canonical";
import type { NightStep } from "@/rules/night/nightOrder";
import { isDeathEvent } from "@/stores/lifeEvents";
import { createRulesQuery } from "@/stores/rulesQuery";
import { passiveRegistrationOptions } from "@/abilities/characters/passiveRules";
import type { RoleDef, Script, StorytellerLobbyRecord } from "@/stores/types";
import type { RoleRegistry } from "@/data/roleRegistry";
import { QuestionBlock } from "../day/NominationExtras";
import "./night-custom.css";

const SEMANTICS = CANONICAL_ABILITY_SEMANTICS;

/** Storyteller notes for a custom Night step, the only place a custom step is described. */
function StepNotes({ day, stepKey, notes }: { day: number; stepKey: string; notes: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [length, setLength] = useState(notes.length);
  return <div>
    <textarea ref={ref} className="step-notes" defaultValue={notes} key={`${day}:${stepKey}:${notes}`} placeholder="ST notes…"
      aria-label="Night step notes" rows={2} maxLength={MAX_NIGHT_STEP_NOTES}
      onBlur={() => useStorytellerStore.getState().setNightStepNotes(day, stepKey, ref.current?.value ?? "")}
      onInput={(event) => setLength(event.currentTarget.value.length)} />
    <TextLimit length={length} max={MAX_NIGHT_STEP_NOTES} />
  </div>;
}

const REVEAL = INFO_TOKENS.find((t) => t.label === "Reveal a Token")!;

/** PO review (C06/C12): a Night card reveals a token with the Information panel's character picker
 * (the board picker, as Distribute roles) and the same player view. */
function revealHost(abilityName: string): RevealHost {
  const title = REVEAL.title ?? REVEAL.label;
  const cancel = () => { const picker = useV6Ui.getState().picker; if (picker?.mode === "show" && picker.onPick) useV6Ui.getState().set({ picker: null }); };
  return {
    // PO review C05: the Night card keeps its own Reveal a Token row; only the picker and player view are shared.
    button: ({ role, onClick }) => <TokenInformationAction role={role} label={REVEAL.label} onClick={onClick} />,
    show: (roleId) => report(presentCharacter(title, roleId)),
    choose: (pick, types) => {
      guardGesture();
      useV6Ui.getState().set({ pickHover: null, picker: { mode: "show", title, kicker: `${abilityName} · choose a character to show`, ...(types ? { types } : {}),
        // The picker closes once the token is accepted, whether or not a player view follows.
        onPick: (roleId) => { const refusal = pick(roleId); if (!refusal) cancel(); return refusal; } } });
    },
    cancel,
  };
}

/** Manual Night (a character in play or a Spy/Recluse keeps the action by hand): the Undertaker and Ravenkeeper still get the
 * Night card's own Reveal a Token row, with the shared board picker and player view. The Undertaker's row previews the executed
 * character only when exactly one died by execution the previous Day, the Undertaker is working, and the registration is certain;
 * otherwise the Storyteller picks the token on the board. Nothing is recorded. */
function manualReveal(game: StorytellerLobbyRecord, script: Script, registry: RoleRegistry, step: Extract<NightStep, { kind: "player" }>): ReactNode {
  const roleId = step.effectiveRoleId;
  const host = revealHost(registry.get(roleId)?.name ?? "This character");
  const query = createRulesQuery(game, { script, registry, semantics: SEMANTICS });
  let known: RoleDef | undefined;
  if (roleId === "undertaker") {
    // First Night, or nobody died by execution the previous Day: the Undertaker learns nothing, so no row.
    if (game.day <= 1) return null;
    const deaths = query.lifeEvents({ phase: "day", day: game.day - 1 }, (event) => event.kind === "execution" && event.outcome === "died");
    if (deaths.status === "known" && !deaths.events.length) return null;
    const event = deaths.status === "known" && deaths.events.length === 1 ? deaths.events[0]! : undefined;
    const actor = game.players[step.playerId];
    const working = !step.isDeceived && actor?.participantId ? query.abilityFunctions({ playerId: actor.id, participantId: actor.participantId }) : undefined;
    // A rule that bends Townsfolk information (the Vortox) is not modelled here, so the Storyteller picks.
    if (event?.actualRoleAtEvent && working?.known && working.value && query.modifierGate("undertaker", ["information", "registration"]).kind === "clear" && !passiveRegistrationOptions(event.actualRoleAtEvent)) {
      const registered = query.registration({ playerId: event.subject.playerId, participantId: event.subject.participantId }, "undertaker").character;
      const shown = registered.known ? registry.get(registered.value) : undefined;
      if (shown && isCanonicalRole(shown) && shown.id === event.actualRoleAtEvent) known = shown;
    }
  }
  if (roleId === "ravenkeeper" && !step.isDeceived) {
    // Only a Ravenkeeper who died tonight wakes to learn something.
    const died = query.lifeEvents({ phase: "night", day: game.day },
      (event) => isDeathEvent(event) && event.subject.participantId === step.participantId && event.actualRoleAtEvent === "ravenkeeper");
    if (died.status === "known" && !died.events.length) return null;
  }
  return host.button({ role: known, onClick: () => known ? host.show(known.id) : host.choose((id) => presentCharacter(REVEAL.title ?? REVEAL.label, id)) });
}

/**
 * What the V2 card cannot express with its own slots: the existing, unchanged Night action components
 * (information, Butler, Bureaucrat, setup information, the ability workspace) and the Dawn exceptions.
 * Everything here is reused as it was; only where it sits is new.
 */
export function renderNightCustom(engine: NightEngine, ctx: V6Ctx, information: RefObject<NightInformationHandle>): ReactNode {
  const { game, script, registry, ui } = ctx;
  if (!engine.active || !script) return null;
  const { current, workspace, error, refused, pos } = engine;
  const rows: ReactNode[] = [];

  if (pos.kind === "dawn" && engine.unfinished && engine.unfinished.total > 0) {
    const { rows: open, customSteps, triggers, triggerChecks } = engine.unfinished;
    const jumpTo = (stepKey: string) => { const step = engine.steps.find((item) => item.stepKey === stepKey); if (step) engine.navigate(step); };
    const trigger = (item: (typeof triggers)[number], hint: string) => {
      const hasRow = engine.steps.some((step) => step.stepKey === item.stepKey);
      return <button key={`t:${item.stepKey}`} type="button" className="gvn-chip" onClick={() => hasRow ? jumpTo(item.stepKey) : engine.openTrigger(item)}>
        {item.roleName} — {item.player.name || `Seat ${item.player.seat + 1}`} · {hint}</button>;
    };
    const short = (step: (typeof open)[number]) => step.stepKey === "minionInfo" ? "Minion info" : step.stepKey === "demonInfo" ? "Demon info" : nightStepName(step);
    rows.push(<div key="dawn-open" role="group" aria-label="Night work not finished" className="gvn-dawn">
      <span className="gvn-dawn-label">Not finished:</span>
      {open.map((step) => <button key={step.stepKey} type="button" className="gvn-chip" onClick={() => engine.navigate(step)}>{short(step)}</button>)}
      {triggers.map((item) => trigger(item, "triggered tonight"))}
      {triggerChecks.map((item) => trigger(item, "trigger needs your check"))}
      {customSteps.map((step) => <button key={step.stepKey} type="button" className="gvn-chip" onClick={() => engine.navigate(step)}>
        {game.nightProgress[`${game.day}:${step.stepKey}`]?.notes?.trim() || "Custom night step"}</button>)}
    </div>);
  }

  if (current && !workspace) {
    const done = engine.resolved;
    // PO review 2026-11-21 (SV-2c): one ruling about the player just tapped, in the Barber card's compact style.
    if (engine.tapRuling && current.kind === "player") {
      const held = engine.tapRuling;
      const nameOf = (playerId: string) => { const p = game.players[playerId]; return p ? p.name || `Seat ${p.seat + 1}` : "This player"; };
      const slotOf = (playerId: string) => { const p = game.players[playerId]; const role = p?.actualRole ? registry.get(p.actualRole) : undefined;
        return <ChoiceSlot filled label={nameOf(playerId)} img={role ? iconUrlFor(role) : undefined} sub={role?.name ?? ""} />; };
      const demon = held.kind === "demon";
      // PH-d: a Pit-Hag made a Demon tonight, so this attack is the Storyteller's call, asked in the Mayor card's two-answer style.
      // The gate's question is "does not die?", so "They Die" answers No and "They Survive" answers Yes.
      if (held.kind === "arbitrary") {
        rows.push(<div key="tap-ruling" className="gv-choice">
          <hr className="gv-choice-divider" />
          <ChoicePrompt text={`Does ${nameOf(held.target.playerId)} die?`}
            action={<button className="gv-choice-pill is-small" type="button" onClick={() => engine.answerTapRuling(null)}>Choose again</button>} />
          <p className="gv-choice-note">Deaths are arbitrary tonight: you decide.</p>
          <div className="gv-choice-slots">{slotOf(held.target.playerId)}</div>
          <div className="gv-choice-actions" role="group" aria-label="Your ruling">
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(false)}>They Die</button>
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(true)}>They Survive</button>
          </div>
        </div>);
      } else
      // TB: the Demon's attack landed on a working, unprotected Mayor ("another player might die instead"): two answers, no Yes / No.
      if (held.kind === "mayor") {
        rows.push(<div key="tap-ruling" className="gv-choice">
          <hr className="gv-choice-divider" />
          <ChoicePrompt text={`${nameOf(held.target.playerId)} is the Mayor. What happens?`}
            action={<button className="gv-choice-pill is-small" type="button" onClick={() => engine.answerTapRuling(null)}>Choose again</button>} />
          <div className="gv-choice-slots">{slotOf(held.target.playerId)}</div>
          <div className="gv-choice-actions" role="group" aria-label="Your ruling">
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(false)}>Mayor Dies</button>
            {/* The Assassin's kill cannot be prevented: the Mayor dies either way, and the second answer adds one more death. */}
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(true)}>{current.effectiveRoleId === "assassin" ? "Mayor And Another Die" : "Another Player Dies"}</button>
          </div>
        </div>);
      } else
      // BM-1b: the Sailor chose another player: who is drunk until dusk? Two answers, the two names, nothing pre-selected.
      if (held.kind === "sailor") {
        rows.push(<div key="tap-ruling" className="gv-choice">
          <hr className="gv-choice-divider" />
          <ChoicePrompt text="Who is drunk until dusk?"
            action={<button className="gv-choice-pill is-small" type="button" onClick={() => engine.answerTapRuling(null)}>Choose again</button>} />
          <div className="gv-choice-slots">{slotOf(current.playerId)}<ChoiceSwapIcon />{slotOf(held.target.playerId)}</div>
          <div className="gv-choice-actions" role="group" aria-label="Your ruling">
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(false)}>{nameOf(current.playerId)}</button>
            <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(true)}>{nameOf(held.target.playerId)}</button>
          </div>
        </div>);
      } else rows.push(<div key="tap-ruling" className="gv-choice">
        <hr className="gv-choice-divider" />
        <ChoicePrompt text={`Does ${nameOf(held.target.playerId)} register as ${demon ? "a Demon" : "an Outsider"}?`}
          action={<button className="gv-choice-pill is-small" type="button" onClick={() => engine.answerTapRuling(null)}>Choose again</button>} />
        <div className="gv-choice-slots">{demon && current.effectiveRoleId === "snakecharmer" ? <>{slotOf(current.playerId)}<ChoiceSwapIcon />{slotOf(held.target.playerId)}</> : slotOf(held.target.playerId)}</div>
        <div className="gv-choice-actions" role="group" aria-label="Your ruling">
          <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(true)}>Yes</button>
          <button className="gv-choice-answer" type="button" onClick={() => engine.answerTapRuling(false)}>No</button>
        </div>
      </div>);
    }
    // A ruling the rules need before any player is tapped, in the Grimoire's prompt style (the heading above, the answers on one row).
    if (engine.question) rows.push(<QuestionBlock key="question" heading={engine.question.heading} note={engine.question.note}
      actions={[{ label: "Yes", onClick: () => engine.answerQuestion(true) }, { label: "No", onClick: () => engine.answerQuestion(false) }]} />);
    const source = current.kind === "player" ? { playerId: current.playerId, participantId: current.participantId } : null;
    if (current.kind === "player") {
      if (engine.butlerTurn && source) {
        rows.push(<ButlerNightAction key={current.stepKey} game={game} script={script} source={source} visible={engine.visible} resolved={done} onResolved={engine.finish} />);
      } else if (engine.preparedInformation) {
        rows.push(<PreparedInformationAction key={current.stepKey} ref={information} game={game} script={script} step={current}
          visible={engine.visible} resolved={done} onResolved={engine.finish} reveal={revealHost(registry.get(current.effectiveRoleId)?.name ?? "This character")} />);
      } else if (engine.inlineInformation && engine.ability?.kind === "guided") {
        rows.push(<NightInformationAction key={current.stepKey} ref={information} game={game} script={script} step={current}
          ability={engine.ability} visible={engine.visible} resolved={done} onResolved={engine.finish} onManual={engine.requireManual}
          reveal={revealHost(registry.get(current.effectiveRoleId)?.name ?? "This character")} />);
      } else if (engine.barberTurn && engine.ability?.kind === "guided") {
        if (!done) rows.push(<BarberNightAction key={current.stepKey} game={game} script={script} step={current} ability={engine.ability}
          visible={engine.visible} onResolved={engine.finish} onManual={engine.requireManual} />);
      } else if (engine.philosopherTurn && engine.ability?.kind === "guided") {
        rows.push(<PhilosopherNightAction key={current.stepKey} game={game} script={script} step={current} ability={engine.ability}
          visible={engine.visible} resolved={done} onResolved={engine.finish} onManual={engine.requireManual} />);
      } else if (engine.courtierTurn && engine.ability?.kind === "guided") {
        rows.push(<CourtierNightAction key={current.stepKey} game={game} script={script} step={current} ability={engine.ability}
          visible={engine.visible} resolved={done} onResolved={engine.finish} onManual={engine.requireManual} />);
      } else if (engine.dreamerTurn && engine.ability?.kind === "guided") {
        rows.push(<DreamerNightAction key={current.stepKey} game={game} script={script} step={current}
          visible={engine.visible} resolved={done} onResolved={engine.finish} onManual={engine.requireManual} />);
      } else if (engine.twinTurn) {
        rows.push(<EvilTwinNightAction key={current.stepKey} game={game} registry={registry} step={current} visible={engine.visible} resolved={done} onResolved={engine.finish} />);
      } else if (engine.grandmotherTurn) {
        rows.push(<GrandmotherNightAction key={current.stepKey} game={game} registry={registry} step={current} visible={engine.visible} resolved={done} onResolved={engine.finish} />);
      } else if (!done && !engine.skipReason && (current.effectiveRoleId === "undertaker" || current.effectiveRoleId === "ravenkeeper")) {
        const row = manualReveal(game, script, registry, current);
        if (row) rows.push(<Fragment key="manual-reveal">{row}</Fragment>);
      } else if (!done && engine.bureaucrat && engine.actor?.participantId) {
        rows.push(<BureaucratAction key={`${engine.actor.participantId}:${current.stepKey}`} source={{ playerId: engine.actor.id, participantId: engine.actor.participantId }}
          visible={engine.visible} completeStep={{ day: game.day, stepKey: current.stepKey }} onResolved={engine.finish} />);
      } else if (!done && !engine.manual && !engine.canTarget && !engine.tapRuling && !engine.question) {
        // T30 cleanup: not while the Godfather's own question is open (it is answered right there, with no further step).
        rows.push(<button key="continue" type="button" className="btn btn-gold" onClick={() => engine.openWorkspace()}>Continue action</button>);
      }
      // SV-4a: the Cerenovus's choice is tapped on the board; the card shows what was chosen and the Wake row with the two reveal tokens.
      if (current.effectiveRoleId === "cerenovus" && !current.gainedFrom && engine.ability?.kind === "guided" && (engine.eligible || done)) {
        rows.push(<CerenovusResult key={`cerenovus:${current.stepKey}`} game={game} registry={registry} query={engine.query} step={current} done={done} choice={engine.cerenovusChoice} />);
      }
      // BM-1b: the Sailor's choice is tapped on the board; the card shows who is drunk until dusk.
      if (current.effectiveRoleId === "sailor" && !current.gainedFrom && engine.ability?.kind === "guided") {
        rows.push(<SailorResult key={`sailor:${current.stepKey}`} game={game} registry={registry} query={engine.query} step={current} done={done} />);
      }
      // BM-1c: the Exorcist's choice is tapped on the board; the card shows who was chosen and, when the Demon was told, the Wake row.
      if (current.effectiveRoleId === "exorcist" && !current.gainedFrom && engine.ability?.kind === "guided") {
        rows.push(<ExorcistResult key={`exorcist:${current.stepKey}`} game={game} registry={registry} query={engine.query} step={current} done={done} />);
      }
      // PH-a/PH-b: the Pit-Hag's choice is tapped on the board; the card shows what changed and the Wake row (YOU ARE, the new character, alignment).
      if (current.effectiveRoleId === "pithag" && !current.gainedFrom && engine.ability?.kind === "guided") {
        rows.push(<PitHagResult key={`pithag:${current.stepKey}`} game={game} registry={registry} query={engine.query} step={current} done={done} choice={engine.pitHagChoice} />);
      }
      // T30: the Godfather's first night shows the Outsiders in play on ONE screen, like the Demon's bluffs.
      if (current.effectiveRoleId === "godfather" && game.day === 1 && !current.isDeceived && !engine.settled.has(current.stepKey)) {
        const outsiders = [...new Set(Object.values(game.players).filter((p) => !p.isEmpty && !p.isTraveler && p.actualRole && registry.get(p.actualRole)?.type === "outsider").map((p) => p.actualRole!))];
        const first = registry.get(outsiders[0] ?? "");
        if (first) rows.push(<TokenInformationAction key="in-play" role={outsiders.length === 1 ? first : undefined} label={outsiders.length === 1 ? "Show this token" : "Show these tokens"}
          onClick={() => report(presentCharacters("Godfather Information", outsiders))} />);
      }
      // The new Imp (the Imp's own death tonight, or a Scarlet Woman who took over): wake them, show YOU ARE, then the Imp token.
      if (current.effectiveRoleId === "imp" && !current.isDeceived) {
        const heir = newImpToWake(game, game.players[current.playerId], done || engine.settled.has(current.stepKey));
        const imp = registry.get("imp");
        if (heir && imp) rows.push(<TokenInformationAction key={`new-imp:${heir.id}`} role={imp} label={`Wake ${heir.name || `Seat ${heir.seat + 1}`}: You Are`}
          onClick={() => report(presentCharacter("You Are", "imp"))} />);
      }
      // PO review 2026-11-21 (SV-2c): after a Snake Charmer swap or a Fang Gu jump, wake each changed player and show YOU ARE,
      // their new character, then their alignment (the wiki's How to Run), through the same player-safe reveals as the new Imp.
      if ((current.effectiveRoleId === "snakecharmer" || current.effectiveRoleId === "fanggu") && !current.isDeceived) {
        for (const woken of charactersToReveal(game, current.effectiveRoleId, current.gainedFrom ? { participantId: current.participantId } : undefined)) {
          const role = registry.get(woken.actualRole ?? "");
          const name = woken.name || `Seat ${woken.seat + 1}`;
          const alignment = woken.actualAlignment === "evil" ? "evil" : "good";
          if (!role) continue;
          // PO 2026-11-21: one row per player, the two tokens side by side; each opens the same player-safe reveal as before.
          rows.push(<YouAreRow key={`you-are:${woken.id}`} name={name} role={role} alignment={alignment}
            onCharacter={() => report(presentCharacter("You Are", role.id))}
            onAlignment={() => report(presentMessage(alignment, alignment === "evil" ? "You Are Evil" : "You Are Good"))} />);
        }
      }
      // PO review C15: no "Give information" form in the Night card; the Storyteller tells the player in person.
    } else if (!done && engine.bureaucrat && engine.actor?.participantId) {
      rows.push(<BureaucratAction key={`${engine.actor.participantId}:${current.stepKey}`} source={{ playerId: engine.actor.id, participantId: engine.actor.participantId }}
        visible={engine.visible} completeStep={{ day: game.day, stepKey: current.stepKey }} onResolved={engine.finish} />);
    } else if (current.kind === "global" && current.stepKey.startsWith("goonWake:")) {
      // BM-4c: the Goon's alignment changed tonight: wake the Goon and show YOU ARE GOOD / EVIL.
      rows.push(<GoonWakeAction key={current.stepKey} game={game} step={current} visible={engine.visible} resolved={done} onResolved={engine.finish} />);
    } else if (current.participantId && current.label.endsWith("wakes the Demon") && game.players[Object.keys(game.players).find((id) => game.players[id]!.participantId === current.participantId) ?? ""]?.actualRole === "marionette") {
      // T30: the Demon is woken and shown THIS PLAYER IS and the Marionette token (the design's show button).
      const marionette = registry.get("marionette");
      if (marionette) rows.push(<TokenInformationAction key="marionette-reveal" role={marionette} label="This Player Is" onClick={() => report(presentCharacter("This Player Is", "marionette"))} />);
    } else if (["minionInfo", "demonInfo"].includes(current.stepKey)) {
      // PO 2026-10-28: Minion and Demon information open the same V2 Reveal as the Information panel.
      rows.push(<SetupInformationAction key={current.stepKey} game={game} script={script} step={current} visible={engine.visible} resolved={done}
        present={presentSetup} />);
    }
    if (current.stepKey.startsWith(CUSTOM_STEP_PREFIX)) {
      rows.push(<StepNotes key="notes" day={game.day} stepKey={current.stepKey} notes={game.nightProgress?.[`${game.day}:${current.stepKey}`]?.notes ?? ""} />);
    }
  }

  // PH-c: on a night a Pit-Hag made a Demon, the Kill / Protect row sits on the Pit-Hag's card, every Demon's card and Dawn.
  if (engine.arbitraryNight && engine.pitHagSource && !workspace && (pos.kind === "dawn" || current?.kind === "player" && !engine.tapRuling
      && (current.effectiveRoleId === "pithag" || registry.get(current.effectiveRoleId)?.type === "demon"))) {
    rows.push(<PitHagArbitrary key="pithag-arbitrary" mode={engine.arbitraryMode} onMode={engine.setArbitraryMode} dawn={pos.kind === "dawn"} />);
  }

  if (workspace) {
    const stepOf = engine.steps.find((step) => step.stepKey === workspace.target.step?.stepKey);
    rows.push(<AbilityWorkspace key={workspace.key} game={game} script={script} registry={registry} semantics={SEMANTICS}
      target={workspace.target} descriptor={workspace.ability.kind === "guided" ? workspace.ability.descriptor : null}
      manualReason={workspace.ability.kind === "manual" ? workspace.ability.reason : ""} initialInputs={workspace.inputs}
      hidden={!engine.visible} onHide={() => ui.set({ panel: null })} onClose={() => { engine.setWorkspace(null); engine.setPaused(false); }}
      strictGameplay onManualRequired={engine.requireManual}
      onRefresh={() => { engine.setWorkspace(null); engine.openWorkspace(); }}
      guidance={{ ability: registry.get(workspace.target.roleId)?.ability, prompt: stepOf?.prompt, reminder: stepOf?.reminder }}
      onResolved={({ game: committed }) => engine.finish(committed)} />);
  }

  if (error) rows.push(<p key="error" role="alert">{error}</p>);
  if (refused) rows.push(<p key="refused" role="alert">{refused}</p>);
  if (!rows.length) return null;
  return <div className="gv-night-custom">{rows}</div>;
}
