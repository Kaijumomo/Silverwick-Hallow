// @vitest-environment node
// BM-5c -- the Pukka (Bad Moon Rising). https://wiki.bloodontheclocktower.com/Pukka
import { describe, expect, it } from "vitest";
import { applySourceAbilityLossPlan, planSourceAbilityLoss } from "@/stores/sourceAbilityLifecycle";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { grandchildIntents } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { bind, homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, proofQuery, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

// Seats: p0 pukka, p1 chef, p2 fool, p3 sailor, p4 empath, p5 soldier, p6 monk
const ROLES = ["pukka", "chef", "fool", "sailor", "empath", "soldier", "monk"];
const night = (g: StorytellerLobbyRecord, day: number): StorytellerLobbyRecord => ({ ...g, day, nightProgress: {} });
const choose = (g: StorytellerLobbyRecord, target: string, actor = "p0") => plan(g, request(g, actor, "pukka", { target: pick(g, target) }));
const poisons = (g: StorytellerLobbyRecord, id: string) => g.players[id]!.effects.filter((e) => e.type === "poisoned" && e.sourceCharacter === "pukka" && e.state === "active");
const pending = (g: StorytellerLobbyRecord) => Object.values(g.players).filter((p) => poisons(g, p.id).some((e) => e.lifetime.kind === "manual")).map((p) => p.id);
const poisoned = (g: StorytellerLobbyRecord, id: string) => { const q = proofQuery(g); return q.abilityFunctions(bind(g, id)); };
/** Night 1: the Pukka poisons `first`; then night 2 begins. */
const afterNight1 = (first: string, roles = ROLES) => night(planned(choose(proofGame(roles, "night", 1), first)), 2);

describe("Pukka: the poison", () => {
  it("wakes on the first night: one sourced poisoned Effect on the chosen player, nobody dies", () => {
    const next = planned(choose(proofGame(ROLES, "night", 1), "p1"));
    expect(pending(next)).toEqual(["p1"]);
    expect(Object.values(next.players).every((p) => p.alive)).toBe(true);
    // the victim is poisoned now: their own ability does not work
    expect(poisoned(next, "p1")).toMatchObject({ known: true, value: false });
  });

  it("a later night: the previous victim dies and the new one is poisoned, in ONE commit", () => {
    const n2 = afterNight1("p1");
    const next = planned(choose(n2, "p4"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p1!.reminders).toContainEqual(expect.objectContaining({ label: "Dead", sourceCharacter: "pukka" }));
    expect(pending(next)).toEqual(["p4"]);
    // "players the Pukka kills are still poisoned at their time of death": an until-dawn poison replaces the pending one
    expect(poisons(next, "p1").map((e) => e.lifetime.kind)).toEqual(["untilDawn"]);
  });

  it("a drunk or poisoned Pukka records the choice and poisons nobody; the pending victim waits and dies once it is sober", () => {
    const n2 = afterNight1("p1");
    const next = choose(impair(n2, "p0", "drunk"), "p4");
    expect(next).toMatchObject({ ok: true, changed: false });
    // sober the next night: the old victim dies then
    const sober = planned(choose(night(n2, 3), "p4"));
    expect(sober.players.p1!.alive).toBe(false);
  });

  it("the same player two nights running dies (decision 2)", () => {
    const next = planned(choose(afterNight1("p1"), "p1"));
    expect(next.players.p1!.alive).toBe(false);
    expect(pending(next)).toEqual([]);
  });

  it("a victim who already died (executed, or killed another way) is not killed again and the poison ends", () => {
    const n2 = patchPlayer(afterNight1("p1"), "p1", { alive: false });
    const next = planned(choose(n2, "p4"));
    expect(pending(next)).toEqual(["p4"]);
    expect(next.players.p1!.reminders.filter((r) => r.label === "Dead")).toHaveLength(0);
    expect(poisons(next, "p1")).toHaveLength(0);
  });

  it("a dead player may be chosen (the Moonchild example) and carries the poison", () => {
    const n1 = patchPlayer(proofGame(ROLES, "night", 1), "p1", { alive: false });
    expect(pending(planned(choose(n1, "p1")))).toEqual(["p1"]);
  });

  it("the Pukka choosing itself goes by hand; a homebrew copy inherits nothing", () => {
    const g = proofGame(ROLES, "night", 1);
    expect(choose(g, "p0")).toMatchObject({ ok: false, code: "unsupported" });
    expect(plan(g, request(g, "p0", "pukka", { target: pick(g, "p1") }), homebrewEnv("pukka"))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("the poison ends with the Pukka's character (source loss), and a new Pukka starts with no victim", () => {
    const g = afterNight1("p1");
    const env = { registry: proofRegistry, script: proofScript, semantics: CANONICAL_ABILITY_SEMANTICS };
    const lost = planSourceAbilityLoss(g, new Set([g.players.p0!.participantId!]), env, () => "h", undefined, true);
    if (!lost.ok) throw new Error(lost.message);
    expect(pending(applySourceAbilityLossPlan(g, lost.plan))).toEqual([]);
  });
});

describe("Pukka: a victim is still poisoned at the time of death (the Sage and Ravenkeeper pages)", () => {
  it.each(["sage", "ravenkeeper"])("a %s the Pukka killed is judged poisoned while their death ability resolves", (role) => {
    const roles = ["pukka", role, "chef", "empath", "washerwoman", "saint", "monk"];
    const next = planned(choose(afterNight1("p1", roles), "p4"));
    expect(next.players.p1!.alive).toBe(false);
    const [effect] = poisons(next, "p1");
    expect(proofQuery(next).effectApplies(bind(next, "p1"), effect!)).toMatchObject({ known: true, value: true });
  });
});

describe("Pukka: the protections (decision 1 and the death gate)", () => {
  it("a Monk-protected player is not poisoned; a working Soldier is not poisoned; a drunk Soldier is", () => {
    const safe = patchPlayer(proofGame(ROLES, "night", 1), "p1", { effects: [{ id: "fx-safe", type: "safeFromDemon", sourceCharacter: "monk", sourceParticipant: { kind: "participant", playerId: "p6", participantId: proofGame(ROLES).players.p6!.participantId!, nameAtTime: "Player 6" }, lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 1 } } as never] });
    expect(choose(safe, "p1")).toMatchObject({ ok: true, changed: false });
    const g = proofGame(ROLES, "night", 1);
    expect(choose(g, "p5")).toMatchObject({ ok: true, changed: false });
    expect(pending(planned(choose(impair(g, "p5", "drunk"), "p5")))).toEqual(["p5"]);
  });

  it("death-only protection does not stop the poison: Tea Lady, Sailor and Fool are poisoned, and then die later", () => {
    for (const id of ["p2", "p3"]) {
      const n2 = afterNight1(id);
      expect(pending(n2)).toEqual([id]);
      const next = planned(choose(n2, "p4"));
      // a poisoned Sailor or Fool no longer has the ability that would protect them
      expect(next.players[id]!.alive).toBe(false);
    }
  });

  it("an Innkeeper's or a Monk's protection stops the death and the poison ends (no longer poisoned)", () => {
    const base = afterNight1("p1", ["pukka", "chef", "innkeeper", "empath", "washerwoman", "saint", "monk"]);
    const kept = patchPlayer(base, "p1", { effects: [...base.players.p1!.effects, { id: "fx-cd", type: "cannotDie", sourceCharacter: "innkeeper", sourceParticipant: { kind: "participant", playerId: "p2", participantId: base.players.p2!.participantId!, nameAtTime: "Player 2" }, lifetime: { kind: "untilDawn" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 2 } } as never] });
    const next = planned(choose(kept, "p4"));
    expect(next.players.p1!.alive).toBe(true);
    expect(poisons(next, "p1")).toHaveLength(0);
    expect(pending(next)).toEqual(["p4"]);
  });
});

describe("Pukka and the Exorcist", () => {
  const ROLES_EX = ["pukka", "exorcist", "chef", "empath", "washerwoman", "saint", "monk"];
  const exorcised = (g: StorytellerLobbyRecord) => planned(plan(g, request(g, "p1", "exorcist", { target: pick(g, "p0") })));

  it("an Exorcised Pukka does not choose, but last night's victim still dies", () => {
    const n2 = afterNight1("p2", ROLES_EX);
    const chosen = exorcised(n2);
    const next = planned(plan(chosen, request(chosen, "p0", "pukka", { target: pick(chosen) })));
    expect(next.players.p2!.alive).toBe(false);
    expect(pending(next)).toEqual([]);
  });

  it("with nobody pending, the Exorcised Pukka simply does not wake", () => {
    const g = night(proofGame(ROLES_EX, "night", 2), 2);
    const chosen = exorcised(g);
    expect(plan(chosen, request(chosen, "p0", "pukka", { target: pick(chosen) }))).toMatchObject({ ok: false, code: "notApplicable" });
  });

  it("a tap is ignored in the not-woken mode: the chosen player is not poisoned", () => {
    const chosen = exorcised(afterNight1("p2", ROLES_EX));
    const next = planned(plan(chosen, request(chosen, "p0", "pukka", { target: pick(chosen, "p4") })));
    expect(poisons(next, "p4")).toHaveLength(0);
  });

  it("review fix: a tapped Goon changes nothing when the Pukka does not wake (no drunk Pukka, no evil Goon, the victim still dies)", () => {
    const roles = ["pukka", "exorcist", "goon", "empath", "washerwoman", "saint", "monk"];
    const chosen = planned(plan(afterNight1("p3", roles), request(afterNight1("p3", roles), "p1", "exorcist", { target: pick(afterNight1("p3", roles), "p0") })));
    const next = planned(plan(chosen, request(chosen, "p0", "pukka", { target: pick(chosen, "p2") })));
    expect(next.players.p3!.alive).toBe(false);
    expect(next.players.p2!.actualAlignment).toBe("good");
    expect(next.players.p0!.effects.some((effect) => effect.type === "drunk" && effect.state === "active")).toBe(false);
  });

  it("every other Demon is still refused when Exorcised (the flag is the Pukka's alone)", () => {
    const g = night(proofGame(["imp", "exorcist", "chef", "empath", "washerwoman", "saint", "monk"], "night", 2), 2);
    const chosen = planned(plan(g, request(g, "p1", "exorcist", { target: pick(g, "p0") })));
    expect(plan(chosen, request(chosen, "p0", "imp", { target: pick(chosen, "p2") }))).toMatchObject({ ok: false, code: "notApplicable" });
  });
});

describe("Pukka and the Goon, the Grandmother, the Mayor", () => {
  it("choosing the Goon makes the Pukka drunk: no poison, and last night's victim waits", () => {
    const roles = ["pukka", "chef", "goon", "empath", "washerwoman", "saint", "monk"];
    const n2 = afterNight1("p1", roles);
    const next = planned(choose(n2, "p2"));
    expect(next.players.p1!.alive).toBe(true);
    expect(pending(next)).toEqual(["p1"]);
    expect(poisons(next, "p2")).toHaveLength(0);
    expect(next.players.p2!.actualAlignment).toBe("evil");
  });

  it("a Mayor poisoned by the Pukka does not bounce the death: the previous victim just dies", () => {
    const roles = ["pukka", "mayor", "chef", "empath", "washerwoman", "saint", "monk"];
    const n2 = afterNight1("p1", roles);
    expect(planned(choose(n2, "p4")).players.p1!.alive).toBe(false);
  });
});

describe("Pukka and the Grandmother", () => {
  it("the previous victim, a Grandchild, dies of the poison: the Grandmother dies too, recorded under her, in the same commit", () => {
    // p0 pukka, p1 monk, p2 grandmother, p3 chef (Grandchild), p4 empath, p5 saint, p6 washerwoman
    let g = proofGame(["pukka", "monk", "grandmother", "chef", "empath", "saint", "washerwoman"], "night", 1);
    for (const id of g.seatOrder) g = patchPlayer(g, id, { packetEpoch: `epoch-${id}` });
    const built = grandchildIntents(g, bind(g, "p2"), bind(g, "p3"), (roleId) => proofRegistry.get(roleId)?.type);
    if (!built.ok) throw new Error(built.message);
    const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => "h", effectId: () => "fx" });
    if (!result.ok || !result.changed) throw new Error("no plan");
    const n2 = night(planned(choose(applyEffectPlan(g, result.plan), "p3")), 2);
    const next = planned(choose(n2, "p4"));
    expect(next.players.p3!.alive).toBe(false);
    expect(next.players.p2!.alive).toBe(false);
    expect(next.players.p2!.reminders.filter((r) => r.label === "Dead").map((r) => r.sourceCharacter)).toEqual(["grandmother"]);
  });
});
