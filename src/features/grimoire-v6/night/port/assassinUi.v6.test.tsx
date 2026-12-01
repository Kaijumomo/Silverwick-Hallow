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

it("choosing the Goon kills it and it turns evil: nothing else is asked", () => {
  open(proofGame(ROLES, "night", 3));
  tap("p6");
  expect(game().players.p6!.alive).toBe(false);
  expect(game().players.p6!.actualAlignment).toBe("evil");
});
