// BM-5: whole Bad Moon Rising games at store level with the Assassin, the Po and the Pukka (planning/bm5/BM5_BUILD_PROPOSAL.md). Like
// bm3WholeGames.test.ts, a game is created, seated, dealt, revealed and advanced with production commands; no role, death, effect, phase or outcome is
// seeded with setState. It checks the charge and the three attacks, the once-per-game kill, the Pukka's delayed death, Undo, reload, the persisted
// schema and that no player-facing projection carries the Storyteller-only facts.
import { beforeEach, describe, expect, it } from "vitest";
import { StorytellerGamePersistedSchema } from "./schemas";
import { isDeathEvent } from "./lifeEvents";
import { ability, advance, begin, dawn, effects, game, id, ok, order, privateProjection, reload, resetStores, setup, state, target, withoutRevealTokens } from "@/test/bmWholeGame";

beforeEach(resetStores);

/** What no player-facing projection may carry: the Po's charge and the Pukka's pending poison. */
const PRIVATE = /poCharged|pukkaPending|"po":\{"kind"/i;
const deaths = () => game().lifeEventWindow.events.filter(isDeathEvent).map((event) => event.subject.playerId);
const MANUAL = ["professor", "gossip"];
const dead = () => Object.values(game().players).filter((player) => !player.alive).map((player) => player.actualRole).sort();

describe("BM-5 whole game: a Po and an Assassin at a table of seven", () => {
  const TABLE = ["po", "assassin", "fool", "minstrel", "pacifist", "professor", "gossip"];

  it("the Po chooses nobody and is charged, then attacks three in one commit; the Assassin kills once through protection and is spent", async () => {
    setup(TABLE);
    begin();
    // Night 1: neither the Po nor the Assassin wakes.
    expect(order()).not.toContain("po");
    expect(order()).not.toContain("assassin");
    dawn();
    advance();
    // Night 2: both wake. The Po chooses nobody: charged, nobody dies. Undo takes the charge back.
    expect(order()).toEqual(expect.arrayContaining(["po", "assassin"]));
    const before = structuredClone(game());
    ok(ability("po", { target: target(), triple: target() }));
    expect(effects("poCharged")).toEqual(["po"]);
    expect(deaths()).toEqual([]);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(before));
    ok(ability("po", { target: target(), triple: target() }));
    await reload();
    expect(effects("poCharged")).toEqual(["po"]);
    // The Assassin kills the Fool, who survives any other death once: spent, NO ABILITY drawn.
    ok(ability("assassin", { target: target(id("fool")) }));
    expect(game().players[id("fool")]!.alive).toBe(false);
    expect(game().players[id("assassin")]!.reminders.map((reminder) => reminder.label)).toContain("No Ability");
    privateProjection([PRIVATE]);
    dawn(MANUAL);
    expect(dead()).toEqual(["fool"]);
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
    advance();
    // Night 3: the Assassin does not wake again; the charged Po attacks three in ONE commit (the Pacifist is no protection at night); the charge clears.
    expect(order()).not.toContain("assassin");
    const night3 = structuredClone(game());
    ok(ability("po", { target: target(), triple: target(id("minstrel"), id("professor"), id("gossip")) }));
    // All three die.
    expect(dead()).toEqual(["fool", "gossip", "minstrel", "professor"]);
    expect(effects("poCharged")).toEqual([]);
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(night3));
    expect(effects("poCharged")).toEqual(["po"]);
    ok(ability("po", { target: target(), triple: target(id("minstrel"), id("professor"), id("gossip")) }));
    await reload();
    expect(dead()).toEqual(["fool", "gossip", "minstrel", "professor"]);
    privateProjection([PRIVATE]);
  });
});

describe("BM-5 whole game: a Pukka at a table of seven", () => {
  const TABLE = ["pukka", "assassin", "fool", "minstrel", "pacifist", "professor", "gossip"];

  it("night 1 poisons, night 2 kills last night's victim and poisons the next, in one commit; one Undo; reload", async () => {
    setup(TABLE);
    begin();
    // Night 1: the Pukka wakes and poisons the Pacifist: nobody dies.
    expect(order()).toContain("pukka");
    ok(ability("pukka", { target: target(id("pacifist")) }));
    expect(deaths()).toEqual([]);
    expect(effects("poisoned")).toContain("pacifist");
    privateProjection([PRIVATE]);
    dawn();
    await reload();
    advance();
    // Night 2: the Pukka chooses the Professor: the Pacifist (poisoned last night) dies and the Professor is poisoned, in ONE commit.
    const night2 = structuredClone(game());
    ok(ability("pukka", { target: target(id("professor")) }));
    expect(dead()).toEqual(["pacifist"]);
    expect(effects("poisoned")).toContain("professor");
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(night2));
    expect(dead()).toEqual([]);
    ok(ability("pukka", { target: target(id("professor")) }));
    await reload();
    expect(dead()).toEqual(["pacifist"]);
    privateProjection([PRIVATE]);
    dawn([...MANUAL, "assassin"]);
    expect(dead()).toEqual(["pacifist"]);
  });
});
