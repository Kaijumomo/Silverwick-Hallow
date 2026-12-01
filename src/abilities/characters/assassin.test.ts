// @vitest-environment node
// BM-5a -- the Assassin (Bad Moon Rising). https://wiki.bloodontheclocktower.com/Assassin
import { describe, expect, it } from "vitest";
import { homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, request } from "@/test/proofFixtures";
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

  it("a working Mayor goes by hand (the Mayor may have another player die instead)", () => {
    const g = night(["assassin", "mayor", "chef", "empath", "imp", "soldier", "monk"]);
    expect(kill(g, "p1")).toMatchObject({ ok: false, code: "unsupported" });
    // a drunk Mayor simply dies
    const drunk = impair(g, "p1", "drunk");
    expect(planned(kill(drunk, "p1")).players.p1!.alive).toBe(false);
  });

  it("killing the Imp while a Scarlet Woman could take over goes by hand; with none it is an ordinary death", () => {
    const withWoman = night(["assassin", "scarletwoman", "chef", "empath", "imp", "soldier", "monk"]);
    expect(kill(withWoman, "p4")).toMatchObject({ ok: false, code: "unsupported" });
    expect(planned(kill(night(), "p4")).players.p4!.alive).toBe(false);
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
