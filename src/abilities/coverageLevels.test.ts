import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import rawRoles from "@/data/canonical/roles.json";
import { buildCoverageManifest, coverageSummary, type CoverageEntry } from "@/abilities/coverage";
import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { REVIEWED_INTERACTION_ROLES } from "./characters/passiveRules";
import { ENDING_EVIDENCE_ROLES, NOT_ON_ENDING_LIST_CAVEAT, PARTIAL_CAVEATS, PARTIAL_SUPPORT, TEST_EVIDENCE } from "./coverageEvidence";

/**
 * Stage 5A-1: the coverage list tells the truth. These tests pin the per-character
 * `level` and `evidence` fields to the facts the gates actually read, so a level
 * cannot drift from the code. No behaviour is tested here because none changed.
 */
const ROOT = resolve(__dirname, "../..");
const SRC = join(ROOT, "src");
const manifest = buildCoverageManifest();
const characters: CoverageEntry[] = manifest.filter(e => e.kind !== "jinx");
const byId = new Map(characters.map(e => [e.id, e]));
const quoted = (id: string) => new RegExp(`["'\`]${id}["'\`]|\\b${id}\\s*:`);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("coverage level and evidence (Stage 5A-1)", () => {
  it("every character has a level, jinxes have none", () => {
    expect(characters).toHaveLength(181);
    for (const e of characters) expect(e.level, e.id).toBeDefined();
    for (const e of manifest.filter(x => x.kind === "jinx")) expect(e.level, e.id).toBeUndefined();
  });

  it("pins today's counts (update deliberately when a work package lands)", () => {
    // 24 guided + 27 reviewed + 66 partial + 64 generic = 181 (LS-1 moved the Fool from partial to reviewed; the Sailor stays partial until its nightly drunk choice is modelled).
    // LS-2a moved the Assassin from generic to partial: the death gate has its cause, its own ability is not built.
    // LS-2b moved the Tea Lady from partial to reviewed: her protection is a life-rules row.
    // LS-2c moved the Devil's Advocate from generic to guided (a registered descriptor).
    // SV-1a moved the Sage from partial to guided (a verified Night trigger: killed by the Demon tonight).
    // SV-1b moved the Sweetheart from partial to guided (a Day action and a Night trigger; a lasting sourced drunk Effect).
    // SV-1c moved the Klutz from generic to guided (a public Day choice recorded as a game-rule fact).
    // SV-1d moved the Barber from partial to guided (a Night trigger after a Day or Night death; the swap is one Role resolution).
    // SV-2b moved the Fang Gu from partial to guided (a wake: the Demon kill, and one jump into an Outsider recorded as ONCE).
    // SV-2a moved the Snake Charmer from generic to guided (a wake: characters, alignments and a permanent poison in one resolution).
    // Against the v3 plan table (state at c4e884e): the ten Stage 4 characters moved from generic to reviewed (PR #26);
    // Bone Collector (night-guide prompt), Goon (Moonchild interaction) and Thief, Gunslinger, Scapegoat, Beggar (game-ending allow-list) were found to have a support piece.
    // SV-3a moved the Philosopher from partial to guided (a wake: the choice, a gained-ability record and the derived DRUNK in one resolution).
    // SV-4a moved the Cerenovus from generic to guided (a wake: a player and a character, one sourced MAD Effect).
    // SV-5a moved the Clockmaker from reviewed to guided (a first-night wake: the counted steps, Spy/Recluse as one question).
    // SV-5b moved the Seamstress from reviewed to guided (a wake until used: two players, YES / NO, the use and NO ABILITY in one resolution).
    // SV-5c moved the Dreamer from reviewed to guided (a wake: a player tapped, the false token picked, two tokens in one delivery).
    // SV-5d moved the Flowergirl from reviewed to guided (YES / NO read from the Day's votes; the official tokens derived from them).
    // SV-5k moved the Vortox from reviewed to guided (a wake: the Demon kill; false Townsfolk information and the no-execution line are rules).
    // SV-5f moved the Juggler from reviewed to guided (the night count read from the Day's recorded guesses; the CORRECT tokens drawn from them).
    // SV-5g moved the Mathematician from reviewed to guided (a wake every night: the count of ABNORMAL marks, cleared at its commit).
    // BM-1a moved the Pacifist from partial to reviewed (no night step; its prompt narrowed to when it could matter).
    // BM-1c moved the Exorcist from generic to guided (a wake: the pick, the Storyteller's ruling, one source-free CHOSEN fact).
    // BM-1b moved the Sailor from partial to guided (a wake: the choice, the Storyteller's ruling, one sourced DRUNK Effect).
    // BM-2a moved the Zombuul from partial to reviewed (a life-rules row: the hidden extra life; on the ending list).
    // BM-2b moved the Zombuul from reviewed to guided (a wake: no wake after a Day death, the Demon kill).
    // BM-3a moved the Tinker from partial to guided (a procedure: the Storyteller's tap on its seat through the shared death gate).
    // BM-3b moved the Gossip from partial to guided (a wake: reads the Storyteller's True fact from the Day row, one death through the shared gate).
    // BM-3c moved the Grandmother from partial to guided (a first-night wake: the Grandchild chosen on the Prepare row, shown through the reveal).
    // BM-4a moved the Courtier from generic to guided (a wake until used: any character of the script, one sourced drunk Effect, 3 nights and 3 days).
    // BM-4b moved the Minstrel from generic to reviewed (no night step: a game-rule fact recorded at a Minion's execution, drunkenness derived by the Rules Query).
    // BM-4c moved the Goon from partial to guided (no night step: the shared rider in the ability coordinator, one sourced drunk Effect, the alignment change).
    // BM-5a moved the Assassin from partial to guided (a wake until used: one kill through the shared death gate, the Goon exception).
    // BM-5b moved the Po from partial to guided (a wake: one attack or nobody, the 3 ATTACKS charge, three attacks in one commit).
    // BM-5c moved the Pukka from generic to guided (a first-night and other-night wake: the sourced poison, the delayed death, the Exorcised continuation).
    expect(coverageSummary(manifest).byLevel).toEqual({ guided: 52, reviewed: 23, partial: 51, generic: 55 });
  });

  it("level follows the facts the gates read", () => {
    for (const e of characters) {
      const guided = CANONICAL_ABILITY_SEMANTICS.has(e.id);
      const reviewed = REVIEWED_INTERACTION_ROLES.has(e.id);
      expect(e.reviewedInteraction, e.id).toBe(reviewed);
      if (guided) expect(e.level, e.id).toBe("guided");
      else if (reviewed) expect(e.level, e.id).toBe("reviewed");
      else expect(["partial", "generic"], e.id).toContain(e.level);
    }
    // Nothing on the reviewed list is left below "reviewed", and no Fabled or Loric is on it.
    for (const id of REVIEWED_INTERACTION_ROLES) expect(["guided", "reviewed"], id).toContain(byId.get(id)?.level);
    expect(characters.filter(e => e.level === "guided").map(e => e.id).sort()).toEqual(characters.filter(e => e.status === "supported").map(e => e.id).sort());
  });

  it("a level that claims support cites code; every cited path exists", () => {
    for (const e of characters) {
      const code = (e.evidence ?? []).filter(x => x.kind === "code");
      if (e.level !== "generic") expect(code.length, `${e.id} has no code evidence`).toBeGreaterThan(0);
      if (e.level === "generic") expect(code.every(x => x.path === "src/abilities/modifiers.ts"), `${e.id}: generic cites only the Fabled/Loric scope table`).toBe(true);
      for (const ev of e.evidence ?? []) expect(() => statSync(join(ROOT, ev.path)), `${e.id}: ${ev.path}`).not.toThrow();
    }
  });

  it("guided and reviewed characters carry test evidence", () => {
    const missing = characters.filter(e => (e.level === "guided" || e.level === "reviewed") && !(e.evidence ?? []).some(x => x.kind === "test")).map(e => e.id);
    expect(missing).toEqual([]);
  });

  it("every hand-written support piece and test names its character in the cited file", () => {
    const ids = new Set(characters.map(e => e.id));
    for (const [id, pieces] of Object.entries(PARTIAL_SUPPORT)) {
      expect(ids.has(id), `unknown id ${id}`).toBe(true);
      for (const piece of pieces) expect(readFileSync(join(ROOT, piece.path), "utf8"), `${id} in ${piece.path}`).toMatch(quoted(id));
    }
    for (const [id, paths] of Object.entries(TEST_EVIDENCE)) {
      expect(ids.has(id), `unknown id ${id}`).toBe(true);
      for (const path of paths) expect(readFileSync(join(ROOT, path), "utf8"), `${id} in ${path}`).toMatch(quoted(id));
    }
  });

  it("the game-ending allow-list mirrored for evidence equals the source list", () => {
    const source = readFileSync(join(SRC, "stores/victoryEvidence.ts"), "utf8");
    const listed = /const supportedRoles = new Set\(\[(.*?)\]\)/s.exec(source)![1]!.match(/"([a-z]+)"/g)!.map(s => s.replaceAll('"', ""));
    expect([...ENDING_EVIDENCE_ROLES].sort()).toEqual([...listed].sort());
  });

  it("a generic character is not named in any behavioural source file (guards against a stale 'generic')", () => {
    // Art lists, the launch splash and the trial seed only decorate or seed; they carry no rule.
    const decorative = ["features/splash/LaunchSplash.tsx", "features/home/art.ts", "trial/seed.ts"];
    const sources = walk(SRC)
      .filter(f => /\.tsx?$/.test(f) && !/\.(test|spec)\./.test(f) && !f.includes(`${join(SRC, "data")}/`))
      .map(f => relative(SRC, f))
      .filter(f => !decorative.includes(f) && !f.startsWith("test/") && !f.startsWith("abilities/coverage") && f !== "abilities/modifiers.ts" && f !== "abilities/coverageEvidence.ts" && !f.startsWith("firebase/"));
    const texts = new Map(sources.map(f => [f, readFileSync(join(SRC, f), "utf8")]));
    const stale: string[] = [];
    for (const e of characters.filter(x => x.level === "generic")) {
      const re = new RegExp(`["'\`]${e.id}["'\`]|\\b${e.id}\\s*:|\\b${e.id}\\s*===|===\\s*${e.id}\\b`);
      for (const [f, t] of texts) if (re.test(t)) stale.push(`${e.id} in ${f}`);
    }
    expect(stale).toEqual([]);
  });

  it("every character off the ending allow-list says its ending is Manual; partial reasons are plain", () => {
    for (const e of characters.filter(x => x.kind !== "fabled" && x.kind !== "loric")) {
      expect(e.caveats?.includes(NOT_ON_ENDING_LIST_CAVEAT) ?? false, e.id).toBe(!ENDING_EVIDENCE_ROLES.includes(e.id));
    }
    for (const id of Object.keys(PARTIAL_CAVEATS)) expect(byId.get(id)!.caveats, id).toContain(PARTIAL_CAVEATS[id]);
    for (const id of ["lleech"]) expect(byId.get(id)!.caveats!.join(" "), id).toMatch(/REFUSES to automate/);
  });

  it("evidence has one code entry per file", () => {
    for (const e of characters) {
      const paths = (e.evidence ?? []).filter(x => x.kind === "code").map(x => x.path);
      expect(new Set(paths).size, e.id).toBe(paths.length);
    }
  });

  it("known gaps are carried as caveats, never as support", () => {
    expect(byId.get("mutant")!.caveats?.join(" ")).toMatch(/only in Day/);
    expect(byId.get("juggler")!.caveats?.join(" ")).toMatch(/wakes once/);
    for (const e of characters.filter(x => x.kind === "fabled" || x.kind === "loric")) expect(e.caveats?.join(" "), e.id).toMatch(/manual game ending/);
    expect((rawRoles as { id: string }[]).length).toBe(181);
  });
});
