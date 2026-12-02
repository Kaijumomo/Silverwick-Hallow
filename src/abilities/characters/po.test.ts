// @vitest-environment node
// BM-5b -- the Po (Bad Moon Rising). https://wiki.bloodontheclocktower.com/Po
import { subjectId } from "./shared";
import { MAYOR_BOUNCE, MAYOR_REPLACEMENT } from "./imp";
import { describe, expect, it } from "vitest";
import { grandchildIntents } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { applySourceAbilityLossPlan, planSourceAbilityLoss } from "@/stores/sourceAbilityLifecycle";
import { bind, homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, proofRegistry, proofScript, request, requirementIds, yes } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

// Seats: p0 po, p1 chef, p2 fool, p3 sailor, p4 empath, p5 soldier, p6 monk
const ROLES = ["po", "chef", "fool", "sailor", "empath", "soldier", "monk"];
const night = (roles = ROLES, day = 3) => proofGame(roles, "night", day);
const one = (g: StorytellerLobbyRecord, target: string) => plan(g, request(g, "p0", "po", { target: pick(g, target), triple: pick(g) }));
const nobody = (g: StorytellerLobbyRecord) => plan(g, request(g, "p0", "po", { target: pick(g), triple: pick(g) }));
const three = (g: StorytellerLobbyRecord, ...ids: string[]) => plan(g, request(g, "p0", "po", { target: pick(g), triple: pick(g, ...ids) }));
const charges = (g: StorytellerLobbyRecord) => g.players.p0!.effects.filter((effect) => effect.type === "poCharged" && effect.state === "active");
const charged = (g: StorytellerLobbyRecord) => planned(nobody(g));

describe("Po: the charge", () => {
  it("choosing nobody records ONE 3 ATTACKS fact on the Po's own seat and nobody dies", () => {
    const next = charged(night());
    expect(charges(next)).toHaveLength(1);
    expect(Object.values(next.players).every((player) => player.alive)).toBe(true);
  });

  it("a drunk or poisoned Po that chose nobody is still charged", () => {
    for (const type of ["drunk", "poisoned"]) expect(charges(planned(nobody(impair(night(), "p0", type))))).toHaveLength(1);
  });

  it("a failed attack does not charge; one attack never charges", () => {
    const g = night();
    // the Soldier is protected from the Demon: the attack fails, and nothing is charged
    const failed = plan(g, request(g, "p0", "po", { target: pick(g, "p5"), triple: pick(g) }));
    expect(failed.ok && failed.changed ? charges(failed.plan.game) : []).toHaveLength(0);
    expect(charges(planned(one(g, "p1")))).toHaveLength(0);
  });

  it("does not wake on the first night", () => {
    expect(nobody(night(ROLES, 1))).toMatchObject({ ok: false, code: "notApplicable" });
  });

  it("the shapes are enforced: a charged Po cannot choose nobody or one player; an uncharged Po cannot choose three", () => {
    const g = charged(night());
    expect(nobody(g)).toMatchObject({ ok: false, code: "illegal" });
    expect(one(g, "p1")).toMatchObject({ ok: false, code: "illegal" });
    expect(three(night(), "p1", "p2", "p3")).toMatchObject({ ok: false, code: "illegal" });
    expect(three(g, "p1", "p1", "p2")).toMatchObject({ ok: false, code: "illegal" });
  });

  it("the charge goes when the Po's character changes (a new Po starts uncharged), and a death keeps it", () => {
    const g = charged(night());
    const env = { registry: proofRegistry, script: proofScript, semantics: CANONICAL_ABILITY_SEMANTICS };
    const lost = new Set([g.players.p0!.participantId!]);
    let n = 0;
    const changed = planSourceAbilityLoss(g, lost, env, () => `h-${++n}`, undefined, true);
    if (!changed.ok) throw new Error(changed.message);
    expect(charges(applySourceAbilityLossPlan(g, changed.plan))).toHaveLength(0);
    const died = planSourceAbilityLoss(g, lost, env, () => `h-${++n}`, undefined, false);
    if (!died.ok) throw new Error(died.message);
    expect(charges(applySourceAbilityLossPlan(g, died.plan))).toHaveLength(1);
  });

  it("a homebrew copy inherits nothing", () => {
    const g = night();
    expect(plan(g, request(g, "p0", "po", { target: pick(g), triple: pick(g) }), homebrewEnv("po"))).toMatchObject({ ok: false, code: "unsupported" });
  });
});

describe("Po: one attack", () => {
  it("kills the chosen player and draws DEAD under the Po; a dead target changes nothing", () => {
    const next = planned(one(night(), "p1"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p1!.reminders).toContainEqual(expect.objectContaining({ label: "Dead", sourceCharacter: "po" }));
    expect(one(patchPlayer(night(), "p1", { alive: false }), "p1")).toMatchObject({ ok: true, changed: false });
  });

  it("a Monk's or Soldier's player and a Sailor survive; a Fool survives and uses its ability", () => {
    const monked = patchPlayer(night(), "p1", { effects: [{ id: "fx-safe", type: "safeFromDemon", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 3 } } as never] });
    expect(one(monked, "p1")).toMatchObject({ ok: true, changed: false });
    expect(one(night(), "p5")).toMatchObject({ ok: true, changed: false });
    expect(one(night(), "p3")).toMatchObject({ ok: true, changed: false });
    const fool = planned(one(night(), "p2"));
    expect(fool.players.p2!.alive).toBe(true);
    expect(fool.players.p2!.abilityUsed).toBe(true);
  });

  it("a drunk or poisoned Po kills nobody", () => {
    expect(one(impair(night(), "p0", "drunk"), "p1")).toMatchObject({ ok: true, changed: false });
  });

  describe("a working Mayor, one player (PO decision 2026-12-02: the Demon's rule, as the Imp's)", () => {
    // p0 po, p1 mayor, p2 chef, p3 empath, p4 monk, p5 soldier, p6 saint
    const town = () => night(["po", "mayor", "chef", "empath", "monk", "soldier", "saint"]);
    const ids = (g: StorytellerLobbyRecord) => ({ bounce: subjectId(MAYOR_BOUNCE, { playerId: "p1", participantId: g.players.p1!.participantId! }),
      replacement: subjectId(MAYOR_REPLACEMENT, { playerId: "p1", participantId: g.players.p1!.participantId! }) });
    const hit = (g: StorytellerLobbyRecord, extra: Record<string, ReturnType<typeof yes> | ReturnType<typeof pick>> = {}) =>
      plan(g, request(g, "p0", "po", { target: pick(g, "p1"), triple: pick(g), ...extra }));

    it("without the Storyteller's answer it stays by hand; a drunk Mayor simply dies", () => {
      const g = town();
      expect(one(g, "p1")).toMatchObject({ ok: false, code: "unsupported" });
      expect(planned(one(impair(g, "p1", "drunk"), "p1")).players.p1!.alive).toBe(false);
    });

    it("'Mayor Dies' kills the Mayor; 'Another Player Dies' asks who and kills only them, protections applying", () => {
      const g = town();
      expect(planned(hit(g, { [ids(g).bounce]: yes(false) })).players.p1!.alive).toBe(false);
      expect(requirementIds(hit(g, { [ids(g).bounce]: yes(true) }))).toEqual([ids(g).replacement]);
      const next = planned(hit(g, { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p2") }));
      expect([next.players.p1!.alive, next.players.p2!.alive]).toEqual([true, false]);
      // A working Soldier is safe from the Demon: nobody dies and the Storyteller picks again.
      expect(hit(g, { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p5") })).toMatchObject({ ok: false, code: "illegal", message: expect.stringContaining("is protected") });
    });
  });
});

describe("Po: three attacks, one commit", () => {
  it("kills the three in order, clears the charge in the same commit, draws DEAD for each", () => {
    const g = charged(night());
    const next = planned(three(g, "p1", "p2", "p4"));
    expect(["p1", "p4"].every((id) => !next.players[id]!.alive)).toBe(true);
    // the Fool survives its first death and uses its ability
    expect(next.players.p2!.alive).toBe(true);
    expect(next.players.p2!.abilityUsed).toBe(true);
    expect(charges(next)).toHaveLength(0);
    expect(next.players.p1!.reminders).toContainEqual(expect.objectContaining({ label: "Dead", sourceCharacter: "po" }));
    // the next night it is one attack again
    expect(one({ ...next, day: 4 }, "p6")).toMatchObject({ ok: true });
  });

  it("protected targets and dead targets: nothing happens to them, the charge still clears", () => {
    const g = patchPlayer(charged(night()), "p1", { alive: false });
    const next = planned(three(g, "p1", "p5", "p3"));
    expect(next.players.p5!.alive).toBe(true);
    expect(next.players.p3!.alive).toBe(true);
    expect(charges(next)).toHaveLength(0);
  });

  it("a drunk or poisoned Po's three choices kill nobody and the charge still clears", () => {
    const g = impair(charged(night()), "p0", "poisoned");
    const next = planned(three(g, "p1", "p4", "p6"));
    expect(Object.values(next.players).every((player) => player.alive)).toBe(true);
    expect(charges(next)).toHaveLength(0);
  });

  it("the state changes between attacks: the Tea Lady's neighbour is safe while the Tea Lady lives, but not after she dies first", () => {
    const g = charged(night(["po", "chef", "tealady", "empath", "washerwoman", "saint", "monk"]));
    // neighbour first: protected, then the Tea Lady dies
    const safe = planned(three(g, "p1", "p2", "p4"));
    expect(safe.players.p1!.alive).toBe(true);
    expect(safe.players.p2!.alive).toBe(false);
    // the Tea Lady first changes whether the neighbour is protected: the order matters, so the Storyteller's whole action
    expect(three(g, "p2", "p1", "p4")).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("the Po choosing itself among the three, and a working Mayor, go by hand", () => {
    expect(three(charged(night()), "p0", "p1", "p4")).toMatchObject({ ok: false, code: "unsupported" });
    const mayor = charged(night(["po", "mayor", "chef", "empath", "monk", "soldier", "saint"]));
    expect(three(mayor, "p2", "p1", "p3")).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("an Exorcised Po does not wake: nothing is committed, so the charge stays", () => {
    const g = charged(night(["po", "exorcist", "chef", "empath", "monk", "soldier", "saint"]));
    const chosen = planned(plan(g, request(g, "p1", "exorcist", { target: pick(g, "p0") })));
    expect(three(chosen, "p2", "p3", "p4")).toMatchObject({ ok: false, code: "notApplicable" });
    expect(charges(chosen)).toHaveLength(1);
  });
});

describe("Po and the Goon (the page's example)", () => {
  // p0 po, p1 moonchild, p2 goon, p3 grandmother, p4 chef, p5 fool, p6 monk
  const GOON = ["po", "moonchild", "goon", "grandmother", "chef", "fool", "monk"];

  it("the Po attacks the Moonchild, then the Goon, then the Grandmother: only the Moonchild dies, the Goon turns evil, the charge clears", () => {
    const g = charged(night(GOON));
    const next = planned(three(g, "p1", "p2", "p3"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p2!.alive).toBe(true);
    expect(next.players.p3!.alive).toBe(true);
    expect(next.players.p2!.actualAlignment).toBe("evil");
    expect(next.players.p0!.effects.some((effect) => effect.type === "drunk" && effect.sourceCharacter === "goon")).toBe(true);
    expect(charges(next)).toHaveLength(0);
  });

  it("the Goon last: the first two die; the Goon first: nobody dies; a lone choice of the Goon: nobody dies", () => {
    const g = charged(night(GOON));
    const last = planned(three(g, "p1", "p4", "p2"));
    expect(last.players.p1!.alive).toBe(false);
    expect(last.players.p4!.alive).toBe(false);
    expect(last.players.p2!.alive).toBe(true);
    const first = planned(three(g, "p2", "p1", "p4"));
    expect(first.players.p1!.alive && first.players.p4!.alive).toBe(true);
    expect(charges(first)).toHaveLength(0);
    const lone = planned(plan(night(GOON), request(night(GOON), "p0", "po", { target: pick(night(GOON), "p2"), triple: pick(night(GOON)) })));
    expect(lone.players.p2!.alive).toBe(true);
    expect(lone.players.p2!.actualAlignment).toBe("evil");
  });
});

describe("Po and the Grandmother", () => {
  it("the Grandchild's death links the Grandmother, and a later attack on her finds her already dead", () => {
    // p0 po, p1 monk, p2 grandmother, p3 chef (Grandchild), p4 empath, p5 saint, p6 washerwoman
    let g = proofGame(["po", "monk", "grandmother", "chef", "empath", "saint", "washerwoman"], "night", 3);
    for (const id of g.seatOrder) g = patchPlayer(g, id, { packetEpoch: `epoch-${id}` });
    const built = grandchildIntents(g, bind(g, "p2"), bind(g, "p3"), (roleId) => proofRegistry.get(roleId)?.type);
    if (!built.ok) throw new Error(built.message);
    const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => "h", effectId: () => "fx" });
    if (!result.ok || !result.changed) throw new Error("no plan");
    g = charged(applyEffectPlan(g, result.plan));
    const next = planned(three(g, "p3", "p2", "p4"));
    expect(next.players.p3!.alive).toBe(false);
    expect(next.players.p2!.alive).toBe(false);
    expect(next.players.p4!.alive).toBe(false);
    expect(next.players.p2!.reminders.filter((reminder) => reminder.label === "Dead").map((reminder) => reminder.sourceCharacter)).toEqual(["grandmother"]);
  });
});
