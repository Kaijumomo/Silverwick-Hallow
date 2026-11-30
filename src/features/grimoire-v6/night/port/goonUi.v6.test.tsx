// BM-4c -- "Wake the Goon": its own Night step right after the player whose choice turned the Goon, only when the alignment really changed.
// One row with the existing YOU ARE GOOD / EVIL token; showing it completes the step in the same tap, in one Undo.
// https://wiki.bloodontheclocktower.com/Goon
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ModernNightPanel } from "@/test/nightTestGuide";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { useV6Ui } from "@/features/grimoire-v6/v6Store";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { participantScopedStepKey } from "@/stores/nightProgress";
import { useTargetPicker } from "@/features/abilities/abilityUi";
import { useInfoShow } from "@/features/grimoire-v6/info/showStore";
import { openInStore, patchPlayer, pick, plan, planned, proofGame, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
// p0 poisoner (evil), p1 goon (good), p2 monk, p3 imp, p4 chef
const ROLES = ["poisoner", "goon", "monk", "imp", "chef"];
const wakeKey = (g: StorytellerLobbyRecord) => participantScopedStepKey("goonWake", g.players.p1!.participantId!);
const afterPick = (chooser = "p0", actorRole = "poisoner") => {
  const g = proofGame(ROLES);
  return planned(plan(g, request(g, chooser, actorRole, { target: pick(g, "p1") }, { withStep: true, completeStep: true })));
};
function show(g: StorytellerLobbyRecord) {
  openInStore(g);
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: wakeKey(g) });
  return render(<StrictMode><Guide /></StrictMode>);
}
const row = () => screen.getByRole("group", { name: "Wake Player 1" });

beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, terminalClose: null, undoStack: [] }); useSessionRuntime.setState({ backend: null, status: "idle" }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); useV6Ui.getState().set({ picker: null }); useInfoShow.getState().clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("one Wake row for the Goon with ONE token, the new alignment; no Done button", () => {
  show(afterPick());
  expect(within(row()).getByRole("button", { name: "Wake Player 1: You Are Evil" })).toBeInTheDocument();
  expect(row()).toHaveClass("is-single");
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  expect(screen.queryByText("Completed")).toBeNull();
});

it("showing the token opens the player-safe reveal and completes the step in the same tap, in one Undo", () => {
  show(afterPick());
  fireEvent.click(screen.getByRole("button", { name: "Wake Player 1: You Are Evil" }));
  expect(useV6Ui.getState().show).toBeTruthy();
  expect(game().nightProgress[`2:${wakeKey(game())}`]?.status).toBe("done");
  expect(screen.getByText("Completed")).toBeInTheDocument();
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => { store.getState().undo(); });
  expect(game().nightProgress[`2:${wakeKey(game())}`]?.status).toBeUndefined();
});

it("a Goon turned good is woken with YOU ARE GOOD", () => {
  const g = patchPlayer(proofGame(ROLES), "p1", { actualAlignment: "evil" });
  show(planned(plan(g, request(g, "p2", "monk", { target: pick(g, "p1") }, { withStep: true, completeStep: true }))));
  expect(screen.getByRole("button", { name: "Wake Player 1: You Are Good" })).toBeInTheDocument();
});

it("nothing in Privacy Mode", () => {
  usePrivacyStore.setState({ enabled: true });
  show(afterPick());
  expect(screen.queryByRole("group", { name: "Wake Player 1" })).toBeNull();
});
