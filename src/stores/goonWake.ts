import { isTrulyAlive } from "./lifeState";
import type { Alignment, GameHistoryRecord, PlayerId, STPlayerRecord } from "./types";

/**
 * BM-4c (https://wiki.bloodontheclocktower.com/Goon): "if their alignment differs, rotate the Goon's token, wake the Goon, give them a
 * thumbs-up or a thumbs-down". Derived on every call from tonight's Current State and History (never stored), so Undo and reload agree:
 * the Goon's Actual Alignment changed tonight (a gameplay record, not a correction), it still has that alignment, it is truly alive, and
 * the chooser who made it drunk (the Goon's DRUNK Effect applied tonight) is still known. The Night order lists one "Wake the Goon" row
 * right after that chooser, only then.
 */
export type GoonWake = { goon: STPlayerRecord & { participantId: string }; chooser: STPlayerRecord | null; alignment: Alignment };

export function goonWakesTonight(
  players: Readonly<Record<PlayerId, STPlayerRecord>>,
  history: readonly GameHistoryRecord[] | undefined,
  day: number | undefined,
): GoonWake[] {
  if (day === undefined || !history?.length) return [];
  const out: GoonWake[] = [];
  for (const goon of Object.values(players)) {
    if (goon.isEmpty || !goon.participantId || goon.actualRole !== "goon" || !isTrulyAlive(goon) || !goon.actualAlignment) continue;
    const participantId = goon.participantId;
    const flipped = history.some((record) => record.category === "alignment" && !record.correction && record.participant.kind === "participant"
      && record.participant.participantId === participantId && record.moment?.phase === "night" && record.moment.day === day
      && record.change?.kind === "value" && (record.change.to as { actualAlignment?: Alignment }).actualAlignment === goon.actualAlignment);
    if (!flipped) continue;
    const chooser = Object.values(players).find((player) => !player.isEmpty && player.effects.some((effect) =>
      effect.type === "drunk" && effect.sourceCharacter === "goon" && effect.sourceParticipant?.kind === "participant"
      && effect.sourceParticipant.participantId === participantId && effect.appliedAt?.phase === "night" && effect.appliedAt.day === day));
    if (!chooser) continue;
    out.push({ goon: goon as STPlayerRecord & { participantId: string }, chooser, alignment: goon.actualAlignment });
  }
  return out;
}
