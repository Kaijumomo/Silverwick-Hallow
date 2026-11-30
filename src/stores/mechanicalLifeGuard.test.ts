// BM-2 follow-up: ONE selector for "is this player's own ability alive". `isTrulyAlive` (stores/lifeState.ts) is the mechanical life:
// the table's stored life, or a hidden life (a Zombuul who registers as dead but lives on, wherever a Pit-Hag or Barber has since
// taken him). Every check of the holder's OWN life (does this character's ability work, wake, trigger or count as the source) reads it.
// What the table sees (`.alive`) stays the answer for counts, votes, nominations, thresholds and a public choice of "an alive player".
//
// This guard pins every raw `.alive` read in the rules and ability layers. A new one fails here until it is added ON PURPOSE with its
// reason; a holder-alive check belongs on `isTrulyAlive` / `query.trulyAlive`, never on the raw field.
import { describe, expect, it } from "vitest";

/** file (under src/) -> number of raw `.alive` reads, each a table-life read for the reason given. */
const TABLE_LIFE_READS: Record<string, { count: number; why: string }> = {
  "abilities/characters/klutz.ts": { count: 1, why: "the public choice: the Klutz names a player who is alive at the table" },
  "abilities/characters/moonchild.ts": { count: 1, why: "the public choice: the Moonchild names a player who is alive at the table" },
  "abilities/characters/oracle.ts": { count: 2, why: "counts the dead evil players the table sees" },
  "abilities/characters/passiveRules.ts": { count: 1, why: "livesOnAfterDeath: the stored life must be alive at the table for a FIRST death" },
  "abilities/characters/professor.ts": { count: 1, why: "the Professor's public choice of a dead player (the table's dead; a resurrection ends a hidden life)" },
  "abilities/characters/sailor.ts": { count: 1, why: "the Storyteller's pick of an alive player at the table" },
  "abilities/characters/scarletWoman.ts": { count: 2, why: "the count of five alive players the table sees (PO ruling: a registered-dead Zombuul is not counted); the Scarlet Woman and Demon holders read the truth" },
  "abilities/characters/snakecharmer.ts": { count: 1, why: "the Snake Charmer's pick of an alive player at the table" },
  "abilities/characters/witch.ts": { count: 1, why: "the Witch's count of living players at the table" },
  "rules/night/nightOrder.ts": { count: 3, why: "a Traveller (never a Zombuul), the King's dead-versus-alive count, the Night row's alive flag shown to the Storyteller" },
  "stores/abilityResolution.ts": { count: 2, why: "an input constraint on a publicly chosen player (alive / dead at the table)" },
  "stores/abnormalMarks.ts": { count: 1, why: "the Mathematician's mark on players alive at the table" },
  "stores/endGameEligibility.ts": { count: 2, why: "a Demon registered dead at the table (the ending reads the truth beside it)" },
  "stores/executionAdvice.ts": { count: 2, why: "the executed player: a hidden-life player's second execution is asked, never advised" },
  "stores/lifeEvents.ts": { count: 1, why: "the Life Event record of what the table saw" },
  "stores/lifeResolution.ts": { count: 14, why: "the Life planner: it writes the stored life and the hidden life together" },
  "stores/lifeState.ts": { count: 6, why: "the selector itself and the public Life State" },
  "stores/nightProgress.ts": { count: 1, why: "a Traveller's arrival step" },
  "stores/projections.ts": { count: 2, why: "projections show exactly what the table sees" },
  "stores/rulesQuery.ts": { count: 3, why: "isAlive (table life), the alive-neighbour walk (the table's neighbours) and the isTrulyAlive definition's input" },
  "stores/storytellerStore.ts": { count: 2, why: "Traveller arrival and the Alive switch's stored field" },
  "stores/travelers.ts": { count: 3, why: "Traveller life (a Traveller is never a Zombuul)" },
  "stores/victoryEvidence.ts": { count: 3, why: "the Mayor win: its three-alive count AND the Mayor holder are still the table life (open PO question: a hidden-life Mayor)" },
  "stores/voting.ts": { count: 8, why: "nomination, vote, ghost-vote and threshold rules are the table's" },
  "stores/sourceAbilityLifecycle.ts": { count: 1, why: "the life fingerprint of a seat" },
};

describe("mechanical life: raw `.alive` reads in the rules and ability layers are a pinned list", () => {
  it("only the listed files read the table's life directly, and no more often than listed", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join, relative } = await import("node:path");
    const SRC = join(process.cwd(), "src");
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
    const LAYERS = ["abilities/", "rules/", "stores/"];
    const found: Record<string, number> = {};
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
      if (!/\.tsx?$/.test(file) || /\.(test|spec)\./.test(file) || !LAYERS.some((layer) => rel.startsWith(layer))) continue;
      const count = (readFileSync(file, "utf8").match(/\.alive\b/g) ?? []).length;
      if (count) found[rel] = count;
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(TABLE_LIFE_READS).map(([file, entry]) => [file, entry.count])));
  });
});
