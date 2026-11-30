// BM-3a: the Tinker's radial item ("Tinker dies"), Day and Night (PO decision 3 A).
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useStorytellerStore } from "@/stores/storytellerStore";
import { VotingProvider } from "@/features/voting/VotingWorkspace";
import { usePrivacyStore } from "@/stores/privacyStore";
import { begin, dawn, game, id, resetStores, setup, state, ok } from "@/test/bmWholeGame";
import { useV6Ctx } from "../ctx";
import { useV6Ui } from "../v6Store";
import { useBoardVm } from "../vm/board";

// Seats: tinker, chambermaid, innkeeper, fool, professor, godfather, zombuul (a Demon, so Demon bluffs are set).
const TABLE = ["tinker", "chambermaid", "innkeeper", "fool", "professor", "godfather", "zombuul"];
const wrapper = ({ children }: { children: ReactNode }) => <VotingProvider>{children}</VotingProvider>;
function mount() {
  return renderHook(() => {
    const g = useStorytellerStore((s) => s.game)!;
    const ctx = useV6Ctx(g);
    return { ctx, board: useBoardVm(ctx).vm as Record<string, any> };
  }, { wrapper });
}
const labels = (m: ReturnType<typeof mount>) => (m.result.current.board.rad.items ?? []).map((item: any) => item.label);
const tap = (m: ReturnType<typeof mount>, label: string) => act(() => { m.result.current.board.rad.items.find((item: any) => item.label === label).onClick(); });

beforeEach(() => { resetStores(); useV6Ui.getState().reset(); setup(TABLE); begin(); });

describe("BM-3a: the Tinker's seat menu", () => {
  it("offers Tinker dies on the first night, beside Kill, and on no other seat", () => {
    const m = mount();
    act(() => state().selectPlayer(id("tinker")));
    expect(labels(m)).toEqual(expect.arrayContaining(["Kill", "Tinker dies"]));
    act(() => state().selectPlayer(id("fool")));
    expect(labels(m)).not.toContain("Tinker dies");
  });

  it("is not offered in Privacy Mode or to a dead Tinker", () => {
    const m = mount();
    const t = id("tinker");
    act(() => state().selectPlayer(t));
    act(() => { usePrivacyStore.getState().setEnabled(true); });
    expect(labels(m)).not.toContain("Tinker dies");
    act(() => { usePrivacyStore.getState().setEnabled(false); });
    act(() => state().selectPlayer(t));
    expect(labels(m)).toContain("Tinker dies");
    tap(m, "Tinker dies");
    act(() => state().selectPlayer(t));
    expect(labels(m)).toEqual(expect.arrayContaining(["Revive"]));
    expect(labels(m)).not.toContain("Tinker dies");
  });

  it("Night: one tap kills the Tinker with the toast 'dies at dawn' and the official DEAD token; one Undo takes it back", () => {
    const m = mount();
    const t = id("tinker");
    act(() => state().selectPlayer(t));
    tap(m, "Tinker dies");
    expect(game().players[t]!.alive).toBe(false);
    expect(useV6Ui.getState().toast).toBe(`${game().players[t]!.name} dies at dawn.`);
    expect(game().players[t]!.reminders.map((reminder) => reminder.label)).toEqual(["Dead"]);
    act(() => { state().undo(); });
    expect(game().players[t]!.alive).toBe(true);
    expect(game().players[t]!.reminders).toHaveLength(0);
  });

  it("Day: the death is announced at once, is no execution, and the Day goes on", () => {
    dawn(["chambermaid", "innkeeper", "godfather"]);
    const m = mount();
    const t = id("tinker");
    act(() => state().selectPlayer(t));
    tap(m, "Tinker dies");
    expect(game().players[t]!.alive).toBe(false);
    expect(useV6Ui.getState().toast).toBe(`Announce that ${game().players[t]!.name} died.`);
    expect(game().phase).toBe("day");
    expect(game().lifeEventWindow.events.filter((event) => event.kind === "execution")).toHaveLength(0);
  });

  it("a protected Tinker (the Innkeeper's) does not die and the toast says so", () => {
    const inn = id("innkeeper"), t = id("tinker");
    // The Innkeeper protects the Tinker on the first night? The Innkeeper acts on later nights only, so protect through the Storyteller's own effect.
    ok(state().resolveEffects({ intents: [{ kind: "apply", target: { playerId: t, participantId: game().players[t]!.participantId! },
      effect: { type: "cannotDie", source: { playerId: inn, participantId: game().players[inn]!.participantId! }, sourceCharacter: "innkeeper", lifetime: { kind: "manual" } } }] }));
    const m = mount();
    act(() => state().selectPlayer(t));
    tap(m, "Tinker dies");
    expect(game().players[t]!.alive).toBe(true);
    expect(useV6Ui.getState().toast).toBe(`${game().players[t]!.name} is protected and does not die.`);
  });

  it("a poisoned Tinker's ability is not working: the toast says so and nothing changes", () => {
    const t = id("tinker");
    ok(state().resolveEffects({ intents: [{ kind: "apply", target: { playerId: t, participantId: game().players[t]!.participantId! }, effect: { type: "poisoned", lifetime: { kind: "manual" } } }] }));
    const m = mount();
    act(() => state().selectPlayer(t));
    const before = game();
    tap(m, "Tinker dies");
    expect(game()).toBe(before);
    expect(useV6Ui.getState().toast).toMatch(/drunk or poisoned, so their ability is not working/);
  });
});
