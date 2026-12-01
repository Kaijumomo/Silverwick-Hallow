// BM-4c -- the Goon's rider is ONE shared rule (abilities/characters/goon.ts) called by the ability coordinator for every guided night
// resolution. Like the Grandmother's rider, an architecture test fails when a new night chooser or a new seam skips it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERIFIED_DESCRIPTORS } from "./index";
import { GOON_EXCLUDED_CHOICES, goonRider } from "./goon";
import { bind, impair, proofGame, proofQuery } from "@/test/proofFixtures";
import type { AbilityInputs } from "@/abilities/semantics";

const read = (path: string) => readFileSync(path, "utf8");
const chooses = (descriptor: (typeof VERIFIED_DESCRIPTORS)[number]) =>
  descriptor.inputs.some((input) => input.kind === "participant" && input.source === "player") && descriptor.timing.some((t) => t !== "day");

describe("Goon rider architecture", () => {
  it("the ability coordinator calls the rider on every guided night path, and nowhere else decides it", () => {
    const coordinator = read("src/stores/abilityResolution.ts");
    expect(coordinator).toContain("goonRider(query");
    expect(coordinator).toContain("goonOperations(game, actorBinding");
    expect(coordinator.match(/goonRider\(/g)).toHaveLength(1);
  });

  it("every verified night chooser is either decided by the rider or explicitly excluded (a new character is a decision)", () => {
    const choosers = VERIFIED_DESCRIPTORS.filter(chooses).map((d) => d.roleId).sort();
    expect(choosers).toEqual(["alhadikhia", "assassin", "barber", "cerenovus", "devilsadvocate", "dreamer", "exorcist", "fanggu", "fortuneteller", "gambler", "godfather",
      "gossip", "harlot", "imp", "innkeeper", "moonchild", "monk", "nodashii", "pithag", "po", "poisoner", "pukka", "professor", "ravenkeeper", "sailor", "seamstress",
      "shabaloth", "snakecharmer", "vigormortis", "vortox", "witch", "zombuul"].sort());
    expect([...GOON_EXCLUDED_CHOICES].sort()).toEqual(["barber", "gossip", "klutz", "moonchild", "professor", "slayer"]);
  });

  it.each(VERIFIED_DESCRIPTORS.filter((d) => chooses(d) && !GOON_EXCLUDED_CHOICES.has(d.roleId)).map((d) => [d.roleId, d] as const))(
    "%s naming the Goon triggers the rider", (roleId, descriptor) => {
      const game = proofGame([roleId === "goon" ? "chef" : roleId, "goon", "chef", "imp"]);
      const inputs: Record<string, AbilityInputs[string]> = {};
      for (const input of descriptor.inputs) {
        if (input.kind === "participant" && input.source === "player") inputs[input.id] = { kind: "participant", participants: Array.from({ length: input.count ?? 1 }, () => bind(game, "p1")) };
      }
      const rider = goonRider(proofQuery(game), { descriptor, roleId, inputs, actor: bind(game, "p0"), path: "nightOrder" });
      // Al-Hadikhia's three picks are made in one go: the Goon makes it drunk at whatever place it is named. Here it is named at every place.
      expect(rider.kind).toBe("triggers");
    });

  it("the seams that do not go through the coordinator keep the Goon by hand (the Butler's Master, the Bureaucrat's pick)", () => {
    expect(read("src/stores/butlerSelection.ts")).toMatch(/actualRole === "goon"/);
    expect(read("src/stores/voting.ts")).toMatch(/actualRole === "goon"/);
  });

  it("a Shabaloth picking someone before a Goon who is drunk now goes by hand: the earlier attack may end what makes it drunk", () => {
    const game = impair(proofGame(["shabaloth", "courtier", "goon", "imp"]), "p2", "drunk");
    const descriptor = VERIFIED_DESCRIPTORS.find((d) => d.roleId === "shabaloth")!;
    const call = (picks: string[]) => goonRider(proofQuery(game), { descriptor, roleId: "shabaloth",
      inputs: { targets: { kind: "participant", participants: picks.map((id) => bind(game, id)) } }, actor: bind(game, "p0"), path: "nightOrder" });
    expect(call(["p1", "p2"]).kind).toBe("unsupported");
    // a drunk Goon named FIRST is simply a Goon that does not work: nothing earlier can change that
    expect(call(["p2", "p1"]).kind).toBe("none");
  });

  it("the Day entry never triggers it", () => {
    const game = proofGame(["slayer", "goon", "chef", "imp"], "day");
    const descriptor = VERIFIED_DESCRIPTORS.find((d) => d.roleId === "monk")!;
    const rider = goonRider(proofQuery(game), { descriptor, roleId: "monk", inputs: { target: { kind: "participant", participants: [bind(game, "p1")] } }, actor: bind(game, "p0"), path: "dayEntry" });
    expect(rider.kind).toBe("none");
  });
});
