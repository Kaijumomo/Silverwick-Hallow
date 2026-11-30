import { CANONICAL_ABILITY_SEMANTICS } from "@/abilities/semantics";
import { captureFingerprint, type AbilityResolutionRequest } from "@/stores/abilityResolution";
import { createRulesQuery } from "@/stores/rulesQuery";
import { captureCharacterActionContext, useStorytellerStore } from "@/stores/storytellerStore";
import type { STPlayerRecord } from "@/stores/types";
import type { V6Ctx } from "../ctx";
import { flash } from "../v6Store";
import { isTrulyAlive } from "@/stores/lifeState";

/**
 * BM-3a: the Tinker's "might die at any time" (https://wiki.bloodontheclocktower.com/Tinker), on the Tinker's own seat menu, Day or Night
 * (PO decision 3 A). The Storyteller decides when; Silverwick never does. One tap is one coordinator commit (one Undo):
 *  - working and not protected: a death (never an execution, so the Day does not end), with the Tinker as its source. By night the
 *    Tinker's official DEAD token is placed and the death stays hidden until dawn (the existing night withholding); by day it is
 *    announced at once;
 *  - protected (the Tea Lady, the Innkeeper, the Sailor, a Pit-Hag's Protected): nothing changes, and the toast says so;
 *  - drunk or poisoned ("a drunk Tinker can no longer die randomly"): nothing changes, and the toast says the ability is not working;
 *  - protection or sobriety that Silverwick cannot read (a generic Protected marker, a Pit-Hag night): the whole action stays the Storyteller's,
 *    exactly as for every other guided death; the toast gives the reason and the plain Kill is there.
 * The seat's plain Kill stays for any other reason. Only the real Tinker (the actual character) has the item: a Drunk or a Marionette
 * who believes they are the Tinker has no ability.
 */

const queryOf = (ctx: V6Ctx) => createRulesQuery(ctx.game, { registry: ctx.registry, script: ctx.script ?? null, semantics: CANONICAL_ABILITY_SEMANTICS });

/** Whether the seat menu offers "Tinker dies": a living, real Tinker in the Day or the Night, outside Privacy Mode and an ended game. */
export function tinkerMayDie(ctx: V6Ctx, player: STPlayerRecord | undefined): boolean {
  const { game } = ctx;
  return (game.phase === "day" || game.phase === "night") && !ctx.privacy && !ctx.ended && !!player && !player.isEmpty && !!player.participantId
    && isTrulyAlive(player) && player.actualRole === "tinker";
}

export function runTinker(ctx: V6Ctx, player: STPlayerRecord): void {
  const store = useStorytellerStore;
  const game = store.getState().game;
  const current = game?.players[player.id];
  const name = player.name || "The Tinker";
  if (!game || game !== ctx.game || !current || current.participantId !== player.participantId) { flash("The player changed. Reopen their menu before continuing."); return; }
  if (!tinkerMayDie(ctx, current)) { flash(`${name} cannot die from their ability right now.`); return; }
  const binding = { playerId: current.id, participantId: current.participantId! };
  const query = queryOf(ctx);
  const works = query.abilityFunctions(binding);
  if (!works.known) { flash(`${works.reason} Use Kill if ${name} should die.`); return; }
  if (!works.value) { flash(`${name} is drunk or poisoned, so their ability is not working: they do not die from it. Use Kill for any other reason.`); return; }
  const fingerprint = captureFingerprint(game, current.id);
  if (!fingerprint) { flash("The game changed. Tap again."); return; }
  const request = { mode: "guided", invocationPath: game.phase === "day" ? "dayEntry" : "nightOrder", fingerprint, roleId: "tinker", inputs: {} } as AbilityResolutionRequest;
  const result = store.getState().resolveAbility(request, CANONICAL_ABILITY_SEMANTICS, captureCharacterActionContext());
  if (!result.ok) { flash(`${result.message} Use Kill if ${name} should die.`); return; }
  const after = store.getState().game?.players[current.id];
  if (after && !isTrulyAlive(after)) flash(game.phase === "day" ? `Announce that ${name} died.` : `${name} dies at dawn.`);
  else flash(`${name} is protected and does not die.`);
}
