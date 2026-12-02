// BM-5b -- the Po's step on the existing Night card: one board tap, Not Tonight (= chooses nobody and gets the official 3 ATTACKS token) at the
// right of the prompt line, then three board taps in order whose THIRD tap resolves everything in one commit with one Undo.
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ModernNightPanel } from "@/test/nightTestGuide";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { participantStepKey } from "@/stores/nightProgress";
import { pickSeatIfPicking, useTargetPicker } from "@/features/abilities/abilityUi";
import { officialEffectPresentation } from "@/features/reminders/officialReminderPresentation";
import { impair, proofGame, proofScript } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
function open(g: StorytellerLobbyRecord) {
  store.setState({ game: g, lobby: null, undoStack: [], localSeq: 0, customScripts: { [proofScript.id]: proofScript } });
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: participantStepKey(g.players.p0!.participantId!, g.players.p0!.shownRole!) });
  return render(<StrictMode><Guide /></StrictMode>);
}
const tap = (id: string) => act(() => { pickSeatIfPicking(game(), id); });
const charged = () => game().players.p0!.effects.filter((effect) => effect.type === "poCharged" && effect.state === "active");
beforeEach(() => { vi.useFakeTimers(); useSessionRuntime.setState({ backend: null }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

// p0 po, p1 chef, p2 fool, p3 empath, p4 moonchild, p5 goon, p6 grandmother
const ROLES = ["po", "chef", "fool", "empath", "moonchild", "goon", "grandmother"];
const withCharge = (g: StorytellerLobbyRecord) => {
  open(g);
  fireEvent.click(screen.getByRole("button", { name: "Not Tonight" }));
  const next = game();
  cleanup();
  return { ...next, day: next.day + 1, nightProgress: {} } as StorytellerLobbyRecord;
};

it("uncharged: Not Tonight sits at the right of the prompt line and a board tap attacks one player", () => {
  open(proofGame(ROLES, "night", 2));
  const pill = screen.getByRole("button", { name: "Not Tonight" });
  expect(pill).toHaveClass("gv-choice-pill", "is-small");
  expect(pill.parentElement).toHaveTextContent("Tap a player on the board");
  tap("p1");
  expect(game().players.p1!.alive).toBe(false);
  expect(charged()).toHaveLength(0);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
});

it("Not Tonight chooses nobody: the charge is recorded, drawn as the official 3 ATTACKS token, and Undo removes it", () => {
  const g = proofGame(ROLES, "night", 2);
  open(g);
  fireEvent.click(screen.getByRole("button", { name: "Not Tonight" }));
  expect(charged()).toHaveLength(1);
  expect(Object.values(game().players).every((player) => player.alive)).toBe(true);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(screen.getByText("Nobody chosen.")).toBeInTheDocument();
  expect(store.getState().undoStack).toHaveLength(1);
  expect(officialEffectPresentation(game().players.p0!).tokens.map((token) => token.label)).toContain("3 Attacks");
  act(() => store.getState().undo());
  expect(charged()).toHaveLength(0);
});

it("a drunk Po that chooses nobody is still charged", () => {
  open(impair(proofGame(ROLES, "night", 2), "p0", "drunk"));
  fireEvent.click(screen.getByRole("button", { name: "Not Tonight" }));
  expect(charged()).toHaveLength(1);
});

it("charged: the card says 3 ATTACKS, has no Not Tonight, the third tap resolves the three in order with no confirm, and one Undo restores all", () => {
  open(withCharge(proofGame(ROLES, "night", 2)));
  expect(screen.getByText("3 ATTACKS: tap three players in order")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Not Tonight" })).toBeNull();
  tap("p1");
  expect(game().players.p1!.alive).toBe(true);
  expect(screen.getByText("Choose two more players on the board")).toBeInTheDocument();
  tap("p2");
  expect(screen.getByText("Choose one more player on the board")).toBeInTheDocument();
  expect(game().players.p1!.alive).toBe(true);
  expect(store.getState().undoStack).toHaveLength(0);
  tap("p3");
  // one commit: the Chef and the Empath die, the Fool survives and uses its ability, the charge is gone
  expect(game().players.p1!.alive).toBe(false);
  expect(game().players.p3!.alive).toBe(false);
  expect(game().players.p2!.alive).toBe(true);
  expect(game().players.p2!.abilityUsed).toBe(true);
  expect(charged()).toHaveLength(0);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().players.p1!.alive && game().players.p3!.alive).toBe(true);
  expect(game().players.p2!.abilityUsed).toBeFalsy();
  expect(charged()).toHaveLength(1);
});

it("the page's Goon example: the Moonchild, then the Goon, then the Grandmother: only the Moonchild dies, the Goon turns evil", () => {
  open(withCharge(proofGame(ROLES, "night", 2)));
  tap("p4"); tap("p5"); tap("p6");
  expect(game().players.p4!.alive).toBe(false);
  expect(game().players.p5!.alive).toBe(true);
  expect(game().players.p6!.alive).toBe(true);
  expect(game().players.p5!.actualAlignment).toBe("evil");
  expect(charged()).toHaveLength(0);
});

// PO decision 2026-12-02: an uncharged Po's attack on a working Mayor is the Demon's rule on the Po's own card, as the Imp's.
// p0 po, p1 mayor, p2 fool, p3 empath, p4 chef, p5 soldier, p6 saint
const MAYOR_ROLES = ["po", "mayor", "fool", "empath", "chef", "soldier", "saint"];

it("a tap on a working Mayor asks 'Mayor Dies / Another Player Dies'; the answer then the board tap commit in one Undo; a protected replacement is refused", () => {
  open(proofGame(MAYOR_ROLES, "night", 3));
  tap("p1");
  expect(game().players.p1!.alive).toBe(true);
  expect(screen.getByRole("button", { name: "Mayor Dies" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Another Player Dies" }));
  tap("p5"); // a working Soldier is safe from the Demon: refused, nobody dies
  expect([game().players.p1!.alive, game().players.p5!.alive]).toEqual([true, true]);
  tap("p4");
  expect([game().players.p1!.alive, game().players.p4!.alive]).toEqual([true, false]);
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().players.p4!.alive).toBe(true);
});

it("'Mayor Dies' kills the Mayor", () => {
  open(proofGame(MAYOR_ROLES, "night", 3));
  tap("p1");
  fireEvent.click(screen.getByRole("button", { name: "Mayor Dies" }));
  expect(game().players.p1!.alive).toBe(false);
});
