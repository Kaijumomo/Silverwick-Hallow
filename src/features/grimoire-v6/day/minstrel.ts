import { MINSTREL_EVERYONE_DRUNK, MINSTREL_NOT_TRIGGERED } from "@/stores/gameRuleFactRegistry";
import { minstrelQuestion } from "@/stores/minstrelDrunk";
import { useStorytellerStore } from "@/stores/storytellerStore";
import type { V6Ctx } from "../ctx";
import { flash } from "../v6Store";

/**
 * BM-4b (PO decision Q5 A, 2026-11-30): the one Yes / No the Day card asks when today's execution killed a player the rules cannot settle as a
 * Minion (a Recluse or Spy: they "may register as" one) or the Minstrel's sobriety is not recorded. Every other execution is settled by the rules
 * and asks nothing: a Minion who dies makes everyone drunk by itself, and anything else does nothing. The row is optional (like the Gossip's), so it
 * never raises the Day button's "!". Yes records EVERYONE IS DRUNK (the same fact the execution would have recorded; one Undo); No records only that
 * the question was answered (the row goes away; nobody is drunk). Never in Privacy Mode or an ended game.
 */
export function minstrelRow(ctx: V6Ctx): { executed: string; reason: string; id: string } | null {
  if (ctx.privacy || ctx.ended || ctx.game.phase !== "day" || !ctx.script) return null;
  const question = minstrelQuestion(ctx.game, { script: ctx.script, registry: ctx.registry });
  if (!question) return null;
  const event = [...ctx.game.lifeEventWindow.events].reverse().find((event) => event.kind === "execution" && event.outcome === "died"
    && event.moment.phase === "day" && event.moment.day === ctx.game.day && event.subject.participantId === question.executed.participantId);
  return event ? { executed: question.executed.name || `Seat ${question.executed.seat + 1}`, reason: question.reason, id: event.id } : null;
}

/** The row's Yes or No pill. */
export function answerMinstrel(ctx: V6Ctx, yes: boolean): void {
  const row = minstrelRow(ctx);
  if (!row) { flash("The Minstrel's question is no longer open."); return; }
  const store = useStorytellerStore.getState();
  if (store.game !== ctx.game) { flash("The game changed. Tap again."); return; }
  const minstrel = Object.values(ctx.game.players).find((player) => !player.isEmpty && player.actualRole === "minstrel");
  const result = store.resolveGameRuleFacts({ intents: [{ kind: "apply", type: yes ? MINSTREL_EVERYONE_DRUNK : MINSTREL_NOT_TRIGGERED }],
    resolutionId: row.id, ...(minstrel && yes ? { context: { provenance: { sourcePlayer: minstrel.id, sourceCharacter: "minstrel" } } } : {}) });
  if (!result.ok) { flash(result.message); return; }
  flash(yes ? "Everyone is drunk until dusk tomorrow." : "Nobody is drunk from the Minstrel.");
}
