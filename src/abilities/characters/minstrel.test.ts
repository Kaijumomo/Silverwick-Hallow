// BM-4b -- Minstrel: "When a Minion dies by execution, all other players (except Travellers) are drunk until dusk tomorrow."
// https://wiki.bloodontheclocktower.com/Minstrel -- the real store, the real Life command and the Rules Query.
import { beforeEach, describe, expect, it } from "vitest";
import { bind, impair, openInStore, patchPlayer, proofGame, proofQuery, proofRegistry, proofScript } from "@/test/proofFixtures";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { MINSTREL_EVERYONE_DRUNK, MINSTREL_NOT_TRIGGERED, gameRuleFactDefinition } from "@/stores/gameRuleFactRegistry";
import { gameRuleFactActive, storedGameRuleFact } from "@/stores/gameRuleFacts";
import { minstrelQuestion } from "@/stores/minstrelDrunk";
import { ruleFactForReminder } from "@/stores/reminderRuleFacts";
import { interactionCoverageEligibility } from "@/abilities/automationEligibility";
import { placeReminder, playerMarks } from "@/features/grimoire-v6/board/marks";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 minstrel, p1 poisoner (Minion), p2 imp, p3 chef, p4 saint, p5 recluse, p6 monk, p7 baron (a second Minion)
const ROLES = ["minstrel", "poisoner", "imp", "chef", "saint", "recluse", "monk", "baron"];
const game = () => store.getState().game!;
const day = (roles = ROLES, d = 2) => proofGame(roles, "day", d);
const execute = (id: string, outcome: "died" | "survived" = "died") => store.getState().resolveLife({ intents: [{ kind: "execution", playerId: id, outcome }] });
const fact = () => storedGameRuleFact(game(), MINSTREL_EVERYONE_DRUNK);
const works = (id: string, g = game()) => proofQuery(g).abilityFunctions(bind(g, id));
const drunk = (id: string, g = game()) => proofQuery(g).minstrelDrunk(bind(g, id));
const advance = () => { expect(store.getState().advancePhase().ok).toBe(true); return game(); };
const query = (g = game()) => minstrelQuestion(g, { script: proofScript, registry: proofRegistry });
const env = (g: StorytellerLobbyRecord) => ({ game: g, script: proofScript, registry: proofRegistry, query: proofQuery(g) });

beforeEach(() => store.setState({ game: null, undoStack: [], localSeq: 0 }));

describe("Minstrel -- the trigger", () => {
  it("a Minion dies by execution: one fact in the same commit; every other player but the Minstrel is drunk (nothing written on any player)", () => {
    openInStore(day());
    expect(execute("p1").ok).toBe(true);
    expect(fact()).toMatchObject({ type: MINSTREL_EVERYONE_DRUNK, recordedAt: { phase: "day", day: 2 }, expiresAt: { phase: "night", day: 4 },
      provenance: { sourceCharacter: "minstrel" } });
    for (const id of ["p1", "p2", "p3", "p4", "p5", "p6", "p7"]) {
      expect(drunk(id)).toEqual({ known: true, value: true });
      expect(works(id)).toEqual({ known: true, value: false });
      expect(game().players[id]!.effects).toHaveLength(0);
    }
    // The Minstrel is not made drunk by its own ability.
    expect(drunk("p0")).toEqual({ known: true, value: false });
    expect(works("p0")).toEqual({ known: true, value: true });
    expect(store.getState().undoStack).toHaveLength(1);
    store.getState().undo();
    expect(fact()).toBeUndefined();
    expect(works("p3")).toEqual({ known: true, value: true });
  });

  it("Travellers are never drunk by it; the Minstrel's own seat and a Traveller stay sober", () => {
    const g = patchPlayer(day(), "p6", { isTraveler: true, actualRole: "scapegoat", shownRole: "scapegoat", actualAlignment: "good" });
    openInStore(g);
    expect(execute("p1").ok).toBe(true);
    expect(drunk("p6")).toEqual({ known: true, value: false });
    expect(drunk("p3")).toEqual({ known: true, value: true });
  });

  it.each([["a Demon", "p2"], ["a Townsfolk", "p3"], ["an Outsider", "p4"]])("%s executed and dying does not trigger it", (_label, id) => {
    openInStore(day());
    expect(execute(id).ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it("a Minion executed who does NOT die (the Storyteller's survived) does not trigger it", () => {
    openInStore(day());
    expect(execute("p1", "survived").ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it("an already dead Minion executed again does not trigger it", () => {
    openInStore(patchPlayer(day(), "p1", { alive: false }));
    execute("p1", "died");
    expect(fact()).toBeUndefined();
  });

  it("a Minion who died at night does not trigger it (no execution)", () => {
    openInStore(proofGame(ROLES, "night", 2));
    expect(store.getState().resolveLife({ intents: [{ kind: "death", playerId: "p1" }] }).ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it.each(["poisoned", "drunk"])("a %s Minstrel does not trigger it", (type) => {
    openInStore(impair(day(), "p0", type));
    expect(execute("p1").ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it("a dead Minstrel does not trigger it; without a Minstrel nothing changes", () => {
    openInStore(patchPlayer(day(), "p0", { alive: false }));
    expect(execute("p1").ok).toBe(true);
    expect(fact()).toBeUndefined();
    openInStore(day(["chef", "poisoner", "imp", "saint"]));
    expect(execute("p1").ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it("a Drunk who only believes they are the Minstrel is no Minstrel", () => {
    openInStore(patchPlayer(day(), "p0", { actualRole: "drunk", shownRole: "minstrel" }));
    expect(execute("p1").ok).toBe(true);
    expect(fact()).toBeUndefined();
  });
});

describe("Minstrel -- until dusk tomorrow", () => {
  it("recorded on Day 2: drunk through Night 3 and Day 3, sober on entering Night 4 (the fact is gone, NO fact lingers)", () => {
    openInStore(day());
    execute("p1");
    expect(works("p3")).toEqual({ known: true, value: false });
    advance(); expect(game()).toMatchObject({ phase: "night", day: 3 }); expect(works("p3")).toEqual({ known: true, value: false });
    advance(); expect(game()).toMatchObject({ phase: "day", day: 3 }); expect(works("p3")).toEqual({ known: true, value: false });
    advance(); expect(game()).toMatchObject({ phase: "night", day: 4 });
    expect(fact()).toBeUndefined();
    expect(works("p3")).toEqual({ known: true, value: true });
    store.getState().undo();
    expect(fact()).toBeDefined();
  });

  it("a second Minion executed the next Day renews it until dusk after that", () => {
    openInStore(day());
    execute("p1"); advance(); advance();
    expect(execute("p7").ok).toBe(true);
    expect(fact()).toMatchObject({ recordedAt: { phase: "day", day: 3 }, expiresAt: { phase: "night", day: 5 } });
    advance(); advance(); expect(game()).toMatchObject({ phase: "day", day: 4 });
    expect(works("p3")).toEqual({ known: true, value: false });
    advance(); expect(game()).toMatchObject({ phase: "night", day: 5 });
    expect(works("p3")).toEqual({ known: true, value: true });
  });

  it("the Minstrel dying, becoming drunk or poisoned, or changing character ends it for everyone at once", () => {
    openInStore(day());
    execute("p1");
    const g = game();
    expect(works("p3", patchPlayer(g, "p0", { alive: false }))).toEqual({ known: true, value: true });
    expect(works("p3", impair(g, "p0", "poisoned"))).toEqual({ known: true, value: true });
    expect(works("p3", impair(g, "p0", "drunk"))).toEqual({ known: true, value: true });
    expect(works("p3", patchPlayer(g, "p0", { actualRole: "saint", shownRole: "saint" }))).toEqual({ known: true, value: true });
    // and it is back when the Minstrel recovers
    expect(works("p3", g)).toEqual({ known: true, value: false });
  });

  it("another drunkenness is tracked independently: the Minstrel's ending does not make a poisoned player sober", () => {
    openInStore(day());
    execute("p1");
    const poisoned = impair(game(), "p3", "poisoned");
    expect(works("p3", patchPlayer(poisoned, "p0", { alive: false }))).toEqual({ known: true, value: false });
  });

  it("two Minstrels depend on each other: that is the Storyteller's call", () => {
    openInStore(day(["minstrel", "poisoner", "imp", "minstrel"]));
    execute("p1");
    expect(drunk("p0").known).toBe(false);
  });
});

describe("Minstrel -- a Recluse or Spy executed (PO decision Q5 A)", () => {
  it("nothing is recorded by itself; the Day card asks one Yes / No", () => {
    openInStore(day());
    expect(execute("p5").ok).toBe(true);
    expect(fact()).toBeUndefined();
    expect(query()).toMatchObject({ executed: { id: "p5" } });
  });
  it("Yes records EVERYONE IS DRUNK, tied to the execution (one Undo); the question goes away", () => {
    openInStore(day());
    execute("p5");
    const event = game().lifeEventWindow.events.at(-1)!;
    expect(store.getState().resolveGameRuleFacts({ intents: [{ kind: "apply", type: MINSTREL_EVERYONE_DRUNK }], resolutionId: event.id }).ok).toBe(true);
    expect(fact()).toMatchObject({ resolutionId: event.id });
    expect(works("p3")).toEqual({ known: true, value: false });
    expect(query()).toBeNull();
  });
  it("No records only that it was answered: nobody is drunk, the question goes away", () => {
    openInStore(day());
    execute("p5");
    expect(store.getState().resolveGameRuleFacts({ intents: [{ kind: "apply", type: MINSTREL_NOT_TRIGGERED }] }).ok).toBe(true);
    expect(works("p3")).toEqual({ known: true, value: true });
    expect(query()).toBeNull();
    expect(gameRuleFactActive(game(), MINSTREL_NOT_TRIGGERED)).toBe(true);
  });
  it("no question without a Minstrel, with a drunk Minstrel, or for an ordinary character", () => {
    openInStore(day(["chef", "recluse", "imp", "saint"])); execute("p1"); expect(query()).toBeNull();
    openInStore(impair(day(), "p0", "poisoned")); execute("p5"); expect(query()).toBeNull();
    openInStore(day()); execute("p3"); expect(query()).toBeNull();
  });
  it("a Minstrel whose sobriety is not recorded is asked too", () => {
    openInStore(day());
    // A Sober & healthy marker on the Minstrel makes its functioning the Storyteller's call.
    const g = patchPlayer(day(), "p0", { effects: [{ id: "fx-sh", type: "soberHealthy", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "day", day: 2 } } as StorytellerLobbyRecord["players"][string]["effects"][number]] });
    openInStore(g);
    execute("p1");
    expect(fact()).toBeUndefined();
    expect(query()).toMatchObject({ executed: { id: "p1" } });
  });
});

describe("Minstrel -- by hand and corrections", () => {
  it("placing the official EVERYONE IS DRUNK token records the fact (Day only); the registry says what it is", () => {
    expect(ruleFactForReminder("minstrel", "Everyone Is Drunk")).toBe(MINSTREL_EVERYONE_DRUNK);
    expect(gameRuleFactDefinition(MINSTREL_EVERYONE_DRUNK)).toMatchObject({ applicablePhases: ["day"], expiry: "duskTomorrow" });
    openInStore(day());
    const place = { intents: [{ kind: "place" as const, target: bind(game(), "p0"), reminder: { label: "Everyone Is Drunk", sourceCharacter: "minstrel" } }] };
    expect(store.getState().resolveRuleReminder({ notation: place, facts: { intents: [{ kind: "apply", type: MINSTREL_EVERYONE_DRUNK }] } }).ok).toBe(true);
    expect(works("p3")).toEqual({ known: true, value: false });
    expect(game().players.p0!.reminders).toHaveLength(1);
    // the derived token is not drawn a second time
    expect(playerMarks(env(game()), game().players.p0!).filter((m) => m.key === "derived:minstrel-everyone-drunk")).toHaveLength(0);
  });
  it("at night the Storyteller's fact is refused with a plain message", () => {
    openInStore(proofGame(ROLES, "night", 2));
    expect(store.getState().resolveGameRuleFacts({ intents: [{ kind: "apply", type: MINSTREL_EVERYONE_DRUNK }] })).toMatchObject({ ok: false });
  });
  it("the official token is drawn from the fact on the living Minstrel's seat, derived, and cannot be removed by hand", () => {
    openInStore(day());
    execute("p1");
    const marks = playerMarks(env(game()), game().players.p0!).filter((m) => m.key === "derived:minstrel-everyone-drunk");
    expect(marks).toHaveLength(1);
    expect(marks[0]!.removal).toMatchObject({ type: "derived" });
    for (const id of ["p3", "p1"]) expect(playerMarks(env(game()), game().players[id]!).filter((m) => m.key === "derived:minstrel-everyone-drunk")).toHaveLength(0);
    // a dead Minstrel draws nothing
    const dead = patchPlayer(game(), "p0", { alive: false });
    expect(playerMarks(env(dead), dead.players.p0!).filter((m) => m.key === "derived:minstrel-everyone-drunk")).toHaveLength(0);
  });
  it("retracting the execution takes the fact away with it (a correction); an hand-recorded fact is left alone", () => {
    openInStore(day());
    execute("p1");
    const event = game().lifeEventWindow.events.at(-1)!;
    expect(store.getState().resolveLife({ intents: [{ kind: "retractEvent", eventId: event.id }] }).ok).toBe(true);
    expect(fact()).toBeUndefined();
    openInStore(day());
    expect(store.getState().resolveGameRuleFacts({ intents: [{ kind: "apply", type: MINSTREL_EVERYONE_DRUNK }] }).ok).toBe(true);
    execute("p1"); // already current: a no-op renew keeps one record
    expect(game().gameRuleFacts.filter((f) => f.type === MINSTREL_EVERYONE_DRUNK)).toHaveLength(1);
  });
});

describe("Minstrel -- coverage", () => {
  it("a game with a Minstrel stays covered by the reviewed list", () => {
    expect(interactionCoverageEligibility(proofQuery(day()))).toEqual({ kind: "automated" });
  });
  it("retracting a RENEWING execution puts the earlier trigger back as it was, while that one still stands", () => {
    openInStore(day());
    execute("p1");
    const first = fact()!;
    advance(); advance();
    expect(execute("p7").ok).toBe(true);
    expect(fact()).toMatchObject({ recordedAt: { day: 3 }, expiresAt: { phase: "night", day: 5 } });
    const event = game().lifeEventWindow.events.at(-1)!;
    expect(store.getState().resolveLife({ intents: [{ kind: "retractEvent", eventId: event.id }] }).ok).toBe(true);
    expect(fact()).toEqual(first);
    expect(works("p3")).toEqual({ known: true, value: false });
    // and it still ends at the first boundary
    advance(); expect(game()).toMatchObject({ phase: "night", day: 4 });
    expect(fact()).toBeUndefined();
  });

  it("after the earlier fact has expired, retracting the next execution leaves nothing behind", () => {
    openInStore(day());
    execute("p1"); advance(); advance(); advance(); advance();
    expect(game()).toMatchObject({ phase: "day", day: 4 });
    expect(fact()).toBeUndefined();
    expect(execute("p7").ok).toBe(true);
    expect(fact()).toBeDefined();
    const event = game().lifeEventWindow.events.at(-1)!;
    expect(store.getState().resolveLife({ intents: [{ kind: "retractEvent", eventId: event.id }] }).ok).toBe(true);
    expect(fact()).toBeUndefined();
  });

  it("a second EVERYONE IS DRUNK token placed by hand renews the fact; its expiry runs from the new Day", () => {
    openInStore(day());
    execute("p1"); advance(); advance();
    expect(fact()).toMatchObject({ expiresAt: { phase: "night", day: 4 } });
    const minstrel = game().players.p0!;
    const entry = { role: proofRegistry.get("minstrel")!, label: "Everyone Is Drunk" };
    expect(placeReminder("p0", minstrel.participantId, entry)).toEqual({ ok: true });
    expect(fact()).toMatchObject({ recordedAt: { phase: "day", day: 3 }, expiresAt: { phase: "night", day: 5 } });
    expect(game().gameRuleFacts.filter((f) => f.type === MINSTREL_EVERYONE_DRUNK)).toHaveLength(1);
  });

  it("a hand-placed token leaves the board when its fact expires, in the same step", () => {
    openInStore(day());
    const entry = { role: proofRegistry.get("minstrel")!, label: "Everyone Is Drunk" };
    expect(placeReminder("p0", game().players.p0!.participantId, entry)).toEqual({ ok: true });
    expect(game().players.p0!.reminders).toHaveLength(1);
    advance(); advance(); expect(game().players.p0!.reminders).toHaveLength(1);
    advance();
    expect(fact()).toBeUndefined();
    expect(game().players.p0!.reminders).toHaveLength(0);
    store.getState().undo();
    expect(game().players.p0!.reminders).toHaveLength(1);
  });
});
