// BM-3c -- the Grandmother's first-night step on the existing Night card: one Wake row with the Grandchild's TRUE character token and their name;
// showing it completes the step at once (PO decision 2 A: no Done button), in one Undo. https://wiki.bloodontheclocktower.com/Grandmother
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ModernNightPanel } from "@/test/nightTestGuide";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { useV6Ui } from "@/features/grimoire-v6/v6Store";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { participantStepKey } from "@/stores/nightProgress";
import { useTargetPicker } from "@/features/abilities/abilityUi";
import { infoContextCurrent } from "@/features/info/infoCommands";
import { useInfoShow } from "@/features/grimoire-v6/info/showStore";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { grandchildIntents } from "@/stores/grandchildPair";
import { openInStore, patchPlayer, proofGame, proofRegistry, proofScript } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
// p0 grandmother, p1 imp, p2 chef (the Grandchild), p3 empath, p4 saint
const ROLES = ["grandmother", "imp", "chef", "empath", "saint"];
const stepKey = (g: StorytellerLobbyRecord) => participantStepKey(g.players.p0!.participantId!, "grandmother");
const prepared = (g: StorytellerLobbyRecord) => { let next = g; for (const id of g.seatOrder) next = patchPlayer(next, id, { packetEpoch: `epoch-${id}` }); return next; };
function grandchild(g: StorytellerLobbyRecord, id = "p2"): StorytellerLobbyRecord {
  const built = grandchildIntents(g, { playerId: "p0", participantId: g.players.p0!.participantId! }, { playerId: id, participantId: g.players[id]!.participantId! }, (role) => proofRegistry.get(role)?.type);
  if (!built.ok) throw new Error(built.message);
  const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => `h-${id}`, effectId: () => `fx-${id}` });
  if (!result.ok || !result.changed) throw new Error("not a changing plan");
  return applyEffectPlan(g, result.plan);
}
const start = () => grandchild(prepared(proofGame(ROLES, "night", 1)));
function show(g = start()) {
  openInStore(g);
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: stepKey(g) });
  return render(<StrictMode><Guide /></StrictMode>);
}
const token = () => screen.getByRole("button", { name: "Wake Player 0: Grandchild: Player 2" });

beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, terminalClose: null, undoStack: [] }); useSessionRuntime.setState({ backend: null, status: "idle" }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); useV6Ui.getState().set({ picker: null }); useInfoShow.getState().clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("one Wake row for the Grandmother with the Grandchild's name and TRUE character token, and no Done button", () => {
  show();
  const row = screen.getByRole("group", { name: "Wake Player 0" });
  expect(within(row).getByText("Grandchild: Player 2")).toBeInTheDocument();
  expect(within(row).getByText("Chef")).toBeInTheDocument();
  expect(row).toHaveClass("is-single");
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  expect(screen.queryByText("Completed")).toBeNull();
});

it("showing the token opens the player-safe reveal and completes the step in the same tap, in one Undo", () => {
  show();
  fireEvent.click(token());
  expect(useV6Ui.getState().show).toMatchObject({ kind: "char", roleId: "chef" });
  expect(game().nightProgress[`1:${stepKey(game())}`]?.status).toBe("done");
  // Browser-check fix: the reveal still matches the committed game (not "Information changed").
  expect(infoContextCurrent(useInfoShow.getState().current!.context)).toBe(true);
  expect(screen.getByText("Completed")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  expect(store.getState().undoStack).toHaveLength(1);
  act(() => { store.getState().undo(); });
  expect(game().nightProgress[`1:${stepKey(game())}`]?.status).toBeUndefined();
});

it("showing it again after completion shows the reveal again and records nothing more", () => {
  show();
  fireEvent.click(token());
  act(() => { useV6Ui.getState().set({ show: null }); });
  fireEvent.click(token());
  expect(useV6Ui.getState().show).toMatchObject({ kind: "char", roleId: "chef" });
  expect(store.getState().undoStack).toHaveLength(1);
});

it("the Grandmother is shown the Grandchild's TRUE character: a Drunk shown as the Chef is the Drunk", () => {
  show(grandchild(patchPlayer(prepared(proofGame(ROLES, "night", 1)), "p2", { actualRole: "drunk", shownRole: "chef" })));
  expect(within(screen.getByRole("group", { name: "Wake Player 0" })).getByText("Drunk")).toBeInTheDocument();
});

it("a deceived Grandmother (a Drunk who believes it) has no Grandchild row: the Storyteller shows any good character by hand", () => {
  const g = patchPlayer(prepared(proofGame(["drunk", "imp", "chef", "empath", "saint"], "night", 1)), "p0", { shownRole: "grandmother" });
  show(g);
  expect(screen.queryByRole("group", { name: /^Wake / })).toBeNull();
  // Review fix: the step can still be closed, in one Undo.
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(game().nightProgress[`1:${stepKey(game())}`]?.status).toBe("done");
  expect(store.getState().undoStack).toHaveLength(1);
});

it("no Grandchild marked (never chosen): the card says so and offers no reveal", () => {
  show(prepared(proofGame(ROLES, "night", 1)));
  expect(screen.getByText(/No player is marked as the Grandchild/)).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /^Wake / })).toBeNull();
});

it("Privacy Mode hides the card and the reveal on it", () => {
  show();
  expect(screen.getByRole("group", { name: "Wake Player 0" })).toBeInTheDocument();
  act(() => { usePrivacyStore.setState({ enabled: true }); });
  const after = document.body.textContent ?? "";
  for (const word of ["Wake Player 0", "Grandchild: Player 2", "Chef"]) expect(after, word).not.toContain(word);
});
