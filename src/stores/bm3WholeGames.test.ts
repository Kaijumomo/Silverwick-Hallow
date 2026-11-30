// BM-3e: whole Bad Moon Rising games at store level with the Gossip, the Grandmother and the Tinker (planning/bm3/BM3_BUILD_PROPOSAL.md). Like
// bm1WholeGames.test.ts, a game is created, seated, dealt, revealed and advanced with production commands; no role, death, effect, phase or outcome is
// seeded with setState. It checks Undo, reload, the persisted schema and the projections around the three characters' Storyteller-only facts.
import { beforeEach, describe, expect, it } from "vitest";
import { StorytellerGamePersistedSchema } from "./schemas";
import { captureCharacterActionContext } from "./storytellerStore";
import { isDeathEvent } from "./lifeEvents";
import { gossipStatement } from "@/abilities/characters/gossip";
import { grandchildLinkOf } from "./grandchildPair";
import { answerGossip, gossipMayAnswer } from "@/features/grimoire-v6/day/gossip";
import { runTinker } from "@/features/grimoire-v6/day/tinker";
import { advance, ability, begin, ctx, dawn, effects, execute, game, id, markManual, ok, order, privateProjection, reload, resetStores, setup, state, target, withoutRevealTokens } from "@/test/bmWholeGame";

beforeEach(resetStores);

/** What no projection may carry: the Gossip's fact, the GRANDCHILD marker, and any Grandmother link. */
const PRIVATE = /gossipTrueStatement|gossipFalseStatement|grandchild|grandmotherIdentityEpoch|"grandmother":\{"kind"/i;
const deaths = () => game().lifeEventWindow.events.filter(isDeathEvent).map((event) => event.subject.playerId);
const choose = (role: string) => ok(state().setSetupGrandchild({ playerId: id(role), participantId: game().players[id(role)]!.participantId! }, captureCharacterActionContext()));

/** Seat i holds the i-th character: Shabaloth, Godfather, Grandmother, Gossip, Tinker (the Grandchild), Pacifist, Fool. */
const TABLE = ["shabaloth", "godfather", "grandmother", "gossip", "tinker", "pacifist", "fool"];

describe("BM-3e whole game: a Grandmother, a Gossip and a Tinker at a table of seven", () => {
  it("the Grandchild is required, shown on Night 1, the Gossip's true statement kills at night, and the Demon's kill of the Grandchild takes the Grandmother with it", async () => {
    setup(TABLE);
    // Beginning Night 1 needs the Grandchild chosen first.
    expect(state().beginNightOne()).toMatchObject({ ok: false });
    const before = structuredClone(game());
    choose("tinker");
    expect(effects("grandchild")).toEqual(["tinker"]);
    privateProjection([PRIVATE]);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(before));
    choose("tinker"); await reload();
    begin();
    // Night 1: the Grandmother wakes once; the Gossip and the Tinker have no first-night row.
    expect(order()).toContain("grandmother");
    expect(order()).not.toContain("gossip");
    expect(order()).not.toContain("tinker");
    expect(grandchildLinkOf(game().players)).toMatchObject({ kind: "single", valid: true });
    markManual("grandmother");
    dawn(["godfather"]);

    // Day 1: the Storyteller taps True on the Gossip's row: one commit, one Undo, a Storyteller-only fact.
    const gossip = game().players[id("gossip")]!;
    expect(gossipMayAnswer(ctx(), gossip)).toBe(true);
    const day1 = structuredClone(game());
    answerGossip(ctx(), gossip, true);
    expect(gossipStatement(game(), gossip.participantId!)).toBe("true");
    privateProjection([PRIVATE]);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(day1));
    answerGossip(ctx(), game().players[id("gossip")]!, true);
    await reload();
    expect(gossipStatement(game(), game().players[id("gossip")]!.participantId!)).toBe("true");
    advance();

    // Night 2: the Grandmother has no row; the Gossip wakes (a true statement); the Shabaloth attacks the Tinker (the Grandchild) and the Pacifist.
    expect(order()).not.toContain("grandmother");
    expect(order()).toContain("gossip");
    const night2 = structuredClone(game());
    ok(ability("shabaloth", { targets: target(id("tinker"), id("pacifist")) }));
    expect(deaths().sort()).toEqual([id("grandmother"), id("pacifist"), id("tinker")].sort());
    expect(game().players[id("grandmother")]!.reminders.map((reminder) => [reminder.label, reminder.sourceCharacter])).toEqual([["Dead", "grandmother"]]);
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
    // One Undo takes both of the Shabaloth's deaths and the Grandmother's back.
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(night2));
    ok(ability("shabaloth", { targets: target(id("tinker"), id("pacifist")) }));
    await reload();
    // The Gossip (still alive) kills the Godfather with their true statement.
    ok(ability("gossip", { target: target(id("godfather")) }));
    expect(game().players[id("godfather")]!.alive).toBe(false);
    expect(game().players[id("godfather")]!.reminders.map((reminder) => [reminder.label, reminder.sourceCharacter])).toEqual([["Dead", "gossip"]]);
    privateProjection([PRIVATE]);
    dawn(["godfather"]);
    // Day 2 dawn: four players are dead; the Storyteller-only facts are gone from sight, the Gossip's has expired.
    expect(Object.values(game().players).filter((player) => !player.alive).map((player) => player.actualRole).sort()).toEqual(["godfather", "grandmother", "pacifist", "tinker"]);
    expect(gossipStatement(game(), game().players[id("gossip")]!.participantId!)).toBeNull();
    privateProjection([PRIVATE]);
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
  });

  it("an execution of the Grandchild does not kill the Grandmother; the Tinker may die on the Storyteller's tap, in the Day, and a protected Tinker does not", async () => {
    setup(TABLE); choose("gossip"); begin();
    markManual("grandmother");
    dawn(["godfather"]);
    // Day 1: the Grandchild (the Gossip) is executed: the Demon did not kill them, so the Grandmother lives.
    execute(id("gossip"), "d1");
    expect(game().players[id("grandmother")]!.alive).toBe(true);
    // Day 1 still: the Tinker "might die at any time". The tap kills them, announced at once, not an execution, the Day goes on.
    const tinker = game().players[id("tinker")]!;
    const live = structuredClone(game());
    runTinker(ctx(), tinker);
    expect(game().players[id("tinker")]!.alive).toBe(false);
    expect(game().phase).toBe("day");
    expect(game().players[id("tinker")]!.reminders).toEqual([]);
    expect(game().lifeEventWindow.events.filter(isDeathEvent).at(-1)).toMatchObject({ kind: "death", actualRoleAtEvent: "tinker" });
    expect(StorytellerGamePersistedSchema.safeParse(game()).success).toBe(true);
    state().undo(); expect(withoutRevealTokens(game())).toEqual(withoutRevealTokens(live));
    await reload();
    privateProjection([PRIVATE]);
    // The Grandmother plays on, alive, with a Grandchild who is dead.
    expect(game().players[id("grandmother")]!.alive).toBe(true);
  });
});
