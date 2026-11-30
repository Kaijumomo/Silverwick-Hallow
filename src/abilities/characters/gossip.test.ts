// @vitest-environment node
// BM-3b -- the Gossip ("Each day, you may make a public statement. Tonight, if it was true, a player dies"): the Storyteller's True/False on
// the Day row is a game-rule fact; the Night card reads it through the shared death gate.
import { describe, expect, it } from "vitest";
import { CANONICAL_ABILITY_SEMANTICS, resolveAbilitySemantics } from "@/abilities/semantics";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { GOSSIP_FALSE_STATEMENT, GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import { gossipStatement } from "./gossip";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 gossip, p1 imp, p2 chef, p3 monk, p4 empath, p5 saint, p6 poisoner
const ROLES = ["gossip", "imp", "chef", "monk", "empath", "saint", "poisoner"];
/** The Night after Day 1 carries day 2; the statement was made on Day 1 and expires when Day 2 begins. */
const fact = (g: StorytellerLobbyRecord, who: string, type: string, day = 1) => ({
  type, recordedAt: { phase: "day" as const, day }, expiresAt: { phase: "day" as const, day: day + 1 },
  provenance: { sourceCharacter: "gossip", sourceParticipant: { kind: "participant" as const, playerId: who, participantId: g.players[who]!.participantId!, nameAtTime: g.players[who]!.name } },
});
const night = (type: string | null = GOSSIP_TRUE_STATEMENT, day = 2) => {
  const g = proofGame(ROLES, "night", day);
  return type ? { ...g, gameRuleFacts: [fact(g, "p0", type, day - 1)] as never } : g;
};
const protect = (g: StorytellerLobbyRecord, id: string, type: string) =>
  patchPlayer(g, id, { effects: [...g.players[id]!.effects, { id: `fx-${type}`, type, lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: g.phase, day: g.day } } as never] });

describe("Gossip -- BM-3b", () => {
  it("is a verified guided wake now, never offered to a homebrew reuse of the id", () => {
    expect(CANONICAL_ABILITY_SEMANTICS.has("gossip")).toBe(true);
    expect(resolveAbilitySemantics("gossip", proofRegistry)).toMatchObject({ kind: "supported" });
    const g = night();
    expect(plan(g, request(g, "p0", "gossip", { target: pick(g, "p2") }), homebrewEnv("gossip"))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("reads only this Gossip's own fact, recorded on a Day", () => {
    const g = night();
    expect(gossipStatement(g, g.players.p0!.participantId!)).toBe("true");
    expect(gossipStatement(g, g.players.p2!.participantId!)).toBeNull();
    expect(gossipStatement(night(GOSSIP_FALSE_STATEMENT), g.players.p0!.participantId!)).toBe("false");
    expect(gossipStatement(night(null), g.players.p0!.participantId!)).toBeNull();
  });

  it("a true statement: the chosen player dies, with the Gossip's own DEAD token, a Night death with the Gossip as its source", () => {
    const g = night();
    const next = planned(plan(g, request(g, "p0", "gossip", { target: pick(g, "p2") })));
    expect(next.players.p2!.alive).toBe(false);
    expect(next.players.p2!.reminders.map((reminder) => [reminder.label, reminder.sourceCharacter])).toEqual([["Dead", "gossip"]]);
    expect(next.lifeEventWindow.events).toHaveLength(1);
    expect(next.lifeEventWindow.events[0]).toMatchObject({ kind: "death", subject: { participantId: g.players.p2!.participantId }, moment: { phase: "night", day: 2 } });
    expect(JSON.stringify(next.history)).toContain("gossip");
    expect(next.players.p0!.alive).toBe(true);
  });

  it("no statement, or a false one: the Gossip does not wake and nobody dies", () => {
    for (const type of [null, GOSSIP_FALSE_STATEMENT]) {
      const g = night(type);
      expect(plan(g, request(g, "p0", "gossip", { target: pick(g, "p2") }))).toMatchObject({ ok: false, code: "notApplicable" });
    }
  });

  it("another Gossip's statement never counts", () => {
    const g = night(null);
    const other = { ...g, gameRuleFacts: [fact(g, "p2", GOSSIP_TRUE_STATEMENT)] as never };
    expect(plan(other, request(other, "p0", "gossip", { target: pick(other, "p3") }))).toMatchObject({ ok: false, code: "notApplicable" });
  });

  it("a drunk or poisoned Gossip tonight: the choice is simulated and nobody dies (the statement still stood)", () => {
    for (const type of ["poisoned", "drunk"]) {
      const g = impair(night(), "p0", type);
      expect(plan(g, request(g, "p0", "gossip", { target: pick(g, "p2") }))).toMatchObject({ ok: true, changed: false });
    }
  });

  it("a Gossip who was impaired when speaking but is healthy tonight still kills (only tonight's state matters)", () => {
    const g = night();
    expect(planned(plan(g, request(g, "p0", "gossip", { target: pick(g, "p4") }))).players.p4!.alive).toBe(false);
  });

  it("a protected target survives (an Innkeeper's protection); the Monk protects only from the Demon", () => {
    const safe = protect(night(), "p2", "cannotDie");
    expect(plan(safe, request(safe, "p0", "gossip", { target: pick(safe, "p2") }))).toMatchObject({ ok: true, changed: false });
    const monk = protect(night(), "p2", "safeFromDemon");
    expect(planned(plan(monk, request(monk, "p0", "gossip", { target: pick(monk, "p2") }))).players.p2!.alive).toBe(false);
  });

  it("a dead target is refused; a dead Gossip, and anyone else's request, are refused", () => {
    const deadTarget = patchPlayer(night(), "p2", { alive: false });
    expect(plan(deadTarget, request(deadTarget, "p0", "gossip", { target: pick(deadTarget, "p2") }))).toMatchObject({ ok: false });
    const deadGossip = patchPlayer(night(), "p0", { alive: false });
    expect(plan(deadGossip, request(deadGossip, "p0", "gossip", { target: pick(deadGossip, "p2") }))).toMatchObject({ ok: false });
    const g = night();
    expect(plan(g, request(g, "p2", "gossip", { target: pick(g, "p3") }))).toMatchObject({ ok: false });
  });

  it("the Gossip may choose themselves or the Demon: the shared gate decides, never a guess", () => {
    const g = night();
    expect(planned(plan(g, request(g, "p0", "gossip", { target: pick(g, "p0") }))).players.p0!.alive).toBe(false);
    expect(planned(plan(g, request(g, "p0", "gossip", { target: pick(g, "p1") }))).players.p1!.alive).toBe(false);
  });

  it("a Scarlet Woman succession is the Storyteller's judgment: not guessed", () => {
    const g0 = proofGame(["gossip", "imp", "chef", "monk", "empath", "scarletwoman", "poisoner"], "night", 2);
    const g = { ...g0, gameRuleFacts: [fact(g0, "p0", GOSSIP_TRUE_STATEMENT)] as never };
    expect(plan(g, request(g, "p0", "gossip", { target: pick(g, "p1") }))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("two living Gossips stay by hand", () => {
    const g0 = proofGame(["gossip", "imp", "chef", "gossip", "empath", "saint", "poisoner"], "night", 2);
    const g = { ...g0, gameRuleFacts: [fact(g0, "p0", GOSSIP_TRUE_STATEMENT)] as never };
    expect(plan(g, request(g, "p0", "gossip", { target: pick(g, "p2") }))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("the fact is gone when the next Day begins (it expires at the next Day)", () => {
    const g = night();
    const nextDay = { ...g, phase: "day" as const, day: 2 };
    expect(gossipStatement(nextDay, g.players.p0!.participantId!)).toBeNull();
  });

  it("night order: a Gossip row only from Night 2, only for a living Gossip", () => {
    const rows = (g: StorytellerLobbyRecord, isFirst: boolean) =>
      computeNightOrder(g.players, g.seatOrder, proofScript, isFirst, g).filter((row) => row.kind === "player" && row.effectiveRoleId === "gossip");
    expect(rows(night(), false)).toHaveLength(1);
    expect(rows(night(), true)).toHaveLength(0);
    expect(rows(patchPlayer(night(), "p0", { alive: false }), false)).toHaveLength(0);
  });
});
