// BM-4b: the Minstrel's one question on the Day card (PO decision Q5 A): asked only when today's execution killed a Recluse or Spy (who may
// register as a Minion) or the Minstrel's sobriety is not recorded; Yes records EVERYONE IS DRUNK, No only closes the question; one Undo each.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VotingProvider } from "@/features/voting/VotingWorkspace";
import { GrimoireV6Screen } from "../GrimoireV6Screen";
import { useV6Ui } from "../v6Store";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { useShellStore } from "@/stores/shellStore";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useTargetPicker } from "@/features/abilities/abilityUi";
import { useSessionRuntime } from "@/firebase/storytellerSync";
import { proofGame, proofQuery, bind, proofScript } from "@/test/proofFixtures";
import { MINSTREL_EVERYONE_DRUNK, MINSTREL_NOT_TRIGGERED } from "@/stores/gameRuleFactRegistry";
import { StorytellerGamePersistedSchema } from "@/stores/schemas";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 minstrel, p1 poisoner (Minion), p2 imp, p3 chef, p4 recluse
const ROLES = ["minstrel", "poisoner", "imp", "chef", "recluse"];
const game = () => store.getState().game!;
const badge = () => screen.queryByLabelText("A Day action is waiting");
function open(g: StorytellerLobbyRecord) {
  store.setState({ game: g, lobby: null, undoStack: [], localSeq: 0, customScripts: { [proofScript.id]: proofScript } });
  render(<VotingProvider><GrimoireV6Screen /></VotingProvider>);
}
const openDay = () => { fireEvent.click(screen.getByRole("button", { name: /^Day$/i })); expect(screen.getByText("No one is on the block")).toBeInTheDocument(); };
const answers = () => screen.queryByRole("group", { name: "Minstrel: did a Minion die by execution?" });
const tap = (label: string) => fireEvent.click(within(answers()!).getByRole("button", { name: label }));
const facts = () => game().gameRuleFacts.map((fact) => fact.type);
const execute = (id: string) => { act(() => { expect(store.getState().resolveLife({ intents: [{ kind: "execution", playerId: id, outcome: "died" }] }).ok).toBe(true); }); };

beforeEach(() => {
  vi.useFakeTimers();
  useSessionRuntime.setState({ backend: null });
  useShellStore.getState().reset();
  useV6Ui.getState().reset();
  usePrivacyStore.setState({ enabled: false });
  useTargetPicker.getState().cancel();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("a Recluse executed and dead: the Day card asks one Yes / No (optional: no Day '!'); nothing was recorded by itself", () => {
  open(proofGame(ROLES, "day", 2));
  execute("p4");
  expect(facts()).toEqual([]);
  openDay();
  expect(screen.getByText(/^Did a Minion die\? .* may have registered as a Minion\./)).toBeInTheDocument();
  expect(within(answers()!).getAllByRole("button").map((b) => b.textContent)).toEqual(["Yes", "No"]);
  expect(badge()).toBeNull();
});

it("Yes records EVERYONE IS DRUNK tied to the execution; everyone but the Minstrel stops working; the question goes; one Undo brings it back", () => {
  open(proofGame(ROLES, "day", 2));
  execute("p4");
  openDay();
  tap("Yes");
  expect(facts()).toEqual([MINSTREL_EVERYONE_DRUNK]);
  expect(game().gameRuleFacts[0]!.resolutionId).toBe(game().lifeEventWindow.events.at(-1)!.id);
  expect(proofQuery(game()).abilityFunctions(bind(game(), "p3"))).toEqual({ known: true, value: false });
  expect(proofQuery(game()).abilityFunctions(bind(game(), "p0"))).toEqual({ known: true, value: true });
  expect(answers()).toBeNull();
  expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
  act(() => { store.getState().undo(); });
  expect(facts()).toEqual([]);
  expect(answers()).not.toBeNull();
});

it("No records only that it was answered: nobody is drunk and the question goes", () => {
  open(proofGame(ROLES, "day", 2));
  execute("p4");
  openDay();
  tap("No");
  expect(facts()).toEqual([MINSTREL_NOT_TRIGGERED]);
  expect(proofQuery(game()).abilityFunctions(bind(game(), "p3"))).toEqual({ known: true, value: true });
  expect(answers()).toBeNull();
});

it("an ordinary Minion's execution asks nothing: everyone is drunk by itself", () => {
  open(proofGame(ROLES, "day", 2));
  execute("p1");
  expect(facts()).toEqual([MINSTREL_EVERYONE_DRUNK]);
  openDay();
  expect(answers()).toBeNull();
});

it("no question in Privacy Mode", () => {
  open(proofGame(ROLES, "day", 2));
  execute("p4");
  act(() => { usePrivacyStore.setState({ enabled: true }); });
  expect(answers()).toBeNull();
});
