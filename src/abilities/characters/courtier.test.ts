// BM-4a -- Courtier: "Once per game, at night, choose a character: they are drunk for 3 nights & 3 days."
// https://wiki.bloodontheclocktower.com/Courtier -- production semantics, the real coordinator and the real store.
import { beforeEach, describe, expect, it } from "vitest";
import { COURTIER, COURTIER_CHARACTER } from "./courtier";
import { bind, homebrewEnv, impair, openInStore, patchPlayer, plan, planned, proofGame, proofQuery, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { participantStepKey } from "@/stores/nightProgress";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { playerMarks } from "@/features/grimoire-v6/board/marks";
import { interactionCoverageEligibility } from "@/abilities/automationEligibility";
import type { AbilityInputValue } from "@/abilities/semantics";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 courtier, p1 chef, p2 imp, p3 monk, p4 saint. Not in play: sage, lunatic, poisoner.
const ROLES = ["courtier", "chef", "imp", "monk", "saint"];
const game = () => store.getState().game!;
const character = (roleId: string): AbilityInputValue => ({ kind: "character", roleIds: [roleId] });
const choose = (g: StorytellerLobbyRecord, roleId: string, env = undefined as ReturnType<typeof homebrewEnv> | undefined, actor = "p0") =>
  plan(g, request(g, actor, "courtier", { [COURTIER_CHARACTER]: character(roleId) }, { withStep: true, completeStep: true }), env);
const courtierDrunk = (g: StorytellerLobbyRecord, id: string) => g.players[id]!.effects.find((e) => e.type === "drunk" && e.sourceCharacter === "courtier");
const functions = (g: StorytellerLobbyRecord, id: string) => proofQuery(g).abilityFunctions(bind(g, id));
const step = (g: StorytellerLobbyRecord, id: string, roleId: string) => g.nightProgress[`${g.day}:${participantStepKey(g.players[id]!.participantId!, roleId)}`]?.status;
const env = (g: StorytellerLobbyRecord) => ({ game: g, script: proofScript, registry: proofRegistry, query: proofQuery(g) });
const drunkMarks = (g: StorytellerLobbyRecord, id: string) => playerMarks(env(g), g.players[id]!).filter((m) => m.key.startsWith("effect:courtier")).map((m) => m.label);
const noAbility = (g: StorytellerLobbyRecord, id = "p0") => g.players[id]!.reminders.filter((r) => r.label === "No Ability" && r.sourceCharacter === "courtier").length;
const rows = (g: StorytellerLobbyRecord) => computeNightOrder(g.players, g.seatOrder, proofScript, g.day === 1 && g.phase === "night", g)
  .flatMap((s) => s.kind === "player" ? [`${s.playerId}:${s.effectiveRoleId}`] : []);
const advance = () => { const result = store.getState().advancePhase(); expect(result.ok).toBe(true); return game(); };

beforeEach(() => store.setState({ game: null, undoStack: [], localSeq: 0 }));

describe("Courtier -- the choice", () => {
  it("a character in play: its holder gets ONE drunk Effect for 3 nights and 3 days, sourced by the Courtier; the ability is used", () => {
    const g = proofGame(ROLES);
    const next = planned(choose(g, "chef"));
    expect(next.players.p0).toMatchObject({ abilityUsed: true, actualRole: "courtier" });
    expect(courtierDrunk(next, "p1")).toMatchObject({ type: "drunk", lifetime: { kind: "days", count: 3 }, appliedAt: { phase: "night", day: 2 },
      expiry: { kind: "at", moment: { phase: "night", day: 5 } }, sourceParticipant: { kind: "participant", participantId: g.players.p0!.participantId } });
    expect(functions(next, "p1")).toEqual({ known: true, value: false });
    for (const id of ["p0", "p2", "p3", "p4"]) { expect(courtierDrunk(next, id)).toBeUndefined(); expect(functions(next, id)).toEqual({ known: true, value: true }); }
    expect(step(next, "p0", "courtier")).toBe("done");
  });

  it("a character not in play: the ability is used and nobody is drunk (the page: the Courtier does not learn it)", () => {
    const g = proofGame(ROLES);
    const next = planned(choose(g, "sage"));
    expect(next.players.p0!.abilityUsed).toBe(true);
    for (const id of g.seatOrder) expect(courtierDrunk(next, id)).toBeUndefined();
  });

  it("any character type of the script: a Minion and a Demon may be chosen", () => {
    expect(courtierDrunk(planned(choose(proofGame(ROLES), "imp")), "p2")).toBeDefined();
    expect(courtierDrunk(planned(choose(proofGame([...ROLES, "poisoner"]), "poisoner")), "p5")).toBeDefined();
  });

  it("a dead holder is still drunk (the character is chosen, not a living player)", () => {
    const g = patchPlayer(proofGame(ROLES), "p1", { alive: false });
    expect(courtierDrunk(planned(choose(g, "chef")), "p1")).toBeDefined();
  });

  it("the actual character decides: a Drunk who only believes they are the Chef is not its holder", () => {
    const g = patchPlayer(proofGame(ROLES), "p1", { actualRole: "drunk", shownRole: "chef" });
    const next = planned(choose(g, "chef"));
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(courtierDrunk(next, "p1")).toBeUndefined();
  });

  it("PO Q6: the Courtier choosing its own character: nothing happens, the use is spent", () => {
    const next = planned(choose(proofGame(ROLES), "courtier"));
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(courtierDrunk(next, "p0")).toBeUndefined();
    expect(functions(next, "p0")).toEqual({ known: true, value: true });
  });

  it.each(["poisoned", "drunk"])("a %s Courtier chooses and nothing happens, and they do not get to use it again", (type) => {
    const g = impair(proofGame(ROLES), "p0", type);
    const next = planned(choose(g, "chef"));
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(courtierDrunk(next, "p1")).toBeUndefined();
    // "even if the Courtier later becomes sober and healthy" the character stays sober
    expect(functions({ ...next, players: { ...next.players, p0: { ...next.players.p0!, effects: [] } } }, "p1")).toEqual({ known: true, value: true });
  });

  it("a Drunk shown the Courtier uses nothing but the ability", () => {
    const g = patchPlayer(proofGame(ROLES), "p0", { actualRole: "drunk", shownRole: "courtier" });
    const next = planned(choose(g, "chef"));
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(courtierDrunk(next, "p1")).toBeUndefined();
  });

  it("works on the first night", () => {
    const g = proofGame(ROLES, "night", 1);
    expect(courtierDrunk(planned(choose(g, "chef")), "p1")).toMatchObject({ expiry: { kind: "at", moment: { phase: "night", day: 4 } } });
  });

  it("a second pick is refused: it is once per game", () => {
    const next = planned(choose(proofGame(ROLES), "chef"));
    expect(choose(next, "monk")).toMatchObject({ ok: false, code: "notApplicable" });
  });

  it("only a character of the script: a Traveller is refused; an unofficial character and two holders go by hand", () => {
    expect(choose(proofGame(ROLES), "scapegoat")).toMatchObject({ ok: false, code: "illegal" });
    expect(choose(proofGame(ROLES), "chef", homebrewEnv("chef"))).toMatchObject({ ok: false, code: "unsupported" });
    expect(choose(proofGame([...ROLES, "chef"]), "chef")).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("a dead Courtier has no choice to make", () => {
    expect(choose(patchPlayer(proofGame(ROLES), "p0", { alive: false }), "chef")).toMatchObject({ ok: false, code: "notApplicable" });
  });

  it("the descriptor: once per game, each night, one character input, a sourced drunk that lasts while the source functions", () => {
    expect(COURTIER).toMatchObject({ roleId: "courtier", usage: { kind: "oncePerGame" }, timing: ["firstNight", "otherNight"], invocation: "wake",
      sourcedEffects: [{ type: "drunk", persistence: "whileSourceFunctions" }] });
    expect(COURTIER.inputs).toEqual([expect.objectContaining({ id: COURTIER_CHARACTER, kind: "character", source: "player" })]);
  });

  it("an unreviewed character in play still makes the whole action manual; an unreviewed character only POINTED at does not", () => {
    // Lunatic is not on the reviewed list: in play it is manual (the coverage gate), but a pick of a character not in play is fine.
    expect(interactionCoverageEligibility(proofQuery(proofGame(["courtier", "chef", "imp", "lunatic"])))).toMatchObject({ kind: "manual" });
    expect(choose(proofGame(ROLES), "lunatic")).toMatchObject({ ok: true, changed: true });
    expect(choose(proofGame([...ROLES, "lunatic"]), "chef")).toMatchObject({ ok: false, code: "unsupported" });
  });
});

describe("Courtier -- the drunkenness lasts only while the Courtier functions (the page, and the Abilities page)", () => {
  const drunkened = () => planned(choose(proofGame(ROLES), "chef"));
  it("the player is sober again while the Courtier is poisoned or drunk, and drunk again when the Courtier recovers", () => {
    const next = drunkened();
    const poisoned = impair(next, "p0", "poisoned");
    expect(functions(poisoned, "p1")).toEqual({ known: true, value: true });
    expect(functions({ ...poisoned, players: { ...poisoned.players, p0: { ...poisoned.players.p0!, effects: [] } } }, "p1")).toEqual({ known: true, value: false });
    expect(functions(impair(next, "p0", "drunk"), "p1")).toEqual({ known: true, value: true });
  });
  it("the player is sober once the Courtier is dead", () => {
    expect(functions(patchPlayer(drunkened(), "p0", { alive: false }), "p1")).toEqual({ known: true, value: true });
  });
  it("a Courtier who is turned into another character no longer makes anyone drunk", () => {
    expect(functions(patchPlayer(drunkened(), "p0", { actualRole: "saint", shownRole: "saint" }), "p1")).toEqual({ known: true, value: true });
  });
  it("another drunkenness on the same player is independent: removing the Courtier's does not restore their ability", () => {
    const both = impair(drunkened(), "p1", "poisoned");
    const withoutCourtier = patchPlayer(both, "p1", { effects: both.players.p1!.effects.filter((e) => e.sourceCharacter !== "courtier") });
    expect(functions(withoutCourtier, "p1")).toEqual({ known: true, value: false });
  });
  it("the Courtier's own death removes the Effect through the shared source-loss rule (store)", () => {
    openInStore(drunkened());
    expect(store.getState().resolveLife({ intents: [{ kind: "death", playerId: "p0" }] }).ok).toBe(true);
    expect(courtierDrunk(game(), "p1")).toBeUndefined();
  });
});

describe("Courtier -- the three nights and three days, through the real store", () => {
  const used = () => { const g = proofGame(ROLES, "night", 2); openInStore(g); return store.getState().resolveAbility(request(g, "p0", "courtier", { [COURTIER_CHARACTER]: character("chef") }, { withStep: true, completeStep: true })); };

  it("DRUNK 1 on the night and day of use, DRUNK 2 the next night and day, DRUNK 3 after; the next dusk removes it and puts NO ABILITY on the Courtier", () => {
    expect(used().ok).toBe(true);
    expect(drunkMarks(game(), "p1")).toEqual(["Drunk 1"]);              // Night 2
    expect(noAbility(game())).toBe(0);
    advance(); expect(drunkMarks(game(), "p1")).toEqual(["Drunk 1"]);   // Day 2
    advance(); expect(drunkMarks(game(), "p1")).toEqual(["Drunk 2"]);   // Night 3
    advance(); expect(drunkMarks(game(), "p1")).toEqual(["Drunk 2"]);   // Day 3
    advance(); expect(drunkMarks(game(), "p1")).toEqual(["Drunk 3"]);   // Night 4
    advance(); expect(drunkMarks(game(), "p1")).toEqual(["Drunk 3"]);   // Day 4
    expect(functions(game(), "p1")).toEqual({ known: true, value: false });
    expect(noAbility(game())).toBe(0);
    advance();                                                           // Night 5: dusk
    expect(game()).toMatchObject({ phase: "night", day: 5 });
    expect(courtierDrunk(game(), "p1")).toBeUndefined();
    expect(drunkMarks(game(), "p1")).toEqual([]);
    expect(functions(game(), "p1")).toEqual({ known: true, value: true });
    expect(noAbility(game())).toBe(1);
  });

  it("Undo of the dusk restores the DRUNK 3 and takes NO ABILITY off again (one commit)", () => {
    expect(used().ok).toBe(true);
    for (let i = 0; i < 6; i++) advance();
    expect(noAbility(game())).toBe(1);
    store.getState().undo();
    expect(game()).toMatchObject({ phase: "day", day: 4 });
    expect(courtierDrunk(game(), "p1")).toBeDefined();
    expect(noAbility(game())).toBe(0);
  });

  it("nothing made drunk (not in play): NO ABILITY goes on at once", () => {
    const g = proofGame(ROLES, "night", 2); openInStore(g);
    expect(store.getState().resolveAbility(request(g, "p0", "courtier", { [COURTIER_CHARACTER]: character("sage") }, { withStep: true, completeStep: true })).ok).toBe(true);
    expect(noAbility(game())).toBe(1);
  });

  it("a drunk Courtier's pick: NO ABILITY at once too", () => {
    const g = impair(proofGame(ROLES, "night", 2), "p0", "poisoned"); openInStore(g);
    expect(store.getState().resolveAbility(request(g, "p0", "courtier", { [COURTIER_CHARACTER]: character("chef") }, { withStep: true, completeStep: true })).ok).toBe(true);
    expect(noAbility(game())).toBe(1);
  });

  it("one commit; Undo restores the use, the Effect and the step together", () => {
    expect(used().ok).toBe(true);
    expect(game().players.p0!.abilityUsed).toBe(true);
    store.getState().undo();
    expect(game().players.p0!.abilityUsed).toBe(false);
    expect(courtierDrunk(game(), "p1")).toBeUndefined();
    expect(step(game(), "p0", "courtier")).toBeUndefined();
  });

  it("Not Tonight (the step done, nothing used): the Courtier wakes again the next night", () => {
    const g = proofGame(ROLES, "night", 2); openInStore(g);
    expect(store.getState().setNightStepStatus(2, participantStepKey(g.players.p0!.participantId!, "courtier"), "done").ok).toBe(true);
    expect(game().players.p0!.abilityUsed).toBe(false);
    expect(rows(game())).toContain("p0:courtier");
    expect(rows({ ...game(), day: 3, phase: "night" })).toContain("p0:courtier");
  });
});

describe("Courtier -- the night order", () => {
  it("wakes each night until used; the night it is used its row stays (done) and is gone from the next", () => {
    const g = proofGame(ROLES, "night", 2);
    expect(rows(g)).toContain("p0:courtier");
    expect(rows(proofGame(ROLES, "night", 1))).toContain("p0:courtier");
    const next = planned(choose(g, "chef"));
    expect(rows({ ...next, day: 3 })).not.toContain("p0:courtier");
  });
  it("a game with a Courtier is covered by the reviewed list", () => {
    expect(interactionCoverageEligibility(proofQuery(proofGame(ROLES)))).toEqual({ kind: "automated" });
  });
});
