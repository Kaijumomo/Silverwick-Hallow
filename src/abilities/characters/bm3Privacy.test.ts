// @vitest-environment node
// BM-3e: the Gossip's fact, the GRANDCHILD marker and the Grandmother's linked death are Storyteller state. Every projection (the public one, a
// player's own, a player's envelope) must be identical with and without them; nothing may name them.
import { describe, expect, it } from "vitest";
import { buildRegistry } from "@/data/roleRegistry";
import { GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { grandchildIntents } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { projectLobbyToPublic, projectLobbyToSelfEnvelopeMap, projectLobbyToSelfMap } from "@/stores/projections";
import { bind, patchPlayer, pick, plan, planned, proofGame, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

// p0 shabaloth, p1 monk, p2 grandmother, p3 chef (the Grandchild), p4 gossip, p5 saint, p6 empath
const ROLES = ["shabaloth", "monk", "grandmother", "chef", "gossip", "saint", "empath"];
const registry = buildRegistry(proofScript);
function table(): StorytellerLobbyRecord {
  let g = proofGame(ROLES, "night", 2);
  for (const id of g.seatOrder) g = patchPlayer(g, id, { packetEpoch: `epoch-${id}` });
  return g;
}
const marked = (g: StorytellerLobbyRecord) => {
  const built = grandchildIntents(g, bind(g, "p2"), bind(g, "p3"), (role) => proofRegistry.get(role)?.type);
  if (!built.ok) throw new Error(built.message);
  const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => "h", effectId: () => "fx" });
  if (!result.ok || !result.changed) throw new Error("no plan");
  return applyEffectPlan(g, result.plan);
};
const withFact = (g: StorytellerLobbyRecord): StorytellerLobbyRecord => ({ ...g, gameRuleFacts: [{ type: GOSSIP_TRUE_STATEMENT, recordedAt: { phase: "day", day: 1 }, expiresAt: { phase: "day", day: 2 },
  provenance: { sourceCharacter: "gossip", sourceParticipant: { kind: "participant", playerId: "p4", participantId: g.players.p4!.participantId!, nameAtTime: "Player 4" } } }] as never });
const everything = (g: StorytellerLobbyRecord) => [projectLobbyToPublic(g, {}), projectLobbyToSelfMap(g, registry), projectLobbyToSelfEnvelopeMap(g, registry)];

describe("BM-3e privacy", () => {
  it("the GRANDCHILD marker and the Gossip's fact change no projection", () => {
    const plain = table();
    const both = withFact(marked(plain));
    expect(everything(both)).toEqual(everything(plain));
    expect(JSON.stringify(everything(both))).not.toMatch(/grandchild|gossipTrueStatement|grandmotherIdentityEpoch|gameRuleFacts/i);
  });

  it("after the Demon kills the Grandchild and the Grandmother dies with them, the projections carry no cause: the same as two ordinary deaths", () => {
    const linked = planned(plan(marked(table()), request(marked(table()), "p0", "shabaloth", { targets: pick(marked(table()), "p3", "p6") })));
    const ordinary = planned(plan(table(), request(table(), "p0", "shabaloth", { targets: pick(table(), "p3", "p2") })));
    // Same set dead (the Grandchild, and the Grandmother), the same public record, whatever the reason.
    const dead = (g: StorytellerLobbyRecord) => Object.values(g.players).filter((player) => !player.alive).map((player) => player.id).sort();
    expect(dead(linked)).toEqual(["p2", "p3", "p6"]);
    const text = JSON.stringify(everything(linked));
    expect(text).not.toMatch(/grandchild|grandmother"?:\s*\{|sourceCharacter|provenance|killed by|because/i);
    expect(dead(ordinary)).toEqual(["p2", "p3"]);
  });
});
