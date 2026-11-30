// @vitest-environment node
// BM-3a -- the Tinker ("You might die at any time"): the Storyteller's own tap on the Tinker's seat, Day or Night, through the shared death gate.
import { describe, expect, it } from "vitest";
import { CANONICAL_ABILITY_SEMANTICS, resolveAbilitySemantics } from "@/abilities/semantics";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { isDeathEvent } from "@/stores/lifeEvents";
import { homebrewEnv, impair, patchPlayer, pick, plan, planned, proofGame, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 tinker, p1 imp, p2 chef, p3 monk, p4 empath, p5 saint, p6 poisoner
const ROLES = ["tinker", "imp", "chef", "monk", "empath", "saint", "poisoner"];
const day = () => proofGame(ROLES, "day", 2);
const night = () => proofGame(ROLES, "night", 2);
const protect = (g: StorytellerLobbyRecord, id: string, type: string) =>
  patchPlayer(g, id, { effects: [...g.players[id]!.effects, { id: `fx-${type}`, type, lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: g.phase, day: g.day } } as never] });

describe("Tinker -- BM-3a", () => {
  it("is a verified guided procedure now (no longer verified Manual), never offered to a homebrew reuse of the id", () => {
    expect(CANONICAL_ABILITY_SEMANTICS.has("tinker")).toBe(true);
    expect(resolveAbilitySemantics("tinker", proofRegistry)).toMatchObject({ kind: "supported" });
    const homebrew = plan(day(), request(day(), "p0", "tinker"), homebrewEnv("tinker"));
    expect(homebrew).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("Day: a working, unprotected Tinker dies; one Life event, a death (not an execution), no token, the Day goes on", () => {
    const g = day();
    const next = planned(plan(g, request(g, "p0", "tinker")));
    expect(next.players.p0!.alive).toBe(false);
    expect(next.phase).toBe("day");
    const events = next.lifeEventWindow.events;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "death", subject: { participantId: g.players.p0!.participantId }, actualRoleAtEvent: "tinker" });
    expect(events.some((event) => event.kind === "execution")).toBe(false);
    expect(next.players.p0!.reminders).toHaveLength(0);
    // The death's provenance names the Tinker.
    expect(JSON.stringify(next.history)).toContain("tinker");
  });

  it("Night: dies, the Tinker's own official DEAD token is placed, the death is a Night event", () => {
    const g = night();
    const next = planned(plan(g, request(g, "p0", "tinker")));
    expect(next.players.p0!.alive).toBe(false);
    expect(next.players.p0!.reminders.map((reminder) => [reminder.label, reminder.sourceCharacter])).toEqual([["Dead", "tinker"]]);
    expect(next.lifeEventWindow.events[0]).toMatchObject({ kind: "death", moment: { phase: "night", day: 2 } });
  });

  it("First night too: the Tinker may die at any time", () => {
    const g = proofGame(ROLES, "night", 1);
    expect(planned(plan(g, request(g, "p0", "tinker"))).players.p0!.alive).toBe(false);
  });

  it("a protected Tinker does not die: an Innkeeper's protection (cannotDie) changes nothing", () => {
    for (const phase of ["day", "night"] as const) {
      const g = protect(proofGame(ROLES, phase, 2), "p0", "cannotDie");
      const result = plan(g, request(g, "p0", "tinker"));
      expect(result).toMatchObject({ ok: true, changed: false });
    }
  });

  it("the Monk protects only from the Demon: a Monk-safe Tinker still dies from their own ability", () => {
    const g = protect(night(), "p0", "safeFromDemon");
    expect(planned(plan(g, request(g, "p0", "tinker"))).players.p0!.alive).toBe(false);
  });

  it("a drunk or poisoned Tinker does not die from the ability", () => {
    for (const type of ["poisoned", "drunk"]) {
      const g = impair(day(), "p0", type);
      expect(plan(g, request(g, "p0", "tinker"))).toMatchObject({ ok: true, changed: false });
    }
  });

  it("protection that cannot be read (a generic Protected marker) keeps the whole action the Storyteller's: nothing is guessed", () => {
    const g = protect(night(), "p0", "protected");
    expect(plan(g, request(g, "p0", "tinker"))).toMatchObject({ ok: false, code: "unsupported" });
    expect(g.players.p0!.alive).toBe(true);
  });

  it("a dead Tinker, a Drunk who believes they are the Tinker, and anyone else's request are refused", () => {
    const dead = patchPlayer(day(), "p0", { alive: false });
    expect(plan(dead, request(dead, "p0", "tinker"))).toMatchObject({ ok: false });
    const drunk = proofGame(["drunk", "imp", "chef", "monk", "empath", "saint", "poisoner"], "day", 2);
    const believing = patchPlayer(drunk, "p0", { shownRole: "tinker" });
    expect(plan(believing, request(believing, "p0", "tinker"))).toMatchObject({ ok: true, changed: false });
    expect(believing.players.p0!.alive).toBe(true);
    const g = day();
    expect(plan(g, request(g, "p2", "tinker"))).toMatchObject({ ok: false });
  });

  it("the Tinker kills nobody else: a stray choice changes nothing but the Tinker", () => {
    const g = day();
    const next = planned(plan(g, request(g, "p0", "tinker", { target: pick(g, "p2") })));
    expect(Object.values(next.players).filter((player) => !player.alive).map((player) => player.id)).toEqual(["p0"]);
  });

  it("has no night row and no card on any night, alive or dead", () => {
    for (const isFirst of [true, false]) {
      const g = night();
      const rows = computeNightOrder(g.players, g.seatOrder, proofScript, isFirst, g);
      expect(rows.filter((row) => row.kind === "player" && row.effectiveRoleId === "tinker")).toHaveLength(0);
    }
    const dead = patchPlayer(night(), "p0", { alive: false });
    expect(computeNightOrder(dead.players, dead.seatOrder, proofScript, false, dead).some((row) => row.kind === "player" && row.effectiveRoleId === "tinker")).toBe(false);
  });

  it("a Day Tinker death feeds the Godfather and the Zombuul's gate through the Life Event Window", () => {
    const g = day();
    const next = planned(plan(g, request(g, "p0", "tinker")));
    const window = next.lifeEventWindow.events.filter((event) => isDeathEvent(event) && event.moment.phase === "day" && event.moment.day === 2);
    expect(window).toHaveLength(1);
  });

  it("Undo: one commit (the whole change is one plan; refusing a repeat on a dead Tinker)", () => {
    const g = day();
    const next = planned(plan(g, request(g, "p0", "tinker")));
    expect(plan(next, request(next, "p0", "tinker"))).toMatchObject({ ok: false });
  });

  it("the card rule: a Pit-Hag night makes the Tinker's death the Storyteller's judgment (never forced)", () => {
    const g = { ...night(), gameRuleFacts: [{ type: "pitHagArbitraryDeaths", recordedAt: { phase: "night" as const, day: 2 }, expiresAt: { phase: "day" as const, day: 2 } }] };
    expect(plan(g, request(g, "p0", "tinker"))).toMatchObject({ ok: false, code: "unsupported", message: expect.stringMatching(/arbitrary/) });
  });
});
