import { createElement as E, useEffect, useRef, type ReactNode } from "react";
import { falseInformationApplies } from "@/abilities/falseInformation";
import type { NightInformationHandle } from "@/features/nightOrder/NightInformationAction";
import { stepResolved } from "@/features/nightOrder/nightWork";
import { hasEffect } from "@/stores/effects";
import { captureCharacterActionContext, useStorytellerStore } from "@/stores/storytellerStore";
import { useTargetPicker } from "@/features/abilities/abilityUi";
import type { V6Ctx } from "../ctx";
import { renderNightCustom } from "../night/NightCustom";
import { T30_VERBS, godfatherInfoVerb } from "../night/t30Verbs";
import { dawnText, duskText, MARKER_ICON, stepIcon, stepLabel, stepWho, stripItem } from "../night/nightSteps";
import { useNightEngine } from "../night/useNightEngine";
import { flash } from "../v6Store";
import { EMPTY, type SliceResult } from "./types";

const BREATH = E("span", { style: { width: 8, height: 8, borderRadius: "50%", background: "#ff7a68", boxShadow: "0 0 10px #ff7a68", animation: "swBreath 1.8s ease-in-out infinite", flex: "none" } });

const lines = (parts: Array<string | undefined | false>): ReactNode => {
  const shown = parts.filter((part): part is string => !!part && !!part.trim());
  if (!shown.length) return null;
  return shown.length === 1 ? shown[0] : shown.map((part, index) => E("div", { key: index }, part));
};

/**
 * Night (4D): the V2 Night strip. Dusk, tonight's steps and Dawn along one carousel, with Previous, Next and
 * Begin Day under the card. All Night behaviour comes from useNightEngine (the guided Night logic, unchanged);
 * this hook only shapes it into the keys the generated view reads.
 */
export function useNightVm(ctx: V6Ctx): SliceResult {
  const { game, layout } = ctx;
  const information = useRef<NightInformationHandle>(null);
  const engine = useNightEngine(ctx, information);
  const live = useRef(engine);
  live.current = engine;

  // ←/→ move along the strip while its card is open and no text field has the keys.
  useEffect(() => {
    if (!engine.visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="dialog"],[role="textbox"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      if (event.key === "ArrowRight") live.current.next(); else live.current.prev();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [engine.visible]);

  if (game.phase !== "night") return EMPTY;
  const advance = { text: "Begin Day", run: engine.beginDay };
  if (!engine.active) return { vm: { prevStep: engine.prev, nextStep: engine.next, beginDay: engine.beginDay }, advance };

  const { pos, steps, current } = engine;
  const total = steps.length + 2;
  const index = pos.kind === "dusk" ? 0 : pos.kind === "dawn" ? steps.length + 1 : engine.positionIndex + 1;

  const items = [
    stripItem({ label: "Dusk", img: "", marker: true, markerIcon: MARKER_ICON.dusk, done: false, index: 0, cursor: index, jump: () => engine.gotoCheckpoint("dusk") }),
    ...steps.map((step, i) => {
      const img = stepIcon(step, ctx.registry);
      const item = stripItem({ label: stepLabel(step), img, marker: !img, markerIcon: MARKER_ICON.step, done: stepResolved(game, step), index: i + 1, cursor: index, jump: () => engine.navigate(step) });
      // A step that does not wake tonight is dimmed along the strip (its reason shows when it is opened).
      return engine.settled.has(step.stepKey) && i + 1 !== index ? { ...item, op: Math.min(item.op, 0.4) } : item;
    }),
    stripItem({ label: "Dawn", img: "", marker: true, markerIcon: MARKER_ICON.dawn, done: false, index: steps.length + 1, cursor: index, jump: () => engine.gotoCheckpoint("dawn") }),
  ];
  const dawn = pos.kind === "dawn";

  let cur: Record<string, unknown>;
  if (current) {
    const { picker, correction, success, direct, canTarget, resolved, inlineInformation, successorChoice } = engine;
    const targetName = correction?.target ? game.players[correction.target.playerId]?.name || "The chosen player" : "";
    const player = current.kind === "player";
    const roleKey = current.kind === "player" ? current.effectiveRoleId : "";
    // PO 2026-11-21: why a step does not wake is shown on every script; the rest of these verbs are Treacherous 30th's own wording.
    const idleVerb = player && engine.skipReason ? `${engine.skipReason.replace(/\.$/, "")}. This character does not wake.` : undefined;
    const t30Verb = ctx.script?.id === "treacherous-30th" && roleKey
      ? roleKey === "godfather" && game.day === 1 ? godfatherInfoVerb(game, ctx.registry)
        : roleKey === "moonchild" && engine.moonchildChoice ? `${game.players[engine.moonchildChoice.target.playerId]?.name || "The chosen player"} was chosen. If they are good, they die tonight.`
        : !inlineInformation ? T30_VERBS[roleKey] : undefined
      : undefined;
    const verb = player
      ? successorChoice?.replacement ? roleKey === "assassin" ? `Choose the other player who dies with ${game.players[successorChoice.target ?? ""]?.name || "the Mayor"}.` : `Choose the player who dies instead of ${game.players[successorChoice.target ?? ""]?.name || "the Mayor"}.`
        : successorChoice ? roleKey === "vigormortis" ? "Which neighbouring Townsfolk is poisoned? The Minion keeps their ability." : "Choose the Minion who becomes the new Imp."
        : idleVerb ?? t30Verb ?? (engine.pukkaNight?.pending && engine.pukkaNight.dies && !resolved && !engine.skipReason
        ? engine.pukkaNight.notWoken ? `The Exorcist chose the Pukka, so they do not wake. ${game.players[engine.pukkaNight.pending.holder.playerId]?.name || "The player"} dies from last night's poison.`
          : `Choose a player to poison. ${game.players[engine.pukkaNight.pending.holder.playerId]?.name || "The player"} was poisoned last night and dies when you choose.`
        : engine.manual || inlineInformation ? engine.role?.ability ?? current.prompt
        : engine.ability?.kind === "guided" ? engine.ability.descriptor.presentation.action : current.prompt)
      : current.prompt;
    // PO review A03/C07: an impaired player is named by the pill beside the name, and the routine procedure lines
    // (manual prompt, impairment, death check) are not repeated in amber. Rarer Storyteller checks still show.
    const seat = player ? game.players[current.playerId] : undefined;
    // The Philosopher's DRUNK is derived live too (SV-3a): the true holder of the gained character holds no stored Effect.
    const gainedDrunk = !!seat?.participantId && engine.query?.gainedAbilityDrunk({ playerId: seat.id, participantId: seat.participantId });
    const drunk = player && !!seat && (current.isDeceived && current.actualRoleId === "drunk" || hasEffect(seat, "drunk") || !!gainedDrunk && gainedDrunk.known && gainedDrunk.value);
    // A player poisoned by the No Dashii's passive holds no Effect (it is derived live), so the card asks the rules for the effective state.
    const noDashii = !!seat?.participantId && engine.query?.noDashiiPoisoned({ playerId: seat.id, participantId: seat.participantId });
    // The Marionette is shown the same pill, in the same style: the card names who they really are beside the name.
    const marionette = !!player && !!seat && current.isDeceived && current.actualRoleId === "marionette";
    const poisoned = !!seat && !drunk && !marionette && (hasEffect(seat, "poisoned") || seat.behaviorMode === "poisoned" || !!noDashii && noDashii.known && noDashii.value);
    // SV-5h: a Vortox makes this Townsfolk's information false (the shared rule the coordinator enforces, read live). PO 2026-11-22: shown
    // as the impairment pill beside the name ("Vortox · false info"), not a note line; it takes the pill's place when the player is also
    // drunk or poisoned (their answer must be false all the same), and stays after Completed, as the Drunk pill does.
    const falseInformation = player && !current.isDeceived && engine.ability?.kind === "guided" && !!engine.query
      && (() => { const rule = falseInformationApplies(engine.query!, engine.ability.descriptor, current.effectiveRoleId, false); return rule.known && rule.value; })();
    const note = lines([
      player && current.isDeceived && !drunk && !marionette ? `Follow the shown character’s procedure. This player is actually the ${current.actualRoleName}.` : undefined,
      quietAdvisory(current.advisory),
    ]);
    const waiting = !engine.skipReason && canTarget && !resolved && !!picker && picker.owner === engine.owner || !!successorChoice;
    const celebrated = success?.key === current.stepKey && success.game === game;
    let result = "", resultHint = "";
    // BM-5b: the Po that chose nobody tonight carries the official 3 ATTACKS token: one plain line says what that means for tomorrow.
    const poChoseNobody = roleKey === "po" && resolved && !!seat?.effects.some((effect) => effect.type === "poCharged" && effect.state === "active"
      && effect.appliedAt?.phase === "night" && effect.appliedAt.day === game.day);
    if (!inlineInformation) {
      if (poChoseNobody) {
        result = "Nobody chosen.";
        resultHint = "3 ATTACKS: the Po chooses three players next night.";
      } else if (direct && resolved) {
        result = targetName ? `${targetName} chosen.` : "";
        resultHint = engine.needed > 1 ? roleKey === "innkeeper" ? "Tap order sets who is drunk." : ""
          : canTarget ? "Tap another player to change." : correction?.message ?? "";
      } else if (celebrated && !engine.dreamerTurn) {
        // SV-5c: the Dreamer's tokens wait for Next, so nothing is "continuing".
        resultHint = steps.slice(engine.currentIndex + 1).some((step) => !stepResolved(game, step, engine.settled)) ? "Continuing…" : "";
      }
    }
    // BM-5c: the Pukka's card. Before the tap: who is pending. After: who is poisoned and who died of last night's poison (derived from the
    // Effects, never stored). An Exorcised Pukka does not wake: its card resolves last night's death by itself.
    const pukka = roleKey === "pukka" && engine.pukkaNight ? engine.pukkaNight : null;
    const nameOfPlayer = (id: string | undefined) => (id && game.players[id]?.name) || "The player";
    const pukkaMine = (effect: { sourceCharacter?: string; sourceParticipant?: { kind: string; participantId?: string } }) =>
      effect.sourceCharacter === "pukka" && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === seat?.participantId;
    const pukkaTonight = (effect: { appliedAt?: { phase: string; day?: number } }) => effect.appliedAt?.phase === "night" && effect.appliedAt.day === game.day;
    const pukkaDied = pukka && resolved ? Object.values(game.players).find((p) => !p.isEmpty && !p.alive && p.effects.some((e) => e.type === "poisoned" && e.lifetime.kind === "untilDawn" && pukkaMine(e) && pukkaTonight(e))) : undefined;
    const pukkaChosen = pukka && resolved && !pukka.notWoken ? Object.values(game.players).find((p) => !p.isEmpty && p.effects.some((e) => e.type === "poisoned" && e.lifetime.kind === "manual" && pukkaMine(e) && pukkaTonight(e))) : undefined;
    if (pukka && resolved && !inlineInformation) {
      result = pukka.notWoken ? "The Pukka did not wake." : pukkaChosen ? `${nameOfPlayer(pukkaChosen.id)} chosen.` : "";
      resultHint = pukkaDied ? `${nameOfPlayer(pukkaDied.id)} dies from last night's poison.` : "";
    }
    // PO 2026-11-21 (T30 cleanup): the Professor may shake their head instead, as the Seamstress does: it closes tonight's step only and
    // uses nothing. It sits at the right end of the "Tap a player" line so the card does not grow taller.
    // BM-5b: the Po's Not Tonight is its choice of nobody: it commits the 3 ATTACKS charge (the Po may choose no-one), so it goes through the
    // ability coordinator, with one Undo; a charged Po has no Not Tonight (it must choose three).
    const poNobody = roleKey === "po" && !engine.poCharged;
    const notTonight = (roleKey === "professor" || roleKey === "pithag" || roleKey === "assassin" || poNobody) && player && !current.gainedFrom && !resolved && !engine.skipReason && canTarget && !successorChoice
      ? {
        label: "Not Tonight",
        run: () => {
          if (!engine.visible || useStorytellerStore.getState().game !== game) return;
          if (poNobody) { useTargetPicker.getState().cancel(); engine.commitNobody(); return; }
          const result = useStorytellerStore.getState().setNightStepStatus(game.day, current.stepKey, "done", captureCharacterActionContext());
          if (!result.ok) { flash(result.message); return; }
          useTargetPicker.getState().cancel();
          engine.finish(useStorytellerStore.getState().game!);
        },
      } : undefined;
    const statePill = resolved ? { label: "Completed", kind: "done" } : engine.skipReason ? { label: "Not waking", kind: "idle" } : undefined;
    cur = {
      isRole: true, isMarker: false,
      role: stepLabel(current), who: stepWho(current, game),
      // PO review C09/C10: the Minion and Demon information steps carry only their title and the show row.
      verb: current.stepKey === "minionInfo" || current.stepKey === "demonInfo" ? "" : verb,
      impOn: falseInformation || drunk || marionette || poisoned,
      impLabel: falseInformation ? "Vortox" : drunk ? "Drunk" : marionette ? "Marionette" : "Poisoned",
      impHint: falseInformation ? "false info" : "any info",
      waiting: waiting || !!notTonight, waitAction: notTonight ?? null, waitText: successorChoice?.replacement ? roleKey === "assassin" ? "Tap the other player who dies" : "Tap the player who dies instead"
        : successorChoice ? roleKey === "vigormortis" ? "Tap the neighbouring Townsfolk who is poisoned" : "Choose the new Imp on the board"
        : roleKey === "po" && engine.poCharged ? engine.picks.length === 0 ? "3 ATTACKS: tap three players in order" : engine.picks.length === 1 ? "Choose two more players on the board" : "Choose one more player on the board"
        : engine.needed > 1 ? engine.picks.length ? "Choose one more player on the board" : "Tap two players on the board" : "Tap a player on the board",
      picks: engine.picks.map((pick) => ({ name: game.players[pick.playerId]?.name ?? "" })),
      hasNumber: false, numberOpts: [], hasToken: false,
      // PO 2026-11-21: one status pill beside the name (Completed / Not waking; a pending step shows none) replaces the big result box.
      statePillOn: !!statePill, statePill: statePill?.label ?? "", statePillKind: statePill?.kind ?? "",
      hasResult: !!(result || resultHint), result, resultHint,
      hasNote: !!note, note,
      showOn: false,
    };
  } else if (pos.kind === "dusk") {
    cur = { isRole: false, isMarker: true, title: "Dusk", text: duskText(game.day) + (engine.regurgitation ? " The Shabaloth may regurgitate one of the dead players it chose last night: tap them on the board, or just continue." : "") };
  } else {
    cur = { isRole: false, isMarker: true, isDawn: true, title: "Dawn", text: dawnText(game) };
  }

  const custom = renderNightCustom(engine, ctx, information);
  return {
    advance,
    vm: {
      actingName: current?.kind === "player" ? current.effectiveRoleName : null,
      prevStep: engine.prev, nextStep: engine.next, beginDay: engine.beginDay,
      night: {
        kicker: `Night ${game.day}`, breath: BREATH,
        dayButton: `Begin Day ${game.day}`,
        cur, hasCustom: !!custom, custom,
      },
      strip: {
        on: ctx.cards.strip && !ctx.ended, items,
        x: -(index * 68 + 28),
        w: Math.round(Math.max(340, Math.min(540, 2 * (layout.rx - layout.S / 2 - 70)))),
        pos: `${index + 1} / ${total}`,
        dayBorder: dawn ? "#f2c46a" : "rgba(242,196,106,.3)", dayBg: dawn ? "rgba(242,196,106,.16)" : "transparent",
      },
    },
  };
}


const ROUTINE = [/Impaired: simulate[^.]*\./g, /Check the ability's death\/event condition tonight; historical triggers are not tracked\./g];
/** The step's advisory without the routine sentences the card already conveys. */
function quietAdvisory(advisory: string | undefined): string | undefined {
  if (!advisory) return undefined;
  const rest = ROUTINE.reduce((text, pattern) => text.replace(pattern, ""), advisory).replace(/\s+/g, " ").trim();
  return rest || undefined;
}
