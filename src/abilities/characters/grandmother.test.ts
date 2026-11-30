// BM-3c -- the Grandmother ("You start knowing a good player & their character"): the Grandchild chosen on the Prepare row, one source-free
// GRANDCHILD Effect, the Night 1 reveal row, and no other-night row. The linked death is BM-3d (grandmotherRider.test.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { CANONICAL_ABILITY_SEMANTICS, resolveAbilitySemantics } from "@/abilities/semantics";
import { buildRegistry } from "@/data/roleRegistry";
import { badMoonRising } from "@/data/scripts/badMoonRising";
import { computeNightOrder } from "@/rules/night/nightOrder";
import { grandmotherSetup } from "@/rules/setup/grandmotherSetup";
import { readinessFindings, setupReadiness } from "@/rules/setup/setupReadiness";
import { selectSetupContext } from "@/rules/setup/setupContext";
import { analyzeSetup } from "@/rules/setup/setupAnalyzer";
import { officialEffectPresentation } from "@/features/reminders/officialReminderPresentation";
import { GRANDCHILD_EFFECT, GRANDCHILD_EPOCH, GRANDCHILD_GRANDMOTHER, grandchildIntents, grandchildLinkOf, grandchildMarkers, grandmotherOf } from "@/stores/grandchildPair";
import { applyEffectPlan, planEffectTransaction } from "@/stores/effectResolution";
import { StorytellerGamePersistedSchema } from "@/stores/schemas";
import { projectLobbyToPublic, projectLobbyToSelfMap } from "@/stores/projections";
import { captureCharacterActionContext, useStorytellerStore as store } from "@/stores/storytellerStore";
import { homebrewEnv, patchPlayer, plan, proofGame, proofRegistry, proofScript, request } from "@/test/proofFixtures";
import type { StorytellerLobbyRecord } from "@/stores/types";

const teamOf = (roleId: string) => proofRegistry.get(roleId)?.type;
// p0 grandmother, p1 imp, p2 chef, p3 drunk, p4 poisoner, p5 saint, p6 goon
const ROLES = ["grandmother", "imp", "chef", "drunk", "poisoner", "saint", "goon"];
const withPackets = (g: StorytellerLobbyRecord) => { let next = g; for (const id of g.seatOrder) next = patchPlayer(next, id, { packetEpoch: `epoch-${id}` }); return next; };
const bindOf = (g: StorytellerLobbyRecord, id: string) => ({ playerId: id, participantId: g.players[id]!.participantId! });
function choose(g: StorytellerLobbyRecord, id: string): StorytellerLobbyRecord {
  const built = grandchildIntents(g, bindOf(g, "p0"), bindOf(g, id), teamOf);
  if (!built.ok) throw new Error(built.message);
  const result = planEffectTransaction(g, { intents: built.intents }, { historyId: () => `h-${id}`, effectId: () => `fx-${id}` });
  if (!result.ok || !result.changed) throw new Error("not a changing plan");
  return applyEffectPlan(g, result.plan);
}
const game0 = () => withPackets(proofGame(ROLES, "night", 1));

describe("Grandmother -- BM-3c descriptor and the Grandchild marker", () => {
  it("is a verified guided wake, never offered to a homebrew reuse of the id", () => {
    expect(CANONICAL_ABILITY_SEMANTICS.has("grandmother")).toBe(true);
    expect(resolveAbilitySemantics("grandmother", proofRegistry)).toMatchObject({ kind: "supported" });
    const g = choose(game0(), "p2");
    expect(plan(g, request(g, "p0", "grandmother"), homebrewEnv("grandmother"))).toMatchObject({ ok: false, code: "unsupported" });
  });

  it("a marker is one source-free GRANDCHILD Effect naming the Grandmother and her identity epoch; the link is valid and survives the schema", () => {
    const g = choose(game0(), "p2");
    const effect = g.players.p2!.effects.find((e) => e.type === GRANDCHILD_EFFECT)!;
    expect(effect).not.toHaveProperty("sourceCharacter");
    expect(effect.parameters?.[GRANDCHILD_GRANDMOTHER]).toMatchObject({ participants: [bindOf(g, "p0")] });
    expect(effect.parameters?.[GRANDCHILD_EPOCH]).toEqual({ kind: "text", value: "epoch-p0" });
    expect(grandchildLinkOf(g.players)).toMatchObject({ kind: "single", valid: true, markers: 1 });
    expect(grandmotherOf(g.players, g.players.p2)?.id).toBe("p0");
    expect(grandmotherOf(g.players, g.players.p3)).toBeNull();
    expect(StorytellerGamePersistedSchema.safeParse(JSON.parse(JSON.stringify(g))).success).toBe(true);
  });

  it("only a good Townsfolk or Outsider may be chosen (decision 1 A): a Drunk and a Goon are fine; the Demon, a Minion, the Grandmother and a Traveller are not", () => {
    const g = game0();
    for (const id of ["p2", "p3", "p5", "p6"]) expect(grandchildIntents(g, bindOf(g, "p0"), bindOf(g, id), teamOf), id).toMatchObject({ ok: true });
    for (const id of ["p0", "p1", "p4"]) expect(grandchildIntents(g, bindOf(g, "p0"), bindOf(g, id), teamOf), id).toMatchObject({ ok: false });
    const traveller = patchPlayer(g, "p2", { isTraveler: true });
    expect(grandchildIntents(traveller, bindOf(traveller, "p0"), bindOf(traveller, "p2"), teamOf)).toMatchObject({ ok: false });
    const evilTownsfolk = patchPlayer(g, "p2", { actualAlignment: "evil" });
    expect(grandchildIntents(evilTownsfolk, bindOf(evilTownsfolk, "p0"), bindOf(evilTownsfolk, "p2"), teamOf)).toMatchObject({ ok: false });
  });

  it("choosing again moves the marker in one transaction (never two Grandchildren)", () => {
    const first = choose(game0(), "p2");
    const second = choose(first, "p5");
    expect(grandchildMarkers(second.players).map(({ holder }) => holder.id)).toEqual(["p5"]);
  });

  it("the marker is inert once the Grandmother stopped being the Grandmother: a changed identity epoch, a changed character, a second Grandmother", () => {
    const g = choose(game0(), "p2");
    const newEpoch = patchPlayer(g, "p0", { packetEpoch: "later" });
    expect(grandchildLinkOf(newEpoch.players)).toMatchObject({ kind: "single", valid: false, markers: 0 });
    expect(grandmotherOf(newEpoch.players, newEpoch.players.p2)).toBeNull();
    expect(grandchildLinkOf(patchPlayer(g, "p0", { actualRole: "chef" }).players)).toEqual({ kind: "none" });
    expect(grandchildLinkOf(patchPlayer(g, "p5", { actualRole: "grandmother" }).players)).toEqual({ kind: "many" });
  });

  it("the marker holder who stops being good keeps the marker (the app never removes it); the link still names them", () => {
    const g = patchPlayer(choose(game0(), "p2"), "p2", { actualAlignment: "evil" });
    expect(grandchildLinkOf(g.players)).toMatchObject({ valid: true });
    expect(grandmotherOf(g.players, g.players.p2)?.id).toBe("p0");
  });

  it("the GRANDCHILD disc is drawn from the official token catalogue, on the Grandchild only", () => {
    const g = choose(game0(), "p2");
    expect(officialEffectPresentation(g.players.p2!).tokens.map((token) => token.key)).toEqual(["grandmother:grandchild"]);
    expect(officialEffectPresentation(g.players.p3!).tokens).toEqual([]);
  });
});

describe("Grandmother -- the night order", () => {
  const rows = (g: StorytellerLobbyRecord, isFirst: boolean) =>
    computeNightOrder(g.players, g.seatOrder, proofScript, isFirst, g).filter((row) => row.kind === "player" && row.effectiveRoleId === "grandmother");
  it("one wake row on the first night, none on any other night (alive or dead)", () => {
    const g = choose(game0(), "p2");
    expect(rows(g, true)).toHaveLength(1);
    expect(rows({ ...g, day: 2 }, false)).toHaveLength(0);
    expect(rows(patchPlayer({ ...g, day: 2 }, "p0", { alive: false }), false)).toHaveLength(0);
  });
});

describe("Grandmother -- the setup choice", () => {
  const SETUP_ROLES = ["grandmother", "sailor", "tinker", "gossip", "innkeeper", "godfather", "shabaloth"];
  const state = () => store.getState();
  const game = () => state().game!;
  const idOf = (role: string) => Object.values(game().players).find((player) => player.actualRole === role)!.id;
  const setup = () => grandmotherSetup(selectSetupContext(game(), badMoonRising));
  const blocker = () => readinessFindings(selectSetupContext(game(), badMoonRising)).find((finding) => finding.code === "grandchild");
  const markers = () => grandchildMarkers(game().players).map(({ holder }) => holder.id);
  function prepare(roles = SETUP_ROLES) {
    state().newGame(badMoonRising.id, { plannedPlayerCount: roles.length, plannedRoles: roles });
    for (let i = 0; i < roles.length; i++) state().addPlayerToSeat(`Player ${i}`);
    expect(state().dealRolePool().ok).toBe(true);
    store.setState({ undoStack: [], localSeq: 0 });
  }
  beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, terminalClose: null, undoStack: [], localSeq: 0, customScripts: {} }); });

  it("a Grandmother in the deal makes the Grandchild required before Night 1; choosing one satisfies it; Undo takes it back", () => {
    prepare();
    expect(setup()).toMatchObject({ required: true, status: "missing" });
    expect(blocker()).toMatchObject({ severity: "blocker", actions: ["begin"], message: "Choose the Grandchild." });
    expect(setupReadiness(readinessFindings(selectSetupContext(game(), badMoonRising)), "begin")).toMatchObject({ ok: false });
    expect(state().setSetupGrandchild(bindOf(game(), idOf("sailor")), captureCharacterActionContext())).toMatchObject({ ok: true, changed: true });
    expect(setup()).toMatchObject({ status: "ready", target: bindOf(game(), idOf("sailor")) });
    expect(blocker()).toBeUndefined();
    expect(state().undoStack).toHaveLength(1);
    state().undo();
    expect(setup()).toMatchObject({ status: "missing" });
    expect(markers()).toEqual([]);
  });

  it("a game with no Grandmother has no Grandchild row and no blocker; the Grandmother is no longer on the manual-review list", () => {
    prepare(["sailor", "tinker", "gossip", "innkeeper", "godfather", "shabaloth", "chambermaid"]);
    expect(setup()).toMatchObject({ required: false, status: "ready" });
    expect(blocker()).toBeUndefined();
    prepare();
    const manual = analyzeSetup(selectSetupContext(game(), badMoonRising)).findings.filter((finding) => finding.code.startsWith("manual-roles"));
    expect(manual.map((finding) => finding.message).join(" ")).not.toContain("Grandmother");
  });

  it("refuses the Demon, a Minion, the Grandmother, a stale seat and a second choice, changing nothing", () => {
    prepare();
    const before = game();
    for (const role of ["shabaloth", "godfather", "grandmother"]) expect(state().setSetupGrandchild(bindOf(game(), idOf(role)), captureCharacterActionContext()), role).toMatchObject({ ok: false });
    expect(state().setSetupGrandchild({ playerId: idOf("sailor"), participantId: "former" }, captureCharacterActionContext())).toMatchObject({ ok: false });
    expect(game()).toBe(before);
    expect(state().setSetupGrandchild(bindOf(game(), idOf("tinker")), captureCharacterActionContext())).toMatchObject({ ok: true });
    const chosen = game();
    expect(state().setSetupGrandchild(bindOf(game(), idOf("gossip")), captureCharacterActionContext())).toMatchObject({ ok: false });
    expect(game()).toBe(chosen);
    expect(markers()).toEqual([idOf("tinker")]);
  });

  it("a redeal that moves the Grandmother leaves the old marker naming nobody, and the new choice replaces it in the same commit", () => {
    prepare();
    state().setSetupGrandchild(bindOf(game(), idOf("sailor")), captureCharacterActionContext());
    expect(state().swapSetupRoles(idOf("grandmother"), idOf("gossip")).ok).toBe(true);
    expect(setup()).toMatchObject({ status: "missing" });
    expect(markers()).toHaveLength(1);
    expect(state().setSetupGrandchild(bindOf(game(), idOf("sailor")), captureCharacterActionContext())).toMatchObject({ ok: true });
    expect(markers()).toEqual([idOf("sailor")]);
    expect(grandchildLinkOf(game().players)).toMatchObject({ valid: true });
  });

  it("two Grandmothers stay by hand", () => {
    prepare(["grandmother", "grandmother", "tinker", "gossip", "innkeeper", "godfather", "shabaloth"]);
    expect(setup()).toMatchObject({ status: "manual", required: true });
    expect(blocker()).toBeUndefined();
  });

  it("the Grandchild is never in any projection: nothing in the public view or any player's packet names the marker", () => {
    prepare();
    state().setSetupGrandchild(bindOf(game(), idOf("sailor")), captureCharacterActionContext());
    const text = JSON.stringify([projectLobbyToPublic(game(), {}), projectLobbyToSelfMap(game(), buildRegistry(badMoonRising))]);
    expect(text).not.toMatch(/grandchild|Grandchild|GRANDCHILD|grandmother"?:|effects/);
  });
});
