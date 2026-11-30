// BM-2 follow-up: "mechanically alive". A Zombuul who registers as dead but lives on (a hidden life) keeps that life when a Pit-Hag or a
// Barber changes his character (PO ruling 2026-11-12: the hidden life belongs to the PLAYER). The new character's own ability then asks
// whether the holder is truly alive (`isTrulyAlive`), never the table's stored life. Counts, votes and public choices keep the table's life.
import { describe, expect, it } from "vitest";
import { bind, patchPlayer, pick, plan, planned, proofGame, proofQuery, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import { applyLifePlan, planLifeTransaction } from "@/stores/lifeResolution";
import { HIDDEN_LIFE, hasHiddenLife, isTrulyAlive } from "@/stores/lifeState";
import { projectLobbyToPublic, projectLobbyToSelfEnvelopeMap } from "@/stores/projections";
import { mayorBounceApplies, townsfolkInformationFalse } from "./characters/passiveRules";
import { scarletWomanSuccession } from "./characters/scarletWoman";
import { regurgitable } from "./characters/shabaloth";
import { BARBER_PLAYERS, haircutsTonight } from "./characters/barber";
import { participantStepKey } from "@/stores/nightProgress";
import { bureaucratActionEligibility, virginNominationOutcome } from "@/stores/voting";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { StorytellerGamePersistedSchema } from "@/stores/schemas";
import type { RoleId, STPlayerRecord, StorytellerLobbyRecord } from "@/stores/types";

const env = { registry: proofRegistry, script: proofScript };
const lifeRun = (g: StorytellerLobbyRecord, intents: Parameters<typeof planLifeTransaction>[1]["intents"]) => {
  const result = planLifeTransaction(g, { intents }, undefined, env);
  if (!result.ok) throw new Error(result.message);
  return result.changed ? applyLifePlan(g, result.plan) : g;
};
const ALIGNMENT: Record<string, "good" | "evil"> = { imp: "evil", poisoner: "evil", vortox: "evil", zombuul: "evil" };
/** What a Pit-Hag does to the player: a new character, same seat and same hidden life. */
const becomes = (g: StorytellerLobbyRecord, id: string, role: RoleId): StorytellerLobbyRecord =>
  patchPlayer(g, id, { actualRole: role, shownRole: role, ...(ALIGNMENT[role] ? { actualAlignment: ALIGNMENT[role] } : {}) });
/** p0 was the Zombuul: executed once (the table sees a death, the truth is a hidden life), then changed to `role`. */
function hiddenAs(role: RoleId, roles: RoleId[], phase: "day" | "night" = "day", day = 2): StorytellerLobbyRecord {
  const first = lifeRun(proofGame(["zombuul", ...roles], "day", day), [{ kind: "execution", playerId: "p0", outcome: "died" }]);
  expect(hasHiddenLife(first.players.p0!)).toBe(true);
  return becomes(phase === "night" ? { ...first, phase: "night", day: day + 1 } : first, "p0", role);
}
/** The control: the same seat, really dead (a poisoned Zombuul's execution gives no hidden life), same character. */
function reallyDeadAs(role: RoleId, roles: RoleId[], phase: "day" | "night" = "day", day = 2): StorytellerLobbyRecord {
  const base = proofGame(["zombuul", ...roles], "day", day);
  const poisoned = patchPlayer(base, "p0", { effects: [{ id: "fx-p", type: "poisoned", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "day", day } } as never] });
  const dead = lifeRun(poisoned, [{ kind: "execution", playerId: "p0", outcome: "died" }]);
  expect(isTrulyAlive(dead.players.p0!)).toBe(false);
  const cleaned = patchPlayer(dead, "p0", { effects: [] });
  return becomes(phase === "night" ? { ...cleaned, phase: "night", day: day + 1 } : cleaned, "p0", role);
}

describe("a hidden-life player after a character change is mechanically alive", () => {
  it("the selector: stored life dead, truth alive, and a character change changes neither", () => {
    const g = hiddenAs("chef", ["imp", "empath", "monk", "saint", "poisoner"]);
    expect(g.players.p0).toMatchObject({ alive: false, actualRole: "chef" });
    expect(isTrulyAlive(g.players.p0!)).toBe(true);
    expect(g.players.p0!.effects.filter((effect) => effect.type === HIDDEN_LIFE)).toHaveLength(1);
    expect(proofQuery(g).trulyAlive(bind(g, "p0"))).toEqual({ known: true, value: true });
    expect(proofQuery(g).isAlive(bind(g, "p0"))).toEqual({ known: true, value: false });
  });

  describe("Slayer (a Day ability of the living)", () => {
    const roles: RoleId[] = ["imp", "chef", "empath", "monk", "saint", "poisoner"];
    it("a hidden-life Slayer shoots: the Imp dies and the shot is spent", () => {
      const g = hiddenAs("slayer", roles);
      const next = planned(plan(g, request(g, "p0", "slayer", { target: pick(g, "p1") })));
      expect(next.players.p1!.alive).toBe(false);
      expect(next.players.p0!.abilityUsed).toBe(true);
    });
    it("a really dead Slayer still has no ability", () => {
      const g = reallyDeadAs("slayer", roles);
      expect(plan(g, request(g, "p0", "slayer", { target: pick(g, "p1") }))).toMatchObject({ ok: false });
    });
  });

  describe("death triggers wait for the real death (a player who lives on has not died)", () => {
    it("Moonchild: not applicable while he lives on, applicable once truly dead", () => {
      const live = hiddenAs("moonchild", ["imp", "chef", "empath", "monk", "saint"], "night");
      const result = plan(live, request(live, "p0", "moonchild", { target: pick(live, "p2") }));
      expect(result).toMatchObject({ ok: false });
      expect(JSON.stringify(result)).toMatch(/alive/i);
      const real = lifeRun(live, [{ kind: "death", playerId: "p0" }]);
      expect(isTrulyAlive(real.players.p0!)).toBe(false);
      expect(JSON.stringify(plan(real, request(real, "p0", "moonchild", { target: pick(real, "p2") })))).not.toMatch(/The Moonchild is alive/);
    });
    it("Klutz and Sweetheart: the same, and a Sweetheart's drunk is never placed by a living Sweetheart", () => {
      const klutz = hiddenAs("klutz", ["imp", "chef", "empath", "monk", "saint"]);
      expect(JSON.stringify(plan(klutz, request(klutz, "p0", "klutz", { klutzTarget: pick(klutz, "p2") })))).toMatch(/notApplicable|not applicable|learn they died|Dead players|alive/i);
      const sweet = hiddenAs("sweetheart", ["imp", "chef", "empath", "monk", "saint"]);
      expect(plan(sweet, request(sweet, "p0", "sweetheart", { sweetheartPlayer: pick(sweet, "p2") }))).toMatchObject({ ok: false });
      const real = lifeRun(sweet, [{ kind: "death", playerId: "p0" }]);
      expect(isTrulyAlive(real.players.p0!)).toBe(false);
    });
  });

  it("Imp star-pass: a Minion who lives on is an eligible successor", () => {
    const g = hiddenAs("poisoner", ["imp", "chef", "empath", "monk", "saint"], "night");
    const result = plan(g, request(g, "p1", "imp", { target: pick(g, "p1") }));
    // The only living Minion is the hidden-life player (the Poisoner): he becomes the Imp.
    const next = planned(result);
    expect(next.players.p1!.alive).toBe(false);
    expect(next.players.p0!.actualRole).toBe("imp");
    expect(isTrulyAlive(next.players.p0!)).toBe(true);
  });

  it("Mayor: a Mayor who lives on can be bounced", () => {
    const g = hiddenAs("mayor", ["imp", "chef", "empath", "monk", "saint"], "night");
    expect(mayorBounceApplies(proofQuery(g), bind(g, "p0"))).toBe(true);
    const dead = reallyDeadAs("mayor", ["imp", "chef", "empath", "monk", "saint"], "night");
    expect(mayorBounceApplies(proofQuery(dead), bind(dead, "p0"))).toBe(false);
  });

  it("Vortox: one who lives on still makes Townsfolk information false; a really dead one does not", () => {
    const g = hiddenAs("vortox", ["imp", "chef", "empath", "monk", "saint"], "night");
    expect(townsfolkInformationFalse(proofQuery(g), "chef")).toEqual({ known: true, value: true });
    const dead = reallyDeadAs("vortox", ["imp", "chef", "empath", "monk", "saint"], "night");
    expect(townsfolkInformationFalse(proofQuery(dead), "chef")).toEqual({ known: true, value: false });
  });

  it("Shabaloth: one who lives on may regurgitate; a really dead one may not", () => {
    const token = { id: "fx-c", type: "shabalothChosen", lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: "night", day: 2 } } as never;
    const build = (g: StorytellerLobbyRecord) => {
      const withVictim = patchPlayer(g, "p3", { alive: false, effects: [{ ...(token as object), sourceParticipant: { kind: "participant", ...bind(g, "p0") }, sourceCharacter: "shabaloth" } as never] });
      return { ...withVictim, phase: "night" as const, day: 3 };
    };
    const live = build(hiddenAs("shabaloth", ["imp", "chef", "empath", "monk", "saint"], "night", 2));
    expect(regurgitable(proofQuery(live), bind(live, "p0")).map((entry) => entry.target.playerId)).toEqual(["p3"]);
    const dead = build(reallyDeadAs("shabaloth", ["imp", "chef", "empath", "monk", "saint"], "night", 2));
    expect(regurgitable(proofQuery(dead), bind(dead, "p0"))).toEqual([]);
  });

  it("Barber: a Barber who lives on gets no haircut; and a Barber's swap of a hidden-life player keeps the hidden life and gives the new character's first-night step", () => {
    const g = hiddenAs("barber", ["imp", "chef", "empath", "monk", "saint"], "night");
    expect(haircutsTonight(proofQuery(g), bind(g, "p0"))).toBe(false);
    // The real Barber (p5) died tonight; the Demon swaps the hidden-life player (p0, a Poisoner) with the Chef (p2).
    const base = hiddenAs("poisoner", ["imp", "chef", "empath", "monk", "barber"], "night");
    const killed = planned(plan(base, request(base, "p1", "imp", { target: pick(base, "p5") })));
    const swapped = planned(plan(killed, request(killed, "p5", "barber", { [BARBER_PLAYERS]: pick(killed, "p0", "p2") }, { invocationPath: "nightTrigger", withStep: true, completeStep: true })));
    expect(swapped.players.p0).toMatchObject({ actualRole: "chef", alive: false });
    expect(isTrulyAlive(swapped.players.p0!)).toBe(true);
    expect(swapped.players.p0!.effects.filter((effect) => effect.type === HIDDEN_LIFE && effect.state === "active")).toHaveLength(1);
    // He lives on, so he learns his new first-night information tonight.
    expect(swapped.nightProgress[`${swapped.day}:${participantStepKey(swapped.players.p0!.participantId!, "chef")}`]?.status).toBe("pending");
  });

  it("the hidden life is never exposed by the change: public and self projections are identical to a really dead seat's", () => {
    for (const phase of ["day", "night"] as const) {
      const g = hiddenAs("slayer", ["imp", "chef", "empath", "monk", "saint"], phase);
      const stripped: StorytellerLobbyRecord = { ...g, players: Object.fromEntries(Object.entries(g.players).map(([id, p]) => [id, { ...p, effects: (p as STPlayerRecord).effects.filter((effect) => effect.type !== HIDDEN_LIFE) }])) };
      expect(projectLobbyToPublic(g, {})).toEqual(projectLobbyToPublic(stripped, {}));
      expect(projectLobbyToSelfEnvelopeMap(g, proofRegistry)).toEqual(projectLobbyToSelfEnvelopeMap(stripped, proofRegistry));
      expect(JSON.stringify(projectLobbyToPublic(g, {}))).not.toContain(HIDDEN_LIFE);
    }
  });
});

describe("the same selector reaches every character whose ability needs its holder alive", () => {
  const others: RoleId[] = ["imp", "chef", "empath", "monk", "saint"];
  it("Virgin: a Virgin who lives on is still a Virgin the first time he is nominated; a really dead one is not", () => {
    const g = hiddenAs("virgin", others);
    expect(virginNominationOutcome(g, bind(g, "p2"), bind(g, "p0"), env).kind).toBe("trigger");
    const dead = reallyDeadAs("virgin", others);
    expect(virginNominationOutcome(dead, bind(dead, "p2"), bind(dead, "p0"), env).kind).toBe("manual");
  });
  it("Bureaucrat: eligibility follows mechanical life", () => {
    const g = hiddenAs("bureaucrat", others, "night");
    expect(bureaucratActionEligibility(g, bind(g, "p0"), env).known).toBe(true);
    const dead = reallyDeadAs("bureaucrat", others, "night");
    expect(bureaucratActionEligibility(dead, bind(dead, "p0"), env).known).toBe(false);
  });
  it("Scarlet Woman: one who lives on takes over when the Demon dies with five or more alive at the table", () => {
    const roles: RoleId[] = ["imp", "chef", "slayer", "monk", "saint", "empath"];
    const g = hiddenAs("scarletwoman", roles);
    expect(Object.values(g.players).filter((p) => p.alive).length).toBe(6);
    expect(scarletWomanSuccession(proofQuery(g), bind(g, "p1"))).toMatchObject({ kind: "successor", target: bind(g, "p0") });
    const dead = reallyDeadAs("scarletwoman", roles);
    expect(scarletWomanSuccession(proofQuery(dead), bind(dead, "p1"))).toEqual({ kind: "none" });
  });
  it("Scarlet Woman: a Zombuul who lives on is still a living Demon, so the Imp's death is not an automatic succession", () => {
    const g = hiddenAs("zombuul", ["imp", "scarletwoman", "chef", "monk", "saint", "empath"]);
    expect(scarletWomanSuccession(proofQuery(g), bind(g, "p1"))).toMatchObject({ kind: "manual" });
  });
  it("the Night order: a Lunatic who lives on is handled, a really dead one is not", () => {
    const keys = (g: StorytellerLobbyRecord) => computeNightOrder(g.players, g.seatOrder, proofScript, false, g).map((step) => step.stepKey).filter((key) => key.startsWith("lunaticTargets"));
    const rowFor = (g: StorytellerLobbyRecord) => computeNightOrder(g.players, g.seatOrder, proofScript, false, g).some((step) => step.kind === "player" && step.playerId === "p0");
    expect(rowFor(hiddenAs("poisoner", others, "night"))).toBe(true);
    expect(rowFor(reallyDeadAs("poisoner", others, "night"))).toBe(false);
    expect(keys(hiddenAs("lunatic", others, "night"))).toHaveLength(1);
    expect(keys(reallyDeadAs("lunatic", others, "night"))).toHaveLength(0);
  });
  it("a reloaded game keeps the hidden life and the new character together", () => {
    const g = hiddenAs("slayer", others);
    const parsed = StorytellerGamePersistedSchema.parse(JSON.parse(JSON.stringify(g)));
    expect(parsed.players.p0).toMatchObject({ actualRole: "slayer", alive: false });
    expect(isTrulyAlive(parsed.players.p0 as never)).toBe(true);
  });
});
