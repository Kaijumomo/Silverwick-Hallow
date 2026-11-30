// BM-4a -- the Courtier's Night step in the existing Night panel, in the Philosopher's language: "Not Tonight" closes tonight's step and
// uses nothing; "Choose Character" opens the board's character picker on every character of the script, and the pick commits at once
// (one Undo, no confirm tap). https://wiki.bloodontheclocktower.com/Courtier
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
import { impair, openInStore, proofGame, proofScript } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const game = () => store.getState().game!;
function Guide() { const g = store(s => s.game)!; return <ModernNightPanel game={g} script={proofScript} visible onClose={() => {}} />; }
// p0 courtier, p1 chef, p2 imp, p3 monk, p4 saint
const ROLES = ["courtier", "chef", "imp", "monk", "saint"];
const stepKey = (g: StorytellerLobbyRecord) => participantStepKey(g.players.p0!.participantId!, "courtier");
function show(g = proofGame(ROLES)) {
  openInStore(g);
  useShellStore.getState().setNightCursor({ day: g.day, stepKey: stepKey(g) });
  return render(<StrictMode><Guide /></StrictMode>);
}
const choice = () => screen.getByRole("group", { name: "The Courtier's choice" });
const picker = () => useV6Ui.getState().picker;
const onPickOf = () => { const open = picker(); return open?.mode === "show" ? open.onPick : undefined; };
const pickCharacter = (roleId: string) => { let refusal: string | undefined; act(() => { refusal = onPickOf()?.(roleId) ?? undefined; }); return refusal; };

beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, terminalClose: null, undoStack: [] }); useSessionRuntime.setState({ backend: null, status: "idle" }); useShellStore.getState().setNightCursor(null); useV6Ui.getState().set({ picker: null }); usePrivacyStore.setState({ enabled: false }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("the card offers Not Tonight and Choose Character (the Philosopher's card, a wider list)", () => {
  show();
  expect(within(choice()).getByRole("button", { name: "Not Tonight" })).toHaveClass("gv-choice-pill");
  expect(within(choice()).getByRole("button", { name: "Choose Character" })).toHaveClass("gv-choice-confirm");
});

it("Not Tonight closes tonight's step and uses nothing (the Courtier wakes again)", () => {
  show();
  fireEvent.click(within(choice()).getByRole("button", { name: "Not Tonight" }));
  expect(game().nightProgress[`2:${stepKey(game())}`]?.status).toBe("done");
  expect(game().players.p0!.abilityUsed).toBe(false);
  expect(store.getState().undoStack).toHaveLength(1);
});

it("Choose Character opens the board's picker on every type; the pick commits at once, in one Undo, and the card says who is drunk", () => {
  show();
  fireEvent.click(within(choice()).getByRole("button", { name: "Choose Character" }));
  const open = picker();
  expect(open).toMatchObject({ mode: "show", tokensOnly: true, title: "Choose a character", kicker: "The Courtier · any character on the script" });
  expect(open && open.mode === "show" ? open.types : "none").toBeUndefined();
  expect(pickCharacter("chef")).toBeUndefined();
  expect(picker()).toBeNull();
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(game().players.p1!.effects.find((e) => e.sourceCharacter === "courtier")).toMatchObject({ type: "drunk", lifetime: { kind: "days", count: 3 } });
  expect(game().nightProgress[`2:${stepKey(game())}`]?.status).toBe("done");
  expect(store.getState().undoStack).toHaveLength(1);
  const slots = document.querySelector(".gv-choice-slots") as HTMLElement;
  expect(within(slots).getByText("Chef")).toBeInTheDocument();
  expect(within(slots).getByText("Player 1 is drunk for 3 nights and 3 days")).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "The Courtier's choice" })).toBeNull();
  act(() => { store.getState().undo(); });
  expect(game().players.p0!.abilityUsed).toBe(false);
  expect(within(choice()).getByRole("button", { name: "Choose Character" })).toBeInTheDocument();
});

it("a character not in play: the card says nobody is drunk", () => {
  show();
  fireEvent.click(within(choice()).getByRole("button", { name: "Choose Character" }));
  expect(pickCharacter("sage")).toBeUndefined();
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(screen.getByText("The ability is used. Nobody is drunk.")).toBeInTheDocument();
});

it("a Traveller is refused inside the picker and nothing changes", () => {
  show();
  fireEvent.click(within(choice()).getByRole("button", { name: "Choose Character" }));
  const before = game();
  expect(pickCharacter("scapegoat")).toBe("Choose a character of this script.");
  expect(game()).toBe(before);
  expect(picker()).not.toBeNull();
});

it("a drunk or poisoned Courtier: the card says the choice makes nobody drunk, and the pick only uses the ability", () => {
  show(impair(proofGame(ROLES), "p0", "poisoned"));
  expect(screen.getByText("Player 0 is drunk or poisoned: a choice uses the ability and nobody becomes drunk.")).toBeInTheDocument();
  fireEvent.click(within(choice()).getByRole("button", { name: "Choose Character" }));
  expect(pickCharacter("chef")).toBeUndefined();
  expect(game().players.p0!.abilityUsed).toBe(true);
  expect(game().players.p1!.effects).toHaveLength(0);
});

it("Privacy Mode hides the card, and a pick made while it is on is refused", () => {
  show();
  fireEvent.click(within(choice()).getByRole("button", { name: "Choose Character" }));
  const onPick = onPickOf()!;
  act(() => { usePrivacyStore.setState({ enabled: true }); });
  expect(screen.queryByRole("group", { name: "The Courtier's choice" })).toBeNull();
  let refusal: string | undefined | void;
  act(() => { refusal = onPick("chef"); });
  expect(refusal).toBe("The game changed. Close this and choose again.");
  expect(game().players.p0!.abilityUsed).toBe(false);
});
