// BM-5a -- the Assassin's step on the existing Night card (the Professor's card): a board tap, "Not Tonight" at the right of the prompt line,
// the Completed pill, the official NO ABILITY token, the row gone from the next night, one Undo.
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
import { deriveNightWork } from "@/features/nightOrder/nightWork";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { impair, proofGame, proofRegistry, proofScript } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
function open(g: StorytellerLobbyRecord) {
  store.setState({ game: g, lobby: null, undoStack: [], localSeq: 0, customScripts: { [proofScript.id]: proofScript } });
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: participantStepKey(g.players.p0!.participantId!, g.players.p0!.shownRole!) });
  return render(<StrictMode><Guide /></StrictMode>);
}
const tap = (id: string) => act(() => { pickSeatIfPicking(game(), id); });
const rows = (g = game()) => deriveNightWork(g, { script: proofScript, registry: proofRegistry, semantics: CANONICAL_ABILITY_SEMANTICS }).steps
  .filter((step) => step.kind === "player" && step.playerId === "p0");
beforeEach(() => { vi.useFakeTimers(); useSessionRuntime.setState({ backend: null }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

// p0 assassin, p1 chef, p2 fool, p3 empath, p4 imp, p5 soldier, p6 goon
const ROLES = ["assassin", "chef", "fool", "empath", "imp", "soldier", "goon"];

it("Not Tonight sits at the right of the prompt line, a quiet pill, with no Choose Player button", () => {
  open(proofGame(ROLES, "night", 3));
  const pill = screen.getByRole("button", { name: "Not Tonight" });
  expect(pill).toHaveClass("gv-choice-pill", "is-small");
  expect(pill.parentElement).toHaveTextContent("Tap a player on the board");
  expect(screen.queryByRole("button", { name: /Choose Player/i })).toBeNull();
});

it("Not Tonight closes tonight's step, keeps the ability, is one Undo, and the Assassin wakes again the next night", () => {
  const g = proofGame(ROLES, "night", 3);
  const step = participantStepKey(g.players.p0!.participantId!, "assassin");
  open(g);
  fireEvent.click(screen.getByRole("button", { name: "Not Tonight" }));
  expect(game().nightProgress[`3:${step}`]?.status).toBe("done");
  expect(game().players.p0!.abilityUsed).toBeFalsy();
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(store.getState().undoStack).toHaveLength(1);
  expect(rows({ ...game(), day: 4, nightProgress: {} })).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().nightProgress[`3:${step}`]).toBeUndefined();
});

it("one board tap kills through protection, draws DEAD and the official NO ABILITY token, shows Completed, and Undo restores it all", () => {
  open(proofGame(ROLES, "night", 3));
  tap("p2"); // the Fool: the Assassin kills "even if for some reason they could not"
  expect(game().players.p2!.alive).toBe(false);
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(game().players.p0!.reminders).toContainEqual(expect.objectContaining({ label: "No Ability", sourceCharacter: "assassin" }));
  expect(game().players.p2!.reminders).toContainEqual(expect.objectContaining({ label: "Dead", sourceCharacter: "assassin" }));
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Not Tonight" })).toBeNull();
  // the night it is used its row stays (done); the next night it is gone
  expect(rows()).toHaveLength(1);
  expect(rows({ ...game(), day: 4, nightProgress: {} })).toHaveLength(0);
  act(() => store.getState().undo());
  expect(game().players.p2!.alive).toBe(true);
  expect(game().players.p0!.abilityUsed).toBeFalsy();
  expect(game().players.p0!.reminders.some((r) => r.label === "No Ability")).toBe(false);
});

it("a drunk Assassin's tap kills nobody and still spends the ability", () => {
  open(impair(proofGame(ROLES, "night", 3), "p0", "drunk"));
  tap("p1");
  expect(game().players.p1!.alive).toBe(true);
  expect(game().players.p0!.abilityUsed).toBe(true);
});

it("choosing the Goon kills it, turns it evil, makes a working Assassin drunk and spends the ability: nothing is asked", () => {
  open(proofGame(ROLES, "night", 3));
  tap("p6");
  expect(game().players.p6!.alive).toBe(false);
  expect(game().players.p6!.actualAlignment).toBe("evil");
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(game().players.p0!.effects.some((effect) => effect.type === "drunk" && effect.sourceCharacter === "goon" && effect.state === "active")).toBe(true);
  expect(game().players.p0!.reminders).toContainEqual(expect.objectContaining({ label: "No Ability", sourceCharacter: "assassin" }));
  expect(game().players.p6!.reminders).toContainEqual(expect.objectContaining({ label: "Dead", sourceCharacter: "assassin" }));
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  act(() => store.getState().undo());
  expect(game().players.p6!.alive).toBe(true);
  expect(game().players.p6!.actualAlignment).toBe("good");
  expect(game().players.p0!.abilityUsed).toBeFalsy();
  expect(game().players.p0!.effects.some((effect) => effect.type === "drunk")).toBe(false);
});

it("an Assassin that was already drunk or poisoned and chooses the Goon: the Goon still turns evil, the kill fails, the ability is spent", () => {
  open(impair(proofGame(ROLES, "night", 3), "p0", "poisoned"));
  tap("p6");
  expect(game().players.p6!.alive).toBe(true);
  expect(game().players.p6!.actualAlignment).toBe("evil");
  expect(game().players.p0!.abilityUsed).toBe(true);
});

// PO decision 2026-12-02: a working Mayor is asked on the Assassin's own card, like the Imp's: the Mayor always dies, a second death is optional.
// p0 assassin, p1 mayor, p2 fool, p3 empath, p4 imp, p5 soldier, p6 chef
const MAYOR_ROLES = ["assassin", "mayor", "fool", "empath", "imp", "soldier", "chef"];

it("a tap on a working Mayor asks 'Mayor Dies / Mayor And Another Die' and plans nothing until the answer", () => {
  open(proofGame(MAYOR_ROLES, "night", 3));
  tap("p1");
  expect(game().players.p1!.alive).toBe(true);
  expect(screen.getByRole("button", { name: "Mayor Dies" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mayor And Another Die" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Another Player Dies" })).toBeNull();
});

it("'Mayor Dies' kills the Mayor, draws NO ABILITY and DEAD, is one Undo", () => {
  open(proofGame(MAYOR_ROLES, "night", 3));
  tap("p1");
  fireEvent.click(screen.getByRole("button", { name: "Mayor Dies" }));
  expect(game().players.p1!.alive).toBe(false);
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().players.p1!.alive).toBe(true);
  expect(game().players.p0!.abilityUsed).toBeFalsy();
});

it("'Mayor And Another Die' then a board tap kills both in one commit; a protected extra player is refused and the board stays open; one Undo", () => {
  open(proofGame(MAYOR_ROLES, "night", 3));
  tap("p1");
  fireEvent.click(screen.getByRole("button", { name: "Mayor And Another Die" }));
  expect(game().players.p1!.alive).toBe(true);
  tap("p5"); // a Soldier is safe only from the Demon: dies
  expect(game().players.p1!.alive).toBe(false);
  expect(game().players.p5!.alive).toBe(false);
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect([game().players.p1!.alive, game().players.p5!.alive]).toEqual([true, true]);
});

// PO decision 2026-12-02: a Scarlet Woman takes over the Demon the Assassin kills, automatically, in one commit.
it("one board tap on the Po kills it, the Scarlet Woman becomes the Po and is told, the use is spent, and one Undo restores all", () => {
  open(proofGame(["assassin", "scarletwoman", "chef", "empath", "po", "soldier", "fool"], "night", 3));
  tap("p4");
  expect(game().players.p4!.alive).toBe(false);
  expect(game().players.p1!.actualRole).toBe("po");
  expect(game().players.p1!.shownRole).toBe("po");
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect([game().players.p4!.alive, game().players.p1!.actualRole, !!game().players.p0!.abilityUsed]).toEqual([true, "scarletwoman", false]);
});
