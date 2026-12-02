// @vitest-environment node
// BM-3d -- the Grandmother's linked death ("If the Demon kills them, you die too"): ONE shared rider on every Demon's actual kill, in the same
// plan as the kill. https://wiki.bloodontheclocktower.com/Grandmother
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordedDeathCause } from "@/abilities/invocation";
import { GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { grandchildIntents } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { isDeathEvent } from "@/stores/lifeEvents";
import { StorytellerGamePersistedSchema } from "@/stores/schemas";
import { bind, impair, patchPlayer, pick, plan, planned, proofGame, proofQuery, proofRegistry, request, yes } from "@/test/proofFixtures";
import { choiceId } from "./alhadikhia";
import { MAYOR_BOUNCE, MAYOR_REPLACEMENT } from "./imp";
import { subjectId } from "./shared";
import type { AbilityInputs } from "@/abilities/semantics";
import type { EffectRecord, StorytellerLobbyRecord } from "@/stores/types";

// p0 Demon, p1 monk, p2 grandmother (GM), p3 chef (the Grandchild, GC), p4 empath, p5 saint, p6 washerwoman. The Demon's neighbours are the monk and the
// washerwoman, so the No Dashii's poison never lands on the Grandmother.
const GM = "p2", GC = "p3";
const filler = ["monk", "grandmother", "chef", "empath", "saint", "washerwoman"];
const teamOf = (roleId: string) => proofRegistry.get(roleId)?.type;
function table(demon: string, over: Partial<{ day: number; roles: string[] }> = {}): StorytellerLobbyRecord {
  let g = proofGame(over.roles ?? [demon, ...filler], "night", over.day ?? 2);
  for (const id of g.seatOrder) g = patchPlayer(g, id, { packetEpoch: `epoch-${id}` });
  return g;
}
function withGrandchild(g: StorytellerLobbyRecord, gc = GC, gm = GM): StorytellerLobbyRecord {
  const built = grandchildIntents(g, bind(g, gm), bind(g, gc), teamOf);
  if (!built.ok) throw new Error(built.message);
  const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => `h-${gc}`, effectId: () => `fx-${gc}` });
  if (!result.ok || !result.changed) throw new Error("not a changing plan");
  return applyEffectPlan(g, result.plan);
}
const protect = (g: StorytellerLobbyRecord, id: string, type: string) =>
  patchPlayer(g, id, { effects: [...g.players[id]!.effects, { id: `fx-${type}-${id}`, type, lifetime: { kind: "manual" }, state: "active", expiry: { kind: "none" }, appliedAt: { phase: g.phase, day: g.day } } as EffectRecord] });

/** Every Demon's own action that kills the Grandchild, as the production request. */
const KILLS: Record<string, (g: StorytellerLobbyRecord) => AbilityInputs> = {
  imp: (g) => ({ target: pick(g, GC) }),
  zombuul: (g) => ({ target: pick(g, GC) }),
  vortox: (g) => ({ target: pick(g, GC) }),
  nodashii: (g) => ({ target: pick(g, GC) }),
  fanggu: (g) => ({ target: pick(g, GC) }),
  vigormortis: (g) => ({ target: pick(g, GC) }),
  shabaloth: (g) => ({ targets: pick(g, GC, "p4") }),
  po: (g) => ({ target: pick(g, GC), triple: pick(g) }),
  alhadikhia: (g) => ({ chosen: pick(g, GC, "p4", "p5"),
    [choiceId(0, bind(g, GC))]: yes(false), [choiceId(1, bind(g, "p4"))]: yes(true), [choiceId(2, bind(g, "p5"))]: yes(true) }),
};
/** Who else the same action kills besides the Grandchild and the Grandmother. */
const ALSO: Record<string, string[]> = { shabaloth: ["p4"] };
const events = (g: StorytellerLobbyRecord) => g.lifeEventWindow.events.filter(isDeathEvent);
const DEAD = (g: StorytellerLobbyRecord, id: string) => g.players[id]!.reminders.filter((reminder) => reminder.label === "Dead").map((reminder) => reminder.sourceCharacter);
describe("Grandmother rider -- every Demon's kill", () => {
  for (const demon of Object.keys(KILLS)) {
    it(`${demon}: killing the Grandchild kills the Grandmother in the same plan; her death is recorded under her, with her own DEAD token`, () => {
      const g = withGrandchild(table(demon));
      const result = plan(g, request(g, "p0", demon, KILLS[demon]!(g)));
      const next = planned(result);
      expect(next.players[GC]!.alive).toBe(false);
      expect(next.players[GM]!.alive).toBe(false);
      const deaths = events(next);
      expect(deaths.map((event) => event.subject.playerId).sort()).toEqual([GC, GM, ...(ALSO[demon] ?? [])].sort());
      const grandchild = deaths.find((event) => event.subject.playerId === GC)!;
      const grandmother = deaths.find((event) => event.subject.playerId === GM)!;
      expect(grandchild.provenance).toMatchObject({ sourceCharacter: demon });
      expect(grandmother.provenance).toMatchObject({ sourceCharacter: "grandmother", sourceParticipant: expect.objectContaining({ playerId: GM }) });
      // The victim's death comes first, then hers.
      expect(deaths.indexOf(grandmother)).toBeGreaterThan(deaths.indexOf(grandchild));
      expect(DEAD(next, GM)).toEqual(["grandmother"]);
      // The victim keeps the Demon's own tokens (none for Al-Hadikhia, whose chosen players are not marked).
      expect(DEAD(next, GC).every((source) => source === demon)).toBe(true);
      expect(StorytellerGamePersistedSchema.safeParse(JSON.parse(JSON.stringify(next))).success).toBe(true);
      // A Sage's trigger: the Grandchild's death is a Demon's, the Grandmother's is not.
      const query = proofQuery(next);
      expect(recordedDeathCause(query, grandchild)).toMatchObject({ kind: "demon" });
      expect(recordedDeathCause(query, grandmother)).toEqual({ kind: "other" });
    });

    it(`${demon}: with no Grandchild marked, only the victim dies`, () => {
      const g = table(demon);
      const next = planned(plan(g, request(g, "p0", demon, KILLS[demon]!(g))));
      expect(next.players[GM]!.alive).toBe(true);
      expect(events(next).map((event) => event.subject.playerId).sort()).toEqual([GC, ...(ALSO[demon] ?? [])].sort());
    });
  }
});

describe("Grandmother rider -- the rules", () => {
  const imp = () => withGrandchild(table("imp"));
  const killGrandchild = (g: StorytellerLobbyRecord) => plan(g, request(g, "p0", "imp", { target: pick(g, GC) }));

  it("a drunk or poisoned Grandmother does not die with her Grandchild (page example 3)", () => {
    for (const type of ["drunk", "poisoned"]) {
      const next = planned(killGrandchild(impair(imp(), GM, type)));
      expect(next.players[GC]!.alive).toBe(false);
      expect(next.players[GM]!.alive).toBe(true);
    }
  });

  it("a dead Grandmother adds nothing", () => {
    const g = patchPlayer(imp(), GM, { alive: false });
    expect(events(planned(killGrandchild(g))).map((event) => event.subject.playerId)).toEqual([GC]);
  });

  it("a protected Grandchild does not die, so nothing links (the Monk's protection, or an Innkeeper's)", () => {
    for (const type of ["safeFromDemon", "cannotDie"]) {
      expect(killGrandchild(protect(imp(), GC, type))).toMatchObject({ ok: true, changed: false });
    }
  });

  it("a protected Grandmother lives: the Innkeeper's protection holds; the Monk's (Demon only) does not, her death is not the Demon's", () => {
    const kept = planned(killGrandchild(protect(imp(), GM, "cannotDie")));
    expect(kept.players[GC]!.alive).toBe(false);
    expect(kept.players[GM]!.alive).toBe(true);
    expect(planned(killGrandchild(protect(imp(), GM, "safeFromDemon"))).players[GM]!.alive).toBe(false);
  });

  it("a protection nobody can read (a generic Protected marker) keeps the whole action the Storyteller's", () => {
    expect(killGrandchild(protect(imp(), GM, "protected"))).toMatchObject({ ok: false, code: "unsupported", message: expect.stringMatching(/Protected marker/) });
  });

  it("another death of the Grandchild never links: the Gossip's", () => {
    let g = table("imp", { roles: ["gossip", "monk", "grandmother", "chef", "empath", "saint", "washerwoman"] });
    g = withGrandchild(g, GC, GM);
    const fact = { type: GOSSIP_TRUE_STATEMENT, recordedAt: { phase: "day" as const, day: 1 }, expiresAt: { phase: "day" as const, day: 2 },
      provenance: { sourceCharacter: "gossip", sourceParticipant: { kind: "participant" as const, playerId: "p0", participantId: g.players.p0!.participantId!, nameAtTime: "Player 0" } } };
    g = { ...g, gameRuleFacts: [fact] as never };
    const next = planned(plan(g, request(g, "p0", "gossip", { target: pick(g, GC) })));
    expect(next.players[GC]!.alive).toBe(false);
    expect(next.players[GM]!.alive).toBe(true);
  });

  it("a Mayor's bounce onto the Grandchild is a Demon's kill: the Grandmother dies too", () => {
    const g = withGrandchild(table("imp", { roles: ["imp", "monk", "grandmother", "chef", "mayor", "saint", "washerwoman"] }));
    const next = planned(plan(g, request(g, "p0", "imp", { target: pick(g, "p4"),
      [subjectId(MAYOR_BOUNCE, bind(g, "p4"))]: yes(true), [subjectId(MAYOR_REPLACEMENT, bind(g, "p4"))]: pick(g, GC) })));
    expect(next.players[GC]!.alive).toBe(false);
    expect(next.players[GM]!.alive).toBe(false);
    expect(next.players.p4!.alive).toBe(true);
  });

  it("a Grandchild who is no longer good: the page is silent, so the whole action is the Storyteller's (nothing is guessed, the Grandchild still dies by hand)", () => {
    const g = patchPlayer(imp(), GC, { actualAlignment: "evil" });
    expect(killGrandchild(g)).toMatchObject({ ok: false, code: "unsupported", message: expect.stringMatching(/does not say/) });
    expect(g.players[GC]!.alive).toBe(true);
  });

  it("a Grandmother whose identity changed (a Pit-Hag, a new epoch) is no Grandmother: her old marker links nothing", () => {
    expect(planned(killGrandchild(patchPlayer(imp(), GM, { packetEpoch: "new-epoch" }))).players[GM]!.alive).toBe(true);
  });

  it("Shabaloth: the Grandchild and the Grandmother both chosen, in either order, die once each with no duplicate", () => {
    const g = withGrandchild(table("shabaloth"));
    for (const order of [[GC, GM], [GM, GC]]) {
      const next = planned(plan(g, request(g, "p0", "shabaloth", { targets: pick(g, ...order) })));
      expect(next.players[GM]!.alive).toBe(false);
      expect(next.players[GC]!.alive).toBe(false);
      expect(events(next).map((event) => event.subject.playerId).sort()).toEqual([GM, GC]);
    }
  });

  it("Shabaloth: the Grandmother's death sits between the two attacks, so the second is judged after both", () => {
    const g = withGrandchild(table("shabaloth"));
    const next = planned(plan(g, request(g, "p0", "shabaloth", { targets: pick(g, GC, "p4") })));
    expect(events(next).map((event) => event.subject.playerId)).toEqual([GC, GM, "p4"]);
  });

  it("Shabaloth: the Grandchild dies first (the Grandmother with them), then a Fool with an unused ability survives the second attack: one plan, nothing rejected as a repeat death (Codex, PR #55)", () => {
    const g = withGrandchild(table("shabaloth", { roles: ["shabaloth", "monk", "grandmother", "chef", "fool", "saint", "washerwoman"] }));
    const next = planned(plan(g, request(g, "p0", "shabaloth", { targets: pick(g, GC, "p4") })));
    expect(events(next).map((event) => event.subject.playerId)).toEqual([GC, GM]);
    expect(next.players.p4!.alive).toBe(true);
    expect(next.players.p4!.abilityUsed).toBe(true);
  });

  it("Al-Hadikhia: a Grandmother who is one of the three chosen is by hand (her life or death would be decided twice)", () => {
    const g = withGrandchild(table("alhadikhia"));
    const inputs = { chosen: pick(g, GC, GM, "p5"),
      [choiceId(0, bind(g, GC))]: yes(false), [choiceId(1, bind(g, GM))]: yes(true), [choiceId(2, bind(g, "p5"))]: yes(true) };
    expect(plan(g, request(g, "p0", "alhadikhia", inputs))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("a Sailor Grandchild: sober, they cannot die from the Demon so no link forms; drunk, they die and the Grandmother with them", () => {
    const sailor = withGrandchild(table("imp", { roles: ["imp", "monk", "grandmother", "sailor", "empath", "saint", "washerwoman"] }));
    expect(killGrandchild(sailor)).toMatchObject({ ok: true, changed: false });
    expect(sailor.players[GM]!.alive).toBe(true);
    const drunk = planned(killGrandchild(impair(sailor, GC, "drunk")));
    expect(drunk.players[GC]!.alive).toBe(false);
    expect(drunk.players[GM]!.alive).toBe(false);
  });

  it("an impaired Demon kills nobody, so nothing links", () => {
    expect(killGrandchild(impair(imp(), "p0", "poisoned"))).toMatchObject({ ok: true, changed: false });
  });
});

describe("Grandmother rider -- architecture: no Demon kill skips it", () => {
  const dir = join(__dirname);
  const source = (file: string) => readFileSync(join(dir, file), "utf8");
  const files = readdirSync(dir).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  /** Calls of the shared death gate whose cause is the Demon's. */
  const demonAttempts = (text: string) => (text.match(/deathAttempt\([^;]*?"demon"/g) ?? []).length;
  const DEMONS = ["alhadikhia.ts", "fanggu.ts", "imp.ts", "nodashii.ts", "po.ts", "pukka.ts", "shabaloth.ts", "vigormortis.ts", "vortox.ts", "zombuul.ts"];

  it("the Demon death attempts live in exactly the ten Demon modules (a new one must be added here on purpose)", () => {
    expect(files.filter((file) => demonAttempts(source(file)) > 0).sort()).toEqual(DEMONS);
  });

  it("every Demon death attempt is followed by a call of the shared rider in its module", () => {
    for (const file of DEMONS) {
      const text = source(file);
      const riders = (text.match(/grandmotherFollows\(/g) ?? []).length;
      expect(riders, file).toBeGreaterThanOrEqual(demonAttempts(text));
      expect(text, file).toContain('from "./grandmotherRider"');
    }
  });

  it("only the Demon modules and the rider call it, and no module writes the Grandmother's death by hand", () => {
    for (const file of files) {
      const text = source(file);
      if (file !== "grandmotherRider.ts" && !DEMONS.includes(file)) expect(text, file).not.toContain("grandmotherFollows(");
      if (file !== "grandmotherRider.ts") expect(text, file).not.toMatch(/sourceCharacter: "grandmother"|character: "grandmother"/);
    }
  });
});
