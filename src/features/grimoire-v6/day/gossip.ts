import { GOSSIP_FALSE_STATEMENT, GOSSIP_TRUE_STATEMENT } from "@/stores/gameRuleFactRegistry";
import { gossipStatement, livingGossips } from "@/abilities/characters/gossip";
import { useStorytellerStore } from "@/stores/storytellerStore";
import type { STPlayerRecord } from "@/stores/types";
import type { V6Ctx } from "../ctx";
import { flash } from "../v6Store";
import { isTrulyAlive } from "@/stores/lifeState";

/**
 * BM-3b: the Gossip's Day row (https://wiki.bloodontheclocktower.com/Gossip; PO decision 5 A). "Each day, you may make a public statement.
 * Tonight, if it was true, a player dies." Silverwick never judges truth: the Storyteller taps True or False (the Artist row's answer pills).
 * One tap is the whole commit (one Undo): a game-rule fact with the Gossip as its source, kept through that Night and gone when the next
 * Day begins. True is what the Night card reads; False only gives the row its done pill, and no death follows. One answer per Day: changing
 * a mistaken one is Undo, which brings the pills back. The row is optional, so it never raises the Day button's "!" (dayVisitRows, not
 * dayActionRows). Real Gossip only (the actual character, alive); never in Privacy Mode or an ended game. The statement is recorded whatever
 * the Gossip's state now: only tonight's state matters. With two living Gossips there is no row (one fact per type is stored): by hand.
 */

/** A living, real Gossip in the Day, outside Privacy Mode and an ended game, and the only one in play. */
export function gossipMayAnswer(ctx: V6Ctx, player: STPlayerRecord | undefined): player is STPlayerRecord {
  return ctx.game.phase === "day" && !ctx.privacy && !ctx.ended && !!player && !player.isEmpty && !!player.participantId
    && isTrulyAlive(player) && player.actualRole === "gossip" && livingGossips(ctx.game).length === 1;
}

/** What was recorded for this Gossip today, if anything. */
export const gossipAnswer = (ctx: V6Ctx, player: STPlayerRecord): "true" | "false" | null =>
  player.participantId ? gossipStatement(ctx.game, player.participantId) : null;

/** The row's True or False pill. */
export function answerGossip(ctx: V6Ctx, player: STPlayerRecord, truth: boolean): void {
  const name = player.name || "The Gossip";
  if (!gossipMayAnswer(ctx, player)) { flash(`${name} cannot make a statement right now.`); return; }
  if (gossipAnswer(ctx, player)) return;
  const store = useStorytellerStore.getState();
  if (store.game !== ctx.game) { flash("The game changed. Tap again."); return; }
  const result = store.resolveGameRuleFacts({ intents: [{ kind: "apply", type: truth ? GOSSIP_TRUE_STATEMENT : GOSSIP_FALSE_STATEMENT }],
    context: { provenance: { sourcePlayer: player.id, sourceCharacter: "gossip" } } });
  if (!result.ok) { flash(result.message); return; }
  flash(truth ? `${name}'s statement was true: they wake tonight.` : `${name}'s statement was false: nobody dies from it.`);
}
