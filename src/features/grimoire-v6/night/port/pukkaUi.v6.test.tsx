// BM-5c -- the Pukka's step on the existing Night card (the Imp's card): one board tap poisons, the previous victim dies in the same commit,
// the pending victim is named before the tap, and an Exorcised Pukka's card resolves last night's death by itself.
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { ModernNightPanel } from "@/test/nightTestGuide";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { participantStepKey } from "@/stores/nightProgress";
import { pickSeatIfPicking, useTargetPicker } from "@/features/abilities/abilityUi";
import { officialEffectPresentation } from "@/features/reminders/officialReminderPresentation";
import { pick, plan, planned, proofGame, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
function open(g: StorytellerLobbyRecord) {
  store.setState({ game: g, lobby: null, undoStack: [], localSeq: 0, customScripts: { [proofScript.id]: proofScript } });
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: participantStepKey(g.players.p0!.participantId!, "pukka") });
  return render(<StrictMode><Guide /></StrictMode>);
}
const tap = (id: string) => act(() => { pickSeatIfPicking(game(), id); });
const mine = (g: StorytellerLobbyRecord, id: string) => g.players[id]!.effects.filter((e) => e.type === "poisoned" && e.sourceCharacter === "pukka" && e.state === "active" && e.lifetime.kind === "manual");
beforeEach(() => { vi.useFakeTimers(); useSessionRuntime.setState({ backend: null }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

// p0 pukka, p1 exorcist, p2 chef, p3 empath, p4 washerwoman, p5 saint, p6 monk
const ROLES = ["pukka", "exorcist", "chef", "empath", "washerwoman", "saint", "monk"];
/** Night 1: the Pukka poisons `first`; night 2 begins with that victim pending. */
const night2 = (first = "p2") => {
  const g = proofGame(ROLES, "night", 1);
  const next = planned(plan(g, request(g, "p0", "pukka", { target: pick(g, first) })));
  return { ...next, day: 2, nightProgress: {} } as StorytellerLobbyRecord;
};

it("night 1: a board tap poisons, the victim wears the official POISONED token, Completed shows, Undo restores; no Not Tonight", () => {
  open(proofGame(ROLES, "night", 1));
  expect(screen.getByText("Choose a player to poison")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Not Tonight" })).toBeNull();
  tap("p2");
  expect(mine(game(), "p2")).toHaveLength(1);
  expect(Object.values(game().players).every((p) => p.alive)).toBe(true);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(screen.getByText("Player 2 chosen.")).toBeInTheDocument();
  expect(officialEffectPresentation(game().players.p2!).tokens.map((token) => token.label)).toContain("Poisoned");
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(mine(game(), "p2")).toHaveLength(0);
});

it("a later night: the card names the pending victim, the tap kills them and poisons the new one in ONE commit, one Undo", () => {
  open(night2());
  expect(screen.getByText(/Player 2 was poisoned last night and dies when you choose\./)).toBeInTheDocument();
  tap("p4");
  expect(game().players.p2!.alive).toBe(false);
  expect(mine(game(), "p4")).toHaveLength(1);
  expect(screen.getByText("Player 4 chosen.")).toBeInTheDocument();
  expect(screen.getByText("Player 2 dies from last night's poison.")).toBeInTheDocument();
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().players.p2!.alive).toBe(true);
  expect(mine(game(), "p4")).toHaveLength(0);
  expect(mine(game(), "p2")).toHaveLength(1);
});

it("Exorcised with a pending victim: the card resolves last night's death by itself, once, and one Undo restores it", () => {
  const g = night2();
  const chosen = planned(plan(g, request(g, "p1", "exorcist", { target: pick(g, "p0") })));
  open(chosen);
  expect(game().players.p2!.alive).toBe(false);
  expect(mine(game(), "p2")).toHaveLength(0);
  expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
  expect(screen.getByText("The Pukka did not wake.")).toBeInTheDocument();
  expect(screen.getByText("Player 2 dies from last night's poison.")).toBeInTheDocument();
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => store.getState().undo());
  expect(game().players.p2!.alive).toBe(true);
  expect(mine(game(), "p2")).toHaveLength(1);
  // the undone step is actionable again and is not resolved a second time on its own
  expect(store.getState().undoStack).toHaveLength(0);
});

it("Exorcised with nobody pending: the card says the Pukka does not wake (Not waking), and nothing changes", () => {
  const g = { ...proofGame(ROLES, "night", 2), nightProgress: {} } as StorytellerLobbyRecord;
  const chosen = planned(plan(g, request(g, "p1", "exorcist", { target: pick(g, "p0") })));
  open(chosen);
  expect(screen.getByText("Not waking")).toBeInTheDocument();
  expect(Object.values(game().players).every((p) => p.alive)).toBe(true);
  expect(store.getState().undoStack).toHaveLength(0);
});
