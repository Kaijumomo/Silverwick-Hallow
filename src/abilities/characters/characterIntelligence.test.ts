// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bind, homebrewEnv, impair, patchPlayer, pick, plan, proofEnv, proofGame, proofQuery, request } from "@/test/proofFixtures";
import { createRulesQuery } from "@/stores/rulesQuery";
import { automationEligibility } from "@/abilities/automationEligibility";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { buildCoverageManifest, coverageSummary } from "@/abilities/coverage";
import type { AbilityInputs } from "@/abilities/semantics";
import type { StorytellerLobbyRecord } from "@/stores/types";

const eligible = (game: StorytellerLobbyRecord, roleId: string, inputs: AbilityInputs = {}) => automationEligibility({
  query: proofQuery(game), descriptor: CANONICAL_ABILITY_SEMANTICS.get(roleId)!, actor: bind(game, "p0"), roleId, inputs,
});

describe("Character Intelligence safety reproductions", () => {
  it("a healthy Soldier is protected from the Imp without a stored token", () => {
    const game = proofGame(["imp", "soldier", "chef"]);
    expect(proofQuery(game).protectedFrom(bind(game, "p1"), "demon")).toEqual({ known: true, value: true });
    expect(plan(game, request(game, "p0", "imp", { target: pick(game, "p1") }))).toEqual({ ok: true, changed: false });
  });

  it("an impaired Soldier is not protected from the Imp", () => {
    const game = impair(proofGame(["imp", "soldier", "chef"]), "p1");
    expect(proofQuery(game).protectedFrom(bind(game, "p1"), "demon")).toEqual({ known: true, value: false });
  });

  it("Vortox prevents ordinary automatic Empath information", () => {
    const game = proofGame(["empath", "vortox", "chef"]);
    expect(proofQuery(game).modifierGate("empath", ["information", "registration"]).kind).toBe("gated");
    expect(plan(game, request(game, "p0", "empath")).ok).toBe(false);
  });

  it("dead Vortox does not affect otherwise ordinary Empath information", () => {
    const game = patchPlayer(proofGame(["empath", "vortox", "chef"]), "p1", { alive: false });
    expect(proofQuery(game).modifierGate("empath", ["information", "registration"]).kind).toBe("clear");
    expect(plan(game, request(game, "p0", "empath")).ok).toBe(true);
  });

  it("unmodeled Fool death prevention is unknown rather than absent", () => {
    const game = proofGame(["imp", "fool", "chef"]);
    expect(proofQuery(game).protectedFrom(bind(game, "p1"), "demon").known).toBe(false);
  });
});

describe("Character Intelligence bounded automation", () => {
  it("keeps the 181-character denominator distinct from jinx entries and inventory owners", () => {
    const manifest = buildCoverageManifest();
    expect(coverageSummary(manifest)).toMatchObject({ characterTotal: 181, jinxTotal: 131 });
    expect(new Set(manifest.filter(entry => entry.kind !== "jinx").map(entry => entry.id)).size).toBe(181);
    for (const id of ["baron", "fanggu", "vigormortis", "godfather", "balloonist", "sentinel"]) {
      expect(manifest.find(entry => entry.id === id)?.capabilities).toContainEqual(expect.objectContaining({ owner: "setup", boundary: expect.stringContaining("count policy") }));
    }
    for (const id of ["bureaucrat", "virgin"]) expect(manifest.find(entry => entry.id === id)?.capabilities).toContainEqual(expect.objectContaining({ owner: "voting" }));
    expect(CANONICAL_ABILITY_SEMANTICS.size).toBe(52); // BM-5c adds the Pukka; BM-5b adds the Po; BM-5a adds the Assassin; BM-4c adds the Goon (a passive descriptor: the rider); BM-4a adds the Courtier; BM-3c adds the Grandmother; BM-3b adds the Gossip; BM-3a adds the Tinker; BM-2b adds the Zombuul; BM-1c adds the Exorcist; BM-1b adds the Sailor; B5a adds Chef; Treacherous 30th adds Innkeeper, No Dashii, Vigormortis, Gambler, Shabaloth, Witch, Godfather, Moonchild, Town Crier, Oracle and Professor; LS-2c adds the Devil's Advocate; SV-1a adds the Sage; SV-1b the Sweetheart; SV-1c the Klutz; SV-1d the Barber; SV-2a the Snake Charmer; SV-2b the Fang Gu; SV-3a the Philosopher; SV-4a the Cerenovus; SV-4c the Evil Twin; SV-5a the Clockmaker; SV-5b the Seamstress; SV-5c the Dreamer; SV-5d the Flowergirl; SV-5k the Vortox; SV-5f the Juggler; SV-5g the Mathematician.
    expect(CANONICAL_ABILITY_SEMANTICS.has("soldier")).toBe(false);
    expect(CANONICAL_ABILITY_SEMANTICS.has("vortox")).toBe(true); // SV-5k: the kill (its false information and no-execution ending are rules)
  });

  it("Soldier protection is Demon-specific, actual-role-bound, and life-dependent", () => {
    const game = proofGame(["imp", "soldier", "chef"]);
    expect(proofQuery(game).protectedFrom(bind(game, "p1"), "any")).toEqual({ known: true, value: false });
    for (const next of [patchPlayer(game, "p1", { alive: false }), patchPlayer(game, "p1", { actualRole: "chef" }), patchPlayer(game, "p1", { actualRole: "drunk", shownRole: "soldier" })]) {
      expect(proofQuery(next).protectedFrom(bind(next, "p1"), "demon")).toEqual({ known: true, value: false });
    }
    const revived = patchPlayer(patchPlayer(game, "p1", { alive: false }), "p1", { alive: true });
    expect(proofQuery(revived).protectedFrom(bind(revived, "p1"), "demon")).toEqual({ known: true, value: true });
    const env = homebrewEnv("soldier");
    expect(createRulesQuery(game, env).protectedFrom(bind(game, "p1"), "demon").known).toBe(false);
  });

  it("unknown Soldier functioning makes the entire Imp action Manual", () => {
    const game = impair(proofGame(["imp", "soldier", "chef"]), "p1", "soberHealthy");
    expect(eligible(game, "imp", { target: pick(game, "p1") }).kind).toBe("manual");
  });

  it("healthy Soldier and ordinary targets remain automated within the reviewed envelope", () => {
    const game = proofGame(["imp", "soldier", "chef"]);
    expect(eligible(game, "imp").kind).toBe("automated");
    expect(eligible(game, "imp", { target: pick(game, "p1") }).kind).toBe("automated");
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("automated");
  });

  it.each(["lleech", "nodashii", "amnesiac"])("unreviewed %s interaction requires the whole action Manual", role => {
    const game = proofGame(["imp", role, "chef"]);
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("manual");
  });

  it("Mayor targeting is Manual without disabling an unrelated target", () => {
    const game = proofGame(["imp", "mayor", "chef"]);
    expect(eligible(game, "imp", { target: pick(game, "p1") }).kind).toBe("manual");
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("automated");
  });

  it("ambiguous successor registration is put to the Storyteller, never decided or refused", () => {
    const game = proofGame(["imp", "recluse", "poisoner"]);
    expect(eligible(game, "imp", { target: pick(game, "p0") }).kind).toBe("automated");
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("automated");
  });

  it("Vortox gates healthy and impaired Empath, but not unrelated choices", () => {
    const game = proofGame(["empath", "vortox", "chef"]);
    expect(eligible(game, "empath").kind).toBe("manual");
    expect(eligible(impair(game, "p0"), "empath").kind).toBe("manual");
    const poisoner = proofGame(["poisoner", "vortox", "chef"]);
    expect(eligible(poisoner, "poisoner", { target: pick(poisoner, "p2") }).kind).toBe("automated");
  });

  it("Vortox impairment, death and role changes are evaluated from current state", () => {
    const game = proofGame(["empath", "vortox", "chef"]);
    for (const next of [impair(game, "p1"), patchPlayer(game, "p1", { alive: false }), patchPlayer(game, "p1", { actualRole: "imp" })]) expect(eligible(next, "empath").kind).toBe("automated");
    expect(eligible(impair(game, "p1", "soberHealthy"), "empath").kind).toBe("manual");
    const revived = patchPlayer(patchPlayer(game, "p1", { alive: false }), "p1", { alive: true });
    expect(eligible(revived, "empath").kind).toBe("manual");
  });

  it("custom Vortox receives no official mechanic and makes the interaction Manual", () => {
    const game = proofGame(["empath", "vortox", "chef"]);
    const query = createRulesQuery(game, homebrewEnv("vortox"));
    expect(query.modifierGate("empath", ["information"]).kind).toBe("clear");
    expect(automationEligibility({ query, descriptor: CANONICAL_ABILITY_SEMANTICS.get("empath")!, actor: bind(game, "p0"), roleId: "empath" }).kind).toBe("manual");
  });

  it("ordinary Empath stays automatic while ambiguous registration and modifiers are wholly Manual", () => {
    const game = proofGame(["empath", "imp", "chef"]);
    expect(eligible(game, "empath").kind).toBe("automated");
    // A normal evil Spy may register good; an actually good Spy cannot alter
    // this alignment answer merely by using its own registration ability.
    expect(eligible(patchPlayer(game, "p2", { actualRole: "spy", actualAlignment: "evil" }), "empath").kind).toBe("manual");
    expect(eligible({ ...game, fabled: ["fibbin"] }, "empath").kind).toBe("manual");
  });

  it("preflight is pure and does not turn missing ordinary player choice into Manual", () => {
    const game = proofGame(["poisoner", "imp", "chef"]);
    const before = JSON.stringify(game);
    expect(eligible(game, "poisoner").kind).toBe("automated");
    expect(eligible(game, "poisoner", { target: pick(game, "p2") }).kind).toBe("automated");
    expect(JSON.stringify(game)).toBe(before);
    expect(proofEnv().registry.get("vortox")).toBeDefined(); // script presence alone never gates
  });
});

describe("Treacherous 30th: Innkeeper is reviewed", () => {
  it("an Imp attack is automated beside an Innkeeper, and an Innkeeper's protection settles it", () => {
    const game = proofGame(["imp", "innkeeper", "chef"]);
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("automated");
  });
});

describe("Treacherous 30th: every character of the script is reviewed", () => {
  it("a Marionette beside an Imp attack keeps it automated", () => {
    const game = proofGame(["imp", "marionette", "chef"]);
    expect(eligible(game, "imp", { target: pick(game, "p2") }).kind).toBe("automated");
  });
});

import t30 from "@/data/customScripts/treacherous-30th.json";
import { REVIEWED_INTERACTION_ROLES } from "./passiveRules";

describe("Treacherous 30th: no character forces whole-action Manual", () => {
  it("every character of the script is in the reviewed interaction set", () => {
    const ids = (t30 as unknown[]).filter((entry): entry is string => typeof entry === "string");
    expect(ids).toHaveLength(25);
    expect(ids.filter((id) => !REVIEWED_INTERACTION_ROLES.has(id))).toEqual([]);
  });
});
