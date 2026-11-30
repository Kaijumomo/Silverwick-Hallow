import { createElement as E, type ReactNode } from "react";
import { iconUrlFor } from "@/data/iconUrl";
import { currentVotingState } from "@/stores/voting";
import type { V6Ctx } from "../ctx";
import { roman } from "../ringLayout";
import { blockNominee } from "./advance";
import { nominationsToday, toExecute } from "./dayModel";
import { moonchildAwaitingChoice, startMoonchildChoice } from "./moonchild";
import { startSweetheartChoice, sweetheartAwaitingChoice } from "./sweetheart";
import { klutzAwaitingChoice, startKlutzChoice } from "./klutz";
import { ARTIST_ANSWERS, answerArtist, artistMayAsk, markSavantTold, savantMayVisit, savantToldToday, visitFalseInformation } from "./privateVisit";
import { jugglerMayGuess, jugglerToday, markJugglerDone, startJugglerGuess } from "./juggler";
import { answerGossip, gossipAnswer, gossipMayAnswer } from "./gossip";
import { answerMinstrel, minstrelRow } from "./minstrel";
import type { STPlayerRecord } from "@/stores/types";
import { isMastermindFinalDay } from "@/stores/mastermindFinalDay";

/** One Day actions row in the Moonchild row's markup: a dead character's public or Storyteller choice still to make (SV-1). */
export type DayActionRow = { key: string; name: string; img: string; text: string; status: string; button: string; act: () => void;
  /** SV-5 part 2a: a private visit's answer pills (the Artist's Yes / No / I don't know), drawn instead of the one button. */
  answers?: { label: string; act: () => void }[];
  answersLabel?: string;
  /** SV-5e2: the Savant's visit once recorded today: the Night card's Completed pill shape, with this label, instead of a button. */
  done?: string;
  /** SV-5 part 2a: the existing "Vortox · false info" pill beside the name. */
  falseInfo?: boolean };

/** Every character waiting on a Day action, in seat order. The Day button's "!" reads the same list. */
export function dayActionRows(ctx: V6Ctx): DayActionRow[] {
  const { game, registry } = ctx;
  const rows: DayActionRow[] = [];
  const row = (player: STPlayerRecord, roleId: string, text: string, start: (ctx: V6Ctx, player: STPlayerRecord) => void) => {
    const def = registry.get(roleId);
    rows.push({ key: `${roleId}:${player.id}`, name: def?.name ?? roleId, img: def ? iconUrlFor(def) : "", text, status: "Awaiting choice", button: "Choose a player",
      act: () => { ctx.ui.set({ panel: ctx.ui.panel === "night" ? "night" : null }); start(ctx, player); } });
  };
  for (const id of game.seatOrder) {
    const player = game.players[id];
    if (moonchildAwaitingChoice(ctx, player)) row(player!, "moonchild", `${player!.name || "The Moonchild"} learned they died`, startMoonchildChoice);
    if (sweetheartAwaitingChoice(ctx, player)) row(player!, "sweetheart", `${player!.name || "The Sweetheart"} died`, startSweetheartChoice);
    if (klutzAwaitingChoice(ctx, player)) row(player!, "klutz", `${player!.name || "The Klutz"} learned they died`, startKlutzChoice);
  }
  return rows;
}

/**
 * SV-5 part 2a: the optional private visits (the Artist's question, the Savant's visit, BM-3b the Gossip's statement), in seat order, in the same row markup. They are NOT in
 * dayActionRows, so they never raise the Day button's "!" (PO Q12 A): an optional visit must not nag all game.
 */
export function dayVisitRows(ctx: V6Ctx): DayActionRow[] {
  const { game, registry } = ctx;
  const rows: DayActionRow[] = [];
  const base = (player: STPlayerRecord, roleId: "artist" | "savant" | "juggler", text: string) => {
    const def = registry.get(roleId);
    return { key: `${roleId}:${player.id}`, name: def?.name ?? roleId, img: def ? iconUrlFor(def) : "", text, status: "", button: "", act: () => {},
      falseInfo: visitFalseInformation(ctx, roleId) };
  };
  for (const id of game.seatOrder) {
    const player = game.players[id];
    if (artistMayAsk(ctx, player)) rows.push({ ...base(player!, "artist", `${player!.name || "The Artist"} may ask 1 yes/no question`),
      answersLabel: `Artist, ${player!.name || `seat ${player!.seat + 1}`}: the answer you whispered`, answers: ARTIST_ANSWERS.map((label) => ({ label, act: () => answerArtist(ctx, player!, label) })) });
    // SV-5e2: one "Told today" pill; once tapped, the row shows it as done until the Day ends (the next Day starts unmarked).
    if (savantMayVisit(ctx, player)) {
      const told = savantToldToday(game, player!);
      rows.push({ ...base(player!, "savant", `${player!.name || "The Savant"} may learn 2 things: 1 true, 1 false`),
        ...(told ? { done: "Told today" } : { answersLabel: `Savant, ${player!.name || `seat ${player!.seat + 1}`}: today's visit`, answers: [{ label: "Told today", act: () => markSavantTold(ctx, player!) }] }) });
    }
    // BM-3b (PO decision 5 A): the Gossip's statement of the Day: True or False, one answer per Day, then the done pill until the Day ends.
    if (gossipMayAnswer(ctx, player)) {
      const said = gossipAnswer(ctx, player);
      const def = registry.get("gossip");
      rows.push({ key: `gossip:${player.id}`, name: def?.name ?? "gossip", img: def ? iconUrlFor(def) : "", text: `${player.name || "The Gossip"} may make a public statement`, status: "", button: "", act: () => {},
        ...(said ? { done: said === "true" ? "True" : "False" } : { answersLabel: `Gossip, ${player.name || `seat ${player.seat + 1}`}: was the statement true?`, answers: [
          { label: "True", act: () => answerGossip(ctx, player, true) },
          { label: "False", act: () => answerGossip(ctx, player, false) },
        ] }) });
    }
    // SV-5f: the Juggler's first-Day guesses: "Guesses N of 5", Guess and Done; once Done, the Completed pill until the Day ends.
    if (jugglerMayGuess(ctx, game, player)) {
      const today = jugglerToday(game, player);
      rows.push({ ...base(player, "juggler", `${player.name || "The Juggler"} · Guesses ${today.guesses} of 5`),
        ...(today.done ? { done: "Done" } : { answersLabel: `Juggler, ${player.name || `seat ${player.seat + 1}`}: the guesses`, answers: [
          { label: "Guess", act: () => startJugglerGuess(ctx, player) },
          { label: "Done", act: () => markJugglerDone(ctx, player) },
        ] }) });
    }
  }
  // BM-4b (PO decision Q5 A): the Minstrel's one question, only when today's execution is not settled by the rules.
  const minstrel = minstrelRow(ctx);
  if (minstrel) {
    const def = registry.get("minstrel");
    rows.push({ key: "minstrel", name: def?.name ?? "minstrel", img: def ? iconUrlFor(def) : "", text: `Did a Minion die? ${minstrel.executed} was executed and died. ${minstrel.reason}`, status: "", button: "", act: () => {},
      answersLabel: `Minstrel: did a Minion die by execution?`, answers: [
        { label: "Yes", act: () => answerMinstrel(ctx, true) },
        { label: "No", act: () => answerMinstrel(ctx, false) },
      ] });
  }
  return rows;
}

/** The Day card (Day I / "N nominated today" / who is on the block), opened from the dock's Day button. */
export function buildDayCard(ctx: V6Ctx): Record<string, unknown> {
  if (!ctx.cards.day) return { on: false };
  const { game, layout, registry } = ctx;
  const block = blockNominee(game);
  const holder = block ? game.players[block.nominee.playerId] : null;
  const def = holder?.actualRole ? registry.get(holder.actualRole) : undefined;
  const nominated = nominationsToday(currentVotingState(game)).length;
  const moonchild = Object.values(game.players).find((p) => moonchildAwaitingChoice(ctx, p));
  const moonDef = registry.get("moonchild");
  const rows = [...dayActionRows(ctx), ...dayVisitRows(ctx)];
  return {
    on: true,
    w: Math.round(Math.max(360, Math.min(520, 2 * (layout.rx - layout.S / 2 - 60)))),
    // SV-5n (Q13 B): the Mastermind's final day names itself in the existing heading, never in Privacy Mode.
    kicker: !ctx.privacy && isMastermindFinalDay(game, ctx) ? `Day ${roman(game.day)} · Mastermind’s final day` : `Day ${roman(game.day)}`, sub: `${nominated} nominated today`,
    hasBlock: !!holder, blockImg: def ? iconUrlFor(def) : "",
    title: holder ? `${holder.name} is on the block` : "No one is on the block", titleColor: holder ? "#ff8a78" : "#f2ece0",
    text: (block ? `${block.tally} votes. More votes on a later nomination replaces them; a tie clears the block.` : `${toExecute(game)} votes are needed to put a nominee on the block.`),
    // The Moonchild's public choice sits with the other Day actions (a row in the Slayer row's own style), not in a menu.
    moonOn: !!moonchild, moonImg: moonDef ? iconUrlFor(moonDef) : "",
    moonText: moonchild ? `${moonchild.name || "The Moonchild"} learned they died` : "", moonStatus: "Awaiting choice",
    moonAct: () => { if (!moonchild) return; ctx.ui.set({ panel: ctx.ui.panel === "night" ? "night" : null }); startMoonchildChoice(ctx, moonchild); },
    // SV-1: the Day actions rows (the Moonchild's, the Sweetheart's, the Klutz's), each drawn with the Moonchild row's markup; then
    // SV-5 part 2a's optional private visits (the Artist's, the Savant's) and SV-5f's Juggler guesses, in the same markup.
    rows,
  };
}

/**
 * The arrow from accuser to accused and the clockwise sweep that follows the vote around the town
 * (V2 "nomination art"). Geometry follows the real seats, so a dragged token carries its arrow with it.
 */
export function buildNominationArt(ctx: V6Ctx): ReactNode {
  const { game, voting, layout, positions } = ctx;
  if (!voting?.open || voting.surface !== "nomination" || game.phase !== "day") return null;
  const round = voting.round;
  const nominator = round?.nominator ?? voting.draft?.nominator;
  const nominee = round?.nominee ?? voting.draft?.nominee;
  const a = nominator && positions[nominator.playerId];
  const b = nominee && positions[nominee.playerId];
  if (!nominator || !nominee || !a || !b) return null;
  const { S, rx, ry, cx, cy, w, h, angles } = layout;
  const kids: ReactNode[] = [];
  if (nominator.playerId !== nominee.playerId) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, gap = S / 2 + 12;
    const x1 = a.x + ux * gap, y1 = a.y + uy * gap, x2 = b.x - ux * gap, y2 = b.y - uy * gap;
    kids.push(E("line", { key: "l", x1, y1, x2, y2, stroke: "rgba(232,138,122,.75)", strokeWidth: 2, strokeDasharray: "7 7" }));
    kids.push(E("path", { key: "h", d: `M${x2} ${y2} l${(-ux * 12 - uy * 7).toFixed(1)} ${(-uy * 12 + ux * 7).toFixed(1)} M${x2} ${y2} l${(-ux * 12 + uy * 7).toFixed(1)} ${(-uy * 12 - ux * 7).toFixed(1)}`, stroke: "rgba(232,138,122,.9)", strokeWidth: 2, fill: "none", strokeLinecap: "round" }));
  }
  if (round && !round.virginPending) {
    const ni = game.seatOrder.indexOf(nominee.playerId);
    const voterId = voting.voter?.playerId;
    const ci = voterId ? game.seatOrder.indexOf(voterId) : ni;
    const a0 = angles[ni], a1raw = angles[ci];
    if (a0 !== undefined && a1raw !== undefined) {
      let a1 = a1raw;
      while (a1 <= a0 + 1e-6) a1 += 2 * Math.PI;
      const R2x = rx + S / 2 + 14, R2y = ry + S / 2 + 14, steps = 90;
      let d = "";
      for (let k = 0; k <= steps; k++) { const t = a0 + ((a1 - a0) * k) / steps; d += `${k ? "L" : "M"}${(cx + R2x * Math.cos(t)).toFixed(1)} ${(cy + R2y * Math.sin(t)).toFixed(1)}`; }
      kids.push(E("ellipse", { key: "trk", cx, cy, rx: R2x, ry: R2y, stroke: "rgba(176,186,204,.14)", strokeWidth: 1, fill: "none" }));
      kids.push(E("path", { key: "sw", d, stroke: "#e8584a", strokeWidth: 3, fill: "none", strokeLinecap: "round", style: { filter: "drop-shadow(0 0 6px rgba(255,122,104,.7))" } }));
      kids.push(E("circle", { key: "tip", cx: cx + R2x * Math.cos(a1), cy: cy + R2y * Math.sin(a1), r: 6, fill: "#ff7a68", style: { filter: "drop-shadow(0 0 8px rgba(255,122,104,.9))" } }));
    }
  }
  return E("svg", { "aria-hidden": true, width: w, height: h, style: { position: "absolute", left: 0, top: 0, pointerEvents: "none", overflow: "visible", zIndex: 5 } }, ...kids);
}
