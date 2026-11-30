// BM-3b: the Gossip's Day row (PO decision 5 A): optional, True / False pills, one answer per Day, then the done pill; Undo brings the pills back.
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
import { impair, patchPlayer, proofGame, proofScript } from "@/test/proofFixtures";
import { GOSSIP_FALSE_STATEMENT, GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { gossipStatement } from "@/abilities/characters/gossip";
import { StorytellerGamePersistedSchema } from "@/stores/schemas";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 gossip, p1 imp, p2 chef, p3 artist, p4 saint
const ROLES = ["gossip", "imp", "chef", "artist", "saint"];
const game = () => store.getState().game!;
const badge = () => screen.queryByLabelText("A Day action is waiting");
function open(g: StorytellerLobbyRecord) {
  store.setState({ game: g, lobby: null, undoStack: [], localSeq: 0, customScripts: { [proofScript.id]: proofScript } });
  render(<VotingProvider><GrimoireV6Screen /></VotingProvider>);
}
const openDay = () => { fireEvent.click(screen.getByRole("button", { name: /^Day$/i })); expect(screen.getByText("No one is on the block")).toBeInTheDocument(); };
const reopen = () => { cleanup(); useV6Ui.getState().reset(); };
const answers = () => screen.queryByRole("group", { name: "Gossip, Player 0: was the statement true?" });
const tap = (label: string) => fireEvent.click(within(answers()!).getByRole("button", { name: label }));
const done = () => document.querySelector('[data-day-visit="done"]');
const facts = () => game().gameRuleFacts.map((fact) => fact.type);

beforeEach(() => {
  vi.useFakeTimers();
  useSessionRuntime.setState({ backend: null });
  useShellStore.getState().reset();
  useV6Ui.getState().reset();
  usePrivacyStore.setState({ enabled: false });
  useTargetPicker.getState().cancel();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("a living Gossip: a row with True and False pills, optional (no Day '!')", () => {
  open(proofGame(ROLES, "day", 2));
  expect(badge()).toBeNull();
  openDay();
  expect(screen.getByText(`${game().players.p0!.name} may make a public statement`)).toBeInTheDocument();
  expect(within(answers()!).getAllByRole("button").map((b) => b.textContent)).toEqual(["True", "False"]);
  expect(done()).toBeNull();
  expect(badge()).toBeNull();
});

it("True records the Gossip's fact (this Gossip as its source), then the done pill; one Undo restores the pills", () => {
  open(proofGame(ROLES, "day", 2));
  openDay();
  tap("True");
  expect(facts()).toEqual([GOSSIP_TRUE_STATEMENT]);
  expect(gossipStatement(game(), game().players.p0!.participantId!)).toBe("true");
  expect(game().gameRuleFacts[0]!.provenance).toMatchObject({ sourceCharacter: "gossip", sourceParticipant: { playerId: "p0" } });
  expect(game().players.p0!.reminders).toEqual([]);
  expect(game().players.p0!.alive).toBe(true);
  expect(answers()).toBeNull();
  expect(done()).toHaveTextContent("True");
  expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
  expect(badge()).toBeNull();
  act(() => { store.getState().undo(); });
  expect(facts()).toEqual([]);
  expect(answers()).not.toBeNull();
});

it("False records only the false fact: the done pill shows, nobody dies, and the Night reads no true statement", () => {
  open(proofGame(ROLES, "day", 2));
  openDay();
  tap("False");
  expect(facts()).toEqual([GOSSIP_FALSE_STATEMENT]);
  expect(gossipStatement(game(), game().players.p0!.participantId!)).toBe("false");
  expect(done()).toHaveTextContent("False");
  expect(Object.values(game().players).every((player) => player.alive)).toBe(true);
});

it("one answer per Day: there is no second tap once answered", () => {
  open(proofGame(ROLES, "day", 2));
  openDay();
  tap("True");
  expect(screen.queryByRole("button", { name: "False" })).toBeNull();
  expect(facts()).toEqual([GOSSIP_TRUE_STATEMENT]);
});

it("a drunk or poisoned real Gossip keeps the row (the statement stands; only tonight's state matters)", () => {
  open(impair(proofGame(ROLES, "day", 2), "p0", "poisoned"));
  openDay();
  tap("True");
  expect(facts()).toEqual([GOSSIP_TRUE_STATEMENT]);
});

it("no row for a Drunk shown the Gossip, a dead Gossip, at night, in Privacy Mode, or with two living Gossips", () => {
  for (const g of [patchPlayer(proofGame(ROLES, "day", 2), "p0", { actualRole: "drunk", shownRole: "gossip" }), patchPlayer(proofGame(ROLES, "day", 2), "p0", { alive: false }),
    proofGame(["gossip", "imp", "chef", "gossip", "saint"], "day", 2)]) {
    open(g);
    openDay();
    expect(answers()).toBeNull();
    expect(done()).toBeNull();
    reopen();
  }
  open(proofGame(ROLES, "night", 2));
  expect(answers()).toBeNull();
  reopen();
  open(proofGame(ROLES, "day", 2));
  openDay();
  act(() => { usePrivacyStore.setState({ enabled: true }); });
  expect(answers()).toBeNull();
});
