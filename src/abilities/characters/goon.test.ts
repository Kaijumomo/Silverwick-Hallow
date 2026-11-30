// BM-4c -- Goon: "Each night, the 1st player to choose you with their ability is drunk until dusk. You become their alignment."
// https://wiki.bloodontheclocktower.com/Goon -- production semantics, the real coordinator and the real store.
import { beforeEach, describe, expect, it } from "vitest";
import { bind, impair, openInStore, patchPlayer, plan, planned, proofGame, proofQuery, proofRegistry, proofScript, request, pick, yes } from "@/test/proofFixtures";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { participantScopedStepKey } from "@/stores/nightProgress";
import { goonWakesTonight } from "@/stores/goonWake";
import { goonDrunkByHand } from "./goon";
import { COURTIER_CHARACTER } from "./courtier";
import { playerMarks } from "@/features/grimoire-v6/board/marks";
import type { AbilityInputValue } from "@/abilities/semantics";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 poisoner (evil), p1 goon (good Outsider), p2 monk (good), p3 imp (evil), p4 chef, p5 saint. Night 2.
const ROLES = ["poisoner", "goon", "monk", "imp", "chef", "saint"];
const game = () => store.getState().game!;
const goonDrunk = (g: StorytellerLobbyRecord, id: string) => g.players[id]!.effects.filter((e) => e.type === "drunk" && e.sourceCharacter === "goon");
const functions = (g: StorytellerLobbyRecord, id: string) => proofQuery(g).abilityFunctions(bind(g, id));
const poison = (g: StorytellerLobbyRecord, actor: string, target: string) =>
  plan(g, request(g, actor, "poisoner", { target: pick(g, target) }, { withStep: true, completeStep: true }));
const monk = (g: StorytellerLobbyRecord, actor: string, target: string) =>
  plan(g, request(g, actor, "monk", { target: pick(g, target) }, { withStep: true, completeStep: true }));
const alignments = (g: StorytellerLobbyRecord) => g.history.filter((record) => record.category === "alignment");
const env = (g: StorytellerLobbyRecord) => ({ game: g, script: proofScript, registry: proofRegistry, query: proofQuery(g) });

beforeEach(() => store.setState({ game: null, undoStack: [], localSeq: 0 }));

describe("Goon -- the first chooser", () => {
  it("an evil chooser: drunk until dusk (one sourced Effect), their ability does nothing, and the Goon turns evil", () => {
    const g = proofGame(ROLES);
    const next = planned(poison(g, "p0", "p1"));
    expect(goonDrunk(next, "p0")).toHaveLength(1);
    expect(goonDrunk(next, "p0")[0]).toMatchObject({ lifetime: { kind: "throughFollowingDay" }, appliedAt: { phase: "night", day: 2 },
      sourceParticipant: { kind: "participant", participantId: g.players.p1!.participantId } });
    expect(functions(next, "p0")).toEqual({ known: true, value: false });
    // The Poisoner was drunk when it chose: nobody is poisoned.
    for (const id of g.seatOrder) expect(next.players[id]!.effects.some((e) => e.type === "poisoned")).toBe(false);
    expect(next.players.p1!.actualAlignment).toBe("evil");
    expect(alignments(next)).toHaveLength(1);
    expect(alignments(next)[0]).toMatchObject({ participant: { participantId: g.players.p1!.participantId }, change: { to: { actualAlignment: "evil" } } });
    // the Goon is told its new alignment (the player-facing alignment through the perception writer)
    expect(next.players.p1!.shownAlignment).toBe("evil");
    expect(next.nightProgress[`${g.day}:p:${g.players.p0!.participantId}:poisoner`]?.status).toBe("done");
  });

  it("a chooser of the same alignment: drunk, and nothing changes for the Goon (no History)", () => {
    const g = proofGame(ROLES);
    const next = planned(monk(g, "p2", "p1"));
    expect(goonDrunk(next, "p2")).toHaveLength(1);
    expect(functions(next, "p2")).toEqual({ known: true, value: false });
    expect(next.players.p1!.actualAlignment).toBe("good");
    expect(alignments(next)).toHaveLength(0);
    // The drunk Monk protected nobody.
    expect(next.players.p1!.effects.some((e) => e.type === "safeFromDemon")).toBe(false);
  });

  it("a good Goon that was evil turns good for a good chooser", () => {
    const g = patchPlayer(proofGame(ROLES), "p1", { actualAlignment: "evil" });
    const next = planned(monk(g, "p2", "p1"));
    expect(next.players.p1!.actualAlignment).toBe("good");
    expect(alignments(next)).toHaveLength(1);
  });

  it("the second chooser the same night works as normal; only the first is drunk", () => {
    const g = proofGame(ROLES);
    const first = planned(poison(g, "p0", "p1"));
    const second = planned(monk(first, "p2", "p1"));
    expect(goonDrunk(second, "p2")).toHaveLength(0);
    expect(functions(second, "p2")).toEqual({ known: true, value: true });
    expect(second.players.p1!.effects.some((e) => e.type === "safeFromDemon")).toBe(true);
  });

  it("choosing someone else is unchanged: nobody is drunk and no alignment moves", () => {
    const g = proofGame(ROLES);
    const next = planned(monk(g, "p2", "p4"));
    for (const id of g.seatOrder) expect(goonDrunk(next, id)).toHaveLength(0);
    expect(alignments(next)).toHaveLength(0);
  });

  it("an already poisoned chooser still triggers it (the DRUNK and the alignment change)", () => {
    const g = impair(proofGame(ROLES), "p0", "poisoned");
    const next = planned(poison(g, "p0", "p1"));
    expect(goonDrunk(next, "p0")).toHaveLength(1);
    expect(next.players.p1!.actualAlignment).toBe("evil");
  });

  it("a Drunk shown the Poisoner who 'chooses' the Goon is made drunk too, and the Goon follows their alignment", () => {
    const g = patchPlayer(proofGame(ROLES), "p2", { actualRole: "drunk", shownRole: "poisoner" });
    const next = planned(plan(g, request(g, "p2", "poisoner", { target: pick(g, "p1") }, { withStep: true, completeStep: true })));
    expect(goonDrunk(next, "p2")).toHaveLength(1);
    expect(next.players.p2!.actualRole).toBe("drunk");
  });

  it("the Goon dead, drunk or poisoned when chosen: nothing is triggered", () => {
    for (const make of [(g: StorytellerLobbyRecord) => patchPlayer(g, "p1", { alive: false }), (g: StorytellerLobbyRecord) => impair(g, "p1", "poisoned"), (g: StorytellerLobbyRecord) => impair(g, "p1", "drunk")]) {
      const g = make(proofGame(ROLES));
      const result = plan(g, request(g, "p0", "poisoner", { target: pick(g, "p1") }, { withStep: true, completeStep: true }));
      expect(goonDrunk(planned(result), "p0")).toHaveLength(0);
    }
  });

  it("a Goon whose sobriety is not recorded is the Storyteller's, never 'no'", () => {
    const g = proofGame(ROLES);
    const unknown = { ...g.players.p1!, effects: [{ id: "fx-x", type: "someUnreviewedEffect", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 2 }, sourceParticipant: { kind: "participant", playerId: "p4", participantId: g.players.p4!.participantId! }, sourceCharacter: "chef" }] } as never;
    const result = plan({ ...g, players: { ...g.players, p1: unknown } }, request(g, "p0", "poisoner", { target: pick(g, "p1") }, { withStep: true }));
    expect(result.ok).toBe(false);
  });

  it("two Goons in play: by hand", () => {
    const g = proofGame([...ROLES, "goon"]);
    expect(plan(g, request(g, "p0", "poisoner", { target: pick(g, "p1") }, { withStep: true }))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("the Goon's DRUNK ends with the Goon: derived, nothing is rewritten", () => {
    const g = proofGame(ROLES);
    const next = planned(poison(g, "p0", "p1"));
    expect(functions(next, "p0")).toEqual({ known: true, value: false });
    expect(functions(patchPlayer(next, "p1", { alive: false }), "p0")).toEqual({ known: true, value: true });
    expect(functions(patchPlayer(next, "p1", { actualRole: "chef" }), "p0")).toEqual({ known: true, value: true });
    expect(functions(impair(next, "p1", "poisoned"), "p0")).toEqual({ known: true, value: true });
  });

  it("the official DRUNK token is drawn from the Effect on the chooser", () => {
    const next = planned(poison(proofGame(ROLES), "p0", "p1"));
    expect(playerMarks(env(next), next.players.p0!).map((mark) => mark.label)).toContain("Drunk");
  });
});

describe("Goon -- which choices count", () => {
  it("a Day choice does not count (the Slayer's public shot)", () => {
    const g = proofGame(["slayer", "goon", "imp", "chef"], "day");
    const result = plan(g, request(g, "p0", "slayer", { target: pick(g, "p1") }));
    expect(goonDrunk(planned(result), "p0")).toHaveLength(0);
  });

  it("the Courtier naming the Goon's character: the Courtier is drunk, the Goon takes their alignment (the page's example)", () => {
    const g = patchPlayer(proofGame(["courtier", "goon", "imp", "chef"]), "p1", { actualAlignment: "evil" });
    const character: AbilityInputValue = { kind: "character", roleIds: ["goon"] };
    const next = planned(plan(g, request(g, "p0", "courtier", { [COURTIER_CHARACTER]: character }, { withStep: true, completeStep: true })));
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(goonDrunk(next, "p0")).toHaveLength(1);
    expect(next.players.p1!.actualAlignment).toBe("good");
    // the Courtier's own drunk Effect on the Goon was never applied: it was drunk when it chose
    expect(next.players.p1!.effects.some((e) => e.sourceCharacter === "courtier")).toBe(false);
  });

  it("the Courtier naming a character that is not the Goon's is unchanged", () => {
    const g = proofGame(["courtier", "goon", "imp", "chef"]);
    const next = planned(plan(g, request(g, "p0", "courtier", { [COURTIER_CHARACTER]: { kind: "character", roleIds: ["chef"] } as AbilityInputValue }, { withStep: true, completeStep: true })));
    expect(goonDrunk(next, "p0")).toHaveLength(0);
    expect(next.players.p3!.effects.some((e) => e.sourceCharacter === "courtier")).toBe(true);
  });

  it("the Courtier naming the Goon character when no Goon is in play: unchanged", () => {
    const g = proofGame(["courtier", "imp", "chef", "monk"]);
    const next = planned(plan(g, request(g, "p0", "courtier", { [COURTIER_CHARACTER]: { kind: "character", roleIds: ["goon"] } as AbilityInputValue }, { withStep: true, completeStep: true })));
    for (const id of g.seatOrder) expect(goonDrunk(next, id)).toHaveLength(0);
  });
});

describe("Goon -- ordered attacks (the Shabaloth)", () => {
  const SHAB = ["shabaloth", "goon", "chef", "monk", "saint", "poisoner"];
  const attack = (g: StorytellerLobbyRecord, ...ids: string[]) =>
    plan(g, request(g, "p0", "shabaloth", { targets: pick(g, ...ids), ...Object.fromEntries([] as [string, AbilityInputValue][]) }, { withStep: true, completeStep: true }));

  it("the Goon after the first attack: the first dies, the Goon's attack and the rest do not; the Shabaloth is drunk", () => {
    const g = proofGame(SHAB);
    const next = planned(attack(g, "p2", "p1"));
    expect(next.players.p2!.alive).toBe(false);
    expect(next.players.p1!.alive).toBe(true);
    expect(goonDrunk(next, "p0")).toHaveLength(1);
    expect(next.players.p1!.actualAlignment).toBe("evil");
  });

  it("the Goon first: nobody dies and the Shabaloth is drunk", () => {
    const g = proofGame(SHAB);
    const next = planned(attack(g, "p1", "p2"));
    expect(next.players.p2!.alive).toBe(true);
    expect(next.players.p1!.alive).toBe(true);
    expect(goonDrunk(next, "p0")).toHaveLength(1);
  });

  it("no Goon among the two: both die as before", () => {
    const next = planned(attack(proofGame(SHAB), "p2", "p3"));
    expect(next.players.p2!.alive).toBe(false);
    expect(next.players.p3!.alive).toBe(false);
  });
});

describe("Goon -- Wake the Goon (the night order)", () => {
  const rows = (g: StorytellerLobbyRecord) => computeNightOrder(g.players, g.seatOrder, proofScript, g.day === 1 && g.phase === "night", g);
  it("when the alignment changed: one row right after the chooser's, naming the Goon", () => {
    const g = proofGame(ROLES);
    const next = planned(poison(g, "p0", "p1"));
    const list = rows(next);
    const wake = list.findIndex((step) => step.stepKey === participantScopedStepKey("goonWake", g.players.p1!.participantId!));
    const chooser = list.findIndex((step) => step.kind === "player" && step.playerId === "p0");
    expect(wake).toBeGreaterThan(-1);
    expect(wake).toBe(chooser + 1);
    expect(list[wake]).toMatchObject({ kind: "global", label: "Wake the Goon", recipientIds: ["p1"] });
  });

  it("when the alignment did not change: no row; and before the pick: no row", () => {
    const g = proofGame(ROLES);
    expect(rows(g).some((step) => step.stepKey.startsWith("goonWake:"))).toBe(false);
    expect(rows(planned(monk(g, "p2", "p1"))).some((step) => step.stepKey.startsWith("goonWake:"))).toBe(false);
  });

  it("the row is derived from tonight's History: a corrected alignment or a dead Goon takes it away, a new night has none", () => {
    const g = proofGame(ROLES);
    const next = planned(poison(g, "p0", "p1"));
    expect(goonWakesTonight(next.players, next.history, 2)).toHaveLength(1);
    expect(goonWakesTonight(patchPlayer(next, "p1", { alive: false }).players, next.history, 2)).toHaveLength(0);
    expect(goonWakesTonight(next.players, next.history, 3)).toHaveLength(0);
  });
});

describe("Goon -- by hand", () => {
  it("placing the official DRUNK token on a player records the Effect and the alignment change in ONE commit, and one Undo takes both back", () => {
    openInStore(proofGame(ROLES));
    const before = game();
    const planned = goonDrunkByHand(before, bind(before, "p0"));
    expect(planned).toMatchObject({ ok: true });
    if (!planned.ok) return;
    const result = store.getState().resolveAbility({ mode: "manual", roleId: "goon", reason: "The Goon's DRUNK token was placed by hand",
      outcome: { operations: planned.operations, mechanicalOrder: "declared" } });
    expect(result).toMatchObject({ ok: true, changed: true });
    expect(goonDrunk(game(), "p0")).toHaveLength(1);
    expect(game().players.p1!.actualAlignment).toBe("evil");
    store.getState().undo();
    expect(goonDrunk(game(), "p0")).toHaveLength(0);
    expect(game().players.p1!.actualAlignment).toBe("good");
  });

  it("only at night, for one working Goon, never twice tonight", () => {
    const day = proofGame(ROLES, "day");
    expect(goonDrunkByHand(day, bind(day, "p0"))).toMatchObject({ ok: false });
    const g = proofGame(ROLES);
    expect(goonDrunkByHand(proofGame(["poisoner", "imp", "chef"]), bind(proofGame(["poisoner", "imp", "chef"]), "p0"))).toMatchObject({ ok: false });
    expect(goonDrunkByHand(g, bind(g, "p1"))).toMatchObject({ ok: false });
    const after = planned(poison(g, "p0", "p1"));
    expect(goonDrunkByHand(after, bind(after, "p2"))).toMatchObject({ ok: false });
  });
});

describe("Goon -- picks that do not reach the coordinator", () => {
  it("the Butler's Master pick of the Goon is refused (the Goon's rule is by hand); another player is not", async () => {
    const { planButlerSelection, butlerSelectionContext } = await import("@/stores/butlerSelection");
    const base = patchPlayer(proofGame(["butler", "goon", "imp", "chef", "saint"]), "p0", { packetEpoch: "ep-b" });
    const environment = { registry: proofRegistry, script: proofScript };
    const request = (target: string) => ({ source: bind(base, "p0"), target: bind(base, target), expected: butlerSelectionContext(base, proofScript, bind(base, "p0")) });
    const refused = planButlerSelection(base, request("p1"), environment);
    expect(refused).toMatchObject({ ok: false });
    expect((refused as { message: string }).message).toMatch(/Goon/);
    expect(planButlerSelection(base, request("p3"), environment)).toMatchObject({ ok: true });
  });
});

void yes;
