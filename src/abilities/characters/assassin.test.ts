// @vitest-environment node
// BM-5a -- the Assassin (Bad Moon Rising). https://wiki.bloodontheclocktower.com/Assassin
import { describe, expect, it } from "vitest";
import { homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, request, requirementIds, yes } from "@/test/proofFixtures";
import { subjectId } from "./shared";
import { MAYOR_BOUNCE, MAYOR_REPLACEMENT } from "./imp";
import { goonWakesTonight } from "@/stores/goonWake";
import type { StorytellerLobbyRecord } from "@/stores/types";

// Seats: p0 assassin, p1 chef, p2 fool, p3 sailor, p4 imp, p5 soldier, p6 monk
const ROLES = ["assassin", "chef", "fool", "sailor", "imp", "soldier", "monk"];
const kill = (g: StorytellerLobbyRecord, target: string) => plan(g, request(g, "p0", "assassin", { target: pick(g, target) }));
const night = (roles = ROLES, day = 3) => proofGame(roles, "night", day);

describe("Assassin", () => {
  it("kills the chosen player, spends the ability for the game and draws DEAD", () => {
    const next = planned(kill(night(), "p1"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p0!.abilityUsed).toBe(true);
    expect(next.players.p1!.reminders.some((r) => r.label === "Dead" && r.sourceCharacter === "assassin")).toBe(true);
    // the use is spent: the ability cannot be used a second time
    expect(kill(next, "p5")).toMatchObject({ ok: false });
  });

  it.each([["p2", "a Fool"], ["p3", "a Sailor"], ["p5", "a Soldier"]])("%s (%s) dies: protection that does not apply to the Assassin is bypassed", (id) => {
    const next = planned(kill(night(), id));
    expect(next.players[id]!.alive).toBe(false);
    // a Fool that dies to the Assassin spends nothing of its own
    expect(next.players.p0!.abilityUsed).toBe(true);
  });

  it("a Tea Lady's neighbour dies too", () => {
    const g = night(["assassin", "chef", "tealady", "empath", "imp", "soldier", "monk"]);
    // p1 and p3 are the Tea Lady's neighbours (p2) and both good
    expect(planned(kill(g, "p1")).players.p1!.alive).toBe(false);
  });

  it("a drunk or poisoned Assassin kills nobody but still loses the ability", () => {
    for (const type of ["poisoned", "drunk"]) {
      const g = impair(night(), "p0", type);
      const next = planned(kill(g, "p1"));
      expect(next.players.p1!.alive).toBe(true);
      expect(next.players.p0!.abilityUsed).toBe(true);
    }
  });

  it("a dead target changes nothing but the use is spent; the Assassin may choose itself and dies", () => {
    const dead = patchPlayer(night(), "p1", { alive: false });
    const next = planned(kill(dead, "p1"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p0!.abilityUsed).toBe(true);
    const self = planned(kill(night(), "p0"));
    expect(self.players.p0!.alive).toBe(false);
  });

  it("does not wake on the first night and a dead Assassin is refused", () => {
    expect(kill(night(ROLES, 1), "p1")).toMatchObject({ ok: false, code: "notApplicable" });
    const dead = patchPlayer(night(), "p0", { alive: false });
    expect(kill(dead, "p1")).toMatchObject({ ok: false });
  });

  describe("a working Mayor (PO decision 2026-12-02: the Mayor always dies; one more death is the Storyteller's option)", () => {
    // p0 assassin, p1 mayor, p2 fool, p3 sailor, p4 imp, p5 soldier, p6 monk
    const town = () => night(["assassin", "mayor", "fool", "sailor", "imp", "soldier", "monk"]);
    const ids = (g: StorytellerLobbyRecord) => ({ bounce: subjectId(MAYOR_BOUNCE, { playerId: "p1", participantId: g.players.p1!.participantId! }),
      replacement: subjectId(MAYOR_REPLACEMENT, { playerId: "p1", participantId: g.players.p1!.participantId! }) });
    const hit = (g: StorytellerLobbyRecord, extra: Record<string, ReturnType<typeof yes> | ReturnType<typeof pick>> = {}) =>
      plan(g, request(g, "p0", "assassin", { target: pick(g, "p1"), ...extra }));

    it("without the Storyteller's answer (any other route) the action stays by hand; a drunk Mayor simply dies", () => {
      const g = town();
      expect(hit(g)).toMatchObject({ ok: false, code: "unsupported" });
      expect(planned(kill(impair(g, "p1", "drunk"), "p1")).players.p1!.alive).toBe(false);
    });

    it("'Mayor Dies' kills the Mayor, spends the ability and draws DEAD", () => {
      const g = town();
      const next = planned(hit(g, { [ids(g).bounce]: yes(false) }));
      expect(next.players.p1!.alive).toBe(false);
      expect(next.players.p0!.abilityUsed).toBe(true);
      expect(next.players.p1!.reminders.some((r) => r.label === "Dead" && r.sourceCharacter === "assassin")).toBe(true);
    });

    it("a protected Mayor still dies: the Assassin goes around every protection", () => {
      const g = impair(town(), "p1", "cannotDie");
      expect(planned(hit(g, { [ids(g).bounce]: yes(false) })).players.p1!.alive).toBe(false);
    });

    it("'Mayor And Another Die' asks who, then kills BOTH; the Mayor never survives", () => {
      const g = town();
      expect(requirementIds(hit(g, { [ids(g).bounce]: yes(true) }))).toEqual([ids(g).replacement]);
      const next = planned(hit(g, { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p5") }));
      // The extra death is the Mayor's redirect, an ordinary death: a Soldier is safe only from the Demon, so they die.
      expect([next.players.p1!.alive, next.players.p5!.alive, next.players.p0!.abilityUsed]).toEqual([false, false, true]);
    });

    it("the extra player is judged as an ordinary death: a protected one is refused so the Storyteller picks again; the Mayor and the dead are refused", () => {
      const g = town();
      expect(hit(g, { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p3") })).toMatchObject({ ok: false, code: "illegal", message: expect.stringContaining("is protected") });
      expect(hit(g, { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p1") })).toMatchObject({ ok: false, code: "illegal" });
      expect(hit(patchPlayer(g, "p6", { alive: false }), { [ids(g).bounce]: yes(true), [ids(g).replacement]: pick(g, "p6") })).toMatchObject({ ok: false, code: "illegal" });
    });
  });

  describe("a Scarlet Woman takes over the Demon the Assassin kills (PO decision 2026-12-02: the Imp, the Po and the Pukka)", () => {
    const rolesWith = (demon: string) => ["assassin", "scarletwoman", "chef", "empath", demon, "soldier", "monk"];
    it.each(["imp", "po", "pukka"])("the %s dies and the Scarlet Woman becomes that Demon in the same commit, is told, and the use is spent", (demon) => {
      const g = night(rolesWith(demon));
      const next = planned(kill(g, "p4"));
      expect(next.players.p4!.alive).toBe(false);
      expect(next.players.p1!.actualRole).toBe(demon);
      expect(next.players.p1!.shownRole).toBe(demon);
      expect(next.players.p1!.alive).toBe(true);
      expect(next.players.p0!.abilityUsed).toBe(true);
    });
    it("fewer than five alive: no takeover, the Demon just dies; a drunk Scarlet Woman does not take over either", () => {
      const four = patchPlayer(patchPlayer(patchPlayer(night(rolesWith("imp")), "p5", { alive: false }), "p6", { alive: false }), "p3", { alive: false });
      const next = planned(kill(four, "p4"));
      expect(next.players.p1!.actualRole).toBe("scarletwoman");
      const drunk = planned(kill(impair(night(rolesWith("imp")), "p1", "drunk"), "p4"));
      expect([drunk.players.p4!.alive, drunk.players.p1!.actualRole]).toEqual([false, "scarletwoman"]);
    });
    it("a Scarlet Woman the dying Pukka is poisoning stays the Storyteller's call (her impairment ends as the Pukka dies; the pages do not say)", () => {
      const roles = rolesWith("pukka");
      const n1 = planned(plan(proofGame(roles, "night", 1), request(proofGame(roles, "night", 1), "p4", "pukka", { target: pick(proofGame(roles, "night", 1), "p1") })));
      expect(kill({ ...n1, day: 3 }, "p4")).toMatchObject({ ok: false, code: "unsupported" });
    });
    it("a charged Po dies: the new Po (the Scarlet Woman) carries no charge; a Pukka with a pending victim: the new Pukka has none", () => {
      const roles = rolesWith("po");
      const g = night(roles);
      const charged = patchPlayer(g, "p4", { effects: [{ id: "c1", type: "poCharged", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 2 } } as never] });
      const next = planned(kill(charged, "p4"));
      expect(next.players.p1!.effects.some((effect) => effect.type === "poCharged")).toBe(false);
      const pk = rolesWith("pukka");
      const n1 = planned(plan(proofGame(pk, "night", 1), request(proofGame(pk, "night", 1), "p4", "pukka", { target: pick(proofGame(pk, "night", 1), "p3") })));
      const killed = planned(kill({ ...n1, day: 3 }, "p4"));
      expect(killed.players.p1!.actualRole).toBe("pukka");
      const manualPoisons = (g2: StorytellerLobbyRecord) => Object.values(g2.players).flatMap((q) => q.effects.filter((effect) => effect.type === "poisoned" && effect.sourceCharacter === "pukka" && effect.lifetime.kind === "manual" && effect.state === "active"
        && effect.sourceParticipant?.kind === "participant" && effect.sourceParticipant.participantId === killed.players.p1!.participantId));
      expect(manualPoisons(killed)).toHaveLength(0);
    });
    it("another Demon, or two Scarlet Women, stay the Storyteller's whole action; with no Scarlet Woman it is an ordinary death", () => {
      expect(kill(night(rolesWith("shabaloth")), "p4")).toMatchObject({ ok: false, code: "unsupported" });
      expect(kill(night(["assassin", "scarletwoman", "chef", "scarletwoman", "imp", "soldier", "monk"]), "p4")).toMatchObject({ ok: false, code: "unsupported" });
      expect(planned(kill(night(), "p4")).players.p4!.alive).toBe(false);
    });
  });

  it("a homebrew copy inherits nothing", () => {
    const g = night();
    expect(plan(g, request(g, "p0", "assassin", { target: pick(g, "p1") }), homebrewEnv("assassin"))).toMatchObject({ ok: false, code: "unsupported" });
  });
});

describe("Assassin and the Goon (the pages' two examples)", () => {
  const GOON = ["assassin", "goon", "chef", "fool", "imp", "soldier", "monk"];

  it("a working Assassin that chooses the Goon kills it, and the Goon turns evil", () => {
    const next = planned(kill(night(GOON), "p1"));
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p1!.actualAlignment).toBe("evil");
    expect(next.players.p0!.abilityUsed).toBe(true);
    // the rider still marks the Assassin drunk until dusk
    expect(next.players.p0!.effects.some((e) => e.type === "drunk" && e.sourceCharacter === "goon")).toBe(true);
  });

  it("an Assassin made drunk by something else that chooses the Goon leaves the Goon alive, but evil", () => {
    const g = impair(night(GOON), "p0", "drunk");
    const next = planned(kill(g, "p1"));
    expect(next.players.p1!.alive).toBe(true);
    expect(next.players.p1!.actualAlignment).toBe("evil");
    expect(next.players.p0!.abilityUsed).toBe(true);
  });

  it("the Goon the Assassin killed is not woken: 'Wake the Goon' is for a living Goon only", () => {
    const next = planned(kill(night(GOON), "p1"));
    expect(goonWakesTonight(next.players, next.history, next.day)).toEqual([]);
    const drunk = planned(kill(impair(night(GOON), "p0", "drunk"), "p1"));
    expect(goonWakesTonight(drunk.players, drunk.history, drunk.day)).toHaveLength(1);
  });
});

describe("Assassin: the extra death is judged with the Mayor already dead (review fix)", () => {
  it("a Tea Lady's neighbour who is only protected by the Mayor staying alive may be the extra death", () => {
    // p0 assassin, p1 mayor, p2 tealady, p3 chef, p4 imp, p5 empath, p6 monk: the Mayor dies, so the Tea Lady's living neighbour on that side is evil.
    const g = night(["assassin", "mayor", "tealady", "chef", "imp", "empath", "monk"]);
    const bounce = subjectId(MAYOR_BOUNCE, { playerId: "p1", participantId: g.players.p1!.participantId! });
    const replacement = subjectId(MAYOR_REPLACEMENT, { playerId: "p1", participantId: g.players.p1!.participantId! });
    const next = planned(plan(g, request(g, "p0", "assassin", { target: pick(g, "p1"), [bounce]: yes(true), [replacement]: pick(g, "p3") })));
    expect([next.players.p1!.alive, next.players.p3!.alive]).toEqual([false, false]);
  });
});
