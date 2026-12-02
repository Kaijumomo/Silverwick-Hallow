// BM-5 (PO decision Q5 A, 2026-12-01) -- the Po's hand-placed 3 ATTACKS and the Pukka's hand-placed POISONED record real state: the same Effects the
// guided wake writes, placed in one commit (one Undo), drawn as the official tokens, and taken away with the ordinary Effect removal.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import { useStorytellerStore as store } from "@/stores/storytellerStore";
import { usePrivacyStore } from "@/stores/privacyStore";
import { bind, openInStore, patchPlayer, pick, plan, planned, proofGame, proofQuery, proofRegistry, request } from "@/test/proofFixtures";
import { marksOn, removeMarkLabelled } from "@/test/v6Night";
import { placeReminder } from "@/features/grimoire-v6/board/marks";
import type { StorytellerLobbyRecord } from "./types";

const game = () => store.getState().game!;
const entry = (role: string, label: string) => ({ role: proofRegistry.get(role)!, label });
const place = (role: string, label: string, id: string) => placeReminder(id, game().players[id]!.participantId, entry(role, label));
const charges = () => game().players.p0!.effects.filter((e) => e.type === "poCharged" && e.state === "active");
const pending = () => Object.values(game().players).flatMap((p) => p.effects.filter((e) => e.type === "poisoned" && e.sourceCharacter === "pukka" && e.lifetime.kind === "manual" && e.state === "active").map(() => p.id));
beforeEach(() => { localStorage.clear(); store.setState({ game: null, lobby: null, undoStack: [] }); usePrivacyStore.setState({ enabled: false }); });
afterEach(() => cleanup());

describe("hand-placed 3 ATTACKS", () => {
  // p0 po, p1 chef, p2 fool, p3 empath, p4 washerwoman, p5 saint, p6 monk
  const ROLES = ["po", "chef", "fool", "empath", "washerwoman", "saint", "monk"];

  it("charges the Po, draws the official token, is one Undo, and the next wake needs three attacks", () => {
    openInStore(proofGame(ROLES, "night", 3));
    expect(place("po", "3 Attacks", "p0")).toEqual({ ok: true });
    expect(charges()).toHaveLength(1);
    expect(marksOn("p0").map((mark) => mark.label)).toContain("3 Attacks");
    expect(store.getState().undoStack).toHaveLength(1);
    const g = game();
    // the guided wake agrees: a charged Po must choose three
    expect(plan(g, request(g, "p0", "po", { target: pick(g, "p1"), triple: pick(g) }))).toMatchObject({ ok: false, code: "illegal" });
    const next = planned(plan(g, request(g, "p0", "po", { target: pick(g), triple: pick(g, "p1", "p3", "p4") })));
    expect(next.players.p1!.alive || next.players.p3!.alive).toBe(false);
    store.getState().undo();
    expect(charges()).toHaveLength(0);
  });

  it("taking the token away removes the charge", () => {
    openInStore(proofGame(ROLES, "night", 3));
    place("po", "3 Attacks", "p0");
    removeMarkLabelled("p0", /3 Attacks/);
    expect(charges()).toHaveLength(0);
  });

  it("belongs on the Po's own seat, once", () => {
    openInStore(proofGame(ROLES, "night", 3));
    expect(place("po", "3 Attacks", "p1")).toMatchObject({ ok: false });
    expect(place("po", "3 Attacks", "p0")).toEqual({ ok: true });
    expect(place("po", "3 Attacks", "p0")).toMatchObject({ ok: false, message: "The Po is already charged." });
  });

  it("a Dead token on the Po stays plain notation", () => {
    openInStore(proofGame(ROLES, "night", 3));
    expect(place("po", "Dead", "p1")).toEqual({ ok: true });
    expect(game().players.p1!.alive).toBe(true);
    expect(charges()).toHaveLength(0);
  });
});

describe("hand-placed Pukka POISONED", () => {
  // p0 pukka, p1 chef, p2 fool, p3 empath, p4 washerwoman, p5 saint, p6 monk
  const ROLES = ["pukka", "chef", "fool", "empath", "washerwoman", "saint", "monk"];

  it("records the pending poison on that player: they are poisoned now and the Pukka's next wake kills them; one Undo; the official token is drawn", () => {
    openInStore(proofGame(ROLES, "night", 2));
    expect(place("pukka", "Poisoned", "p1")).toEqual({ ok: true });
    expect(pending()).toEqual(["p1"]);
    expect(marksOn("p1").map((mark) => mark.label)).toContain("Poisoned");
    expect(proofQuery(game()).abilityFunctions(bind(game(), "p1"))).toMatchObject({ known: true, value: false });
    expect(store.getState().undoStack).toHaveLength(1);
    const g: StorytellerLobbyRecord = { ...game(), day: 3 };
    const next = planned(plan(g, request(g, "p0", "pukka", { target: pick(g, "p3") })));
    expect(next.players.p1!.alive).toBe(false);
    store.getState().undo();
    expect(pending()).toEqual([]);
  });

  it("taking the token away lifts the poison", () => {
    openInStore(proofGame(ROLES, "night", 2));
    place("pukka", "Poisoned", "p1");
    removeMarkLabelled("p1", /Poisoned/);
    expect(pending()).toEqual([]);
    expect(proofQuery(game()).abilityFunctions(bind(game(), "p1"))).toMatchObject({ known: true, value: true });
  });

  it("review fix: a dead Pukka seat does not block a Scarlet Woman who became the Pukka, and the Pukka cannot be poisoned by their own token", () => {
    const roles = ["pukka", "chef", "fool", "empath", "washerwoman", "saint", "monk"];
    const succeeded = patchPlayer(patchPlayer(proofGame(roles, "night", 2), "p0", { alive: false }), "p1", { actualRole: "pukka" } as never);
    openInStore(succeeded);
    expect(place("pukka", "Poisoned", "p2")).toEqual({ ok: true });
    openInStore(proofGame(roles, "night", 2));
    expect(place("pukka", "Poisoned", "p0")).toMatchObject({ ok: false });
    expect(pending()).toEqual([]);
  });

  it("refuses a second pending victim, a dead Pukka, and a game with no Pukka", () => {
    openInStore(proofGame(ROLES, "night", 2));
    place("pukka", "Poisoned", "p1");
    expect(place("pukka", "Poisoned", "p2")).toMatchObject({ ok: false });
    openInStore(patchPlayer(proofGame(ROLES, "night", 2), "p0", { alive: false }));
    expect(place("pukka", "Poisoned", "p1")).toMatchObject({ ok: false, message: "The Pukka is dead: their poison does not work." });
    openInStore(proofGame(["imp", "chef", "fool", "empath", "washerwoman", "saint", "monk"], "night", 2));
    expect(place("pukka", "Poisoned", "p1")).toMatchObject({ ok: false, message: "There is no Pukka in play." });
  });
});
