// BM-3 follow-up -- a Pit-Hag made a Demon, and its attack (held on the Demon's card as "Does X die?") kills the Grandmother's Grandchild: the
// Grandmother dies too, in the same Undo. The Pit-Hag's own Kill pill is no Demon kill and never links. https://wiki.bloodontheclocktower.com/Grandmother
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ModernNightPanel } from "@/test/nightTestGuide";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { useV6Ui } from "@/features/grimoire-v6/v6Store";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { participantStepKey } from "@/stores/nightProgress";
import { pickSeatIfPicking, useTargetPicker } from "@/features/abilities/abilityUi";
import { useInfoShow } from "@/features/grimoire-v6/info/showStore";
import { grandchildIntents } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { bind, openInStore, patchPlayer, proofGame, proofRegistry, proofScript } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
// p0 pithag, p1 imp (made the Vortox), p2 grandmother, p3 chef (the Grandchild), p4 empath, p5 monk
const ROLES = ["pithag", "imp", "grandmother", "chef", "empath", "monk"];
const tap = (id: string) => act(() => { pickSeatIfPicking(game(), id); });
const alive = (id: string) => game().players[id]!.alive;
const pickCharacter = (roleId: string) => { act(() => { const open = useV6Ui.getState().picker; if (open?.mode === "show") open.onPick?.(roleId); }); };
const pill = (name: string) => screen.getByRole("button", { name });

function table(over: (g: StorytellerLobbyRecord) => StorytellerLobbyRecord = (g) => g): StorytellerLobbyRecord {
  let g = proofGame(ROLES, "night", 2);
  for (const id of g.seatOrder) g = patchPlayer(g, id, { packetEpoch: `epoch-${id}` });
  const built = grandchildIntents(g, bind(g, "p2"), bind(g, "p3"), (roleId) => proofRegistry.get(roleId)?.type);
  if (!built.ok) throw new Error(built.message);
  const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => "h-gc", effectId: () => "fx-gc" });
  if (!result.ok || !result.changed) throw new Error("not a changing plan");
  return over(applyEffectPlan(g, result.plan));
}
function startOnVortoxNight(g: StorytellerLobbyRecord) {
  openInStore(g);
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: participantStepKey(g.players.p0!.participantId!, "pithag") });
  render(<StrictMode><Guide /></StrictMode>);
  tap("p1"); pickCharacter("vortox");
}
const toDemon = () => act(() => { useShellStore.getState().setNightCursor({ day: 2, stepKey: participantStepKey(game().players.p1!.participantId!, "vortox") }); });

beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, terminalClose: null, undoStack: [] }); useSessionRuntime.setState({ backend: null, status: "idle" }); useShellStore.getState().reset(); usePrivacyStore.setState({ enabled: false }); useTargetPicker.getState().cancel(); useV6Ui.getState().set({ picker: null }); useInfoShow.getState().clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("They Die on the Grandchild: the Grandmother dies too (her own DEAD token), one Undo restores both", () => {
  startOnVortoxNight(table());
  toDemon();
  tap("p3");
  const undoBefore = store.getState().undoStack.length;
  fireEvent.click(screen.getByRole("button", { name: "They Die" }));
  expect(alive("p3")).toBe(false);
  expect(alive("p2")).toBe(false);
  expect(game().players.p2!.reminders.filter((r) => r.label === "Dead").map((r) => r.sourceCharacter)).toEqual(["grandmother"]);
  expect(store.getState().undoStack).toHaveLength(undoBefore + 1);
  act(() => { store.getState().undo(); });
  expect(alive("p3")).toBe(true);
  expect(alive("p2")).toBe(true);
});

it("They Survive: nobody dies, the Grandmother included", () => {
  startOnVortoxNight(table());
  toDemon();
  tap("p3");
  fireEvent.click(screen.getByRole("button", { name: "They Survive" }));
  expect(alive("p3")).toBe(true);
  expect(alive("p2")).toBe(true);
});

it("a Grandmother whose ability does not work (poisoned) does not die with the Grandchild", () => {
  const poisoned = table((g) => patchPlayer(g, "p2", { effects: [...g.players.p2!.effects,
    { id: "fx-poison", type: "poisoned", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 2 } } as never] }));
  startOnVortoxNight(poisoned);
  toDemon();
  tap("p3");
  fireEvent.click(screen.getByRole("button", { name: "They Die" }));
  expect(alive("p3")).toBe(false);
  expect(alive("p2")).toBe(true);
  // Known to be impaired, so nothing was left undecided: no "record it by hand" notice.
  expect(screen.queryByText(/linked death was not recorded/)).toBeNull();
});

it("a player who is not the Grandchild dies alone", () => {
  startOnVortoxNight(table());
  toDemon();
  tap("p4");
  fireEvent.click(screen.getByRole("button", { name: "They Die" }));
  expect(alive("p4")).toBe(false);
  expect(alive("p2")).toBe(true);
});

it("the Pit-Hag's own Kill pill on the Grandchild is no Demon kill: the Grandmother lives", () => {
  startOnVortoxNight(table());
  fireEvent.click(pill("Kill"));
  tap("p3");
  expect(alive("p3")).toBe(false);
  expect(alive("p2")).toBe(true);
});
