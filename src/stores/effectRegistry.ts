import { isEffectActive } from "./effects";
import type { EffectRecord, STPlayerRecord } from "./types";

/**
 * Phase 10B: the centralized Effect definition / presentation registry.
 *
 * PRESENTATION ONLY. It says how a semantic Effect type is named and drawn;
 * it never says what the Effect does. It is not a closed legal enum: any
 * other `type` (future, custom, homebrew) stays valid Storyteller
 * bookkeeping and is drawn as its own "custom" indicator, with no invented
 * rules behavior anywhere.
 *
 * Several semantic Effects may share one visual indicator: "Protected" is a
 * visual family, not a mechanic -- `protected` (the generic manual marker),
 * `safeFromDemon` and `cannotDie` all show the Protected indicator while
 * remaining distinct, independently evaluated Effects underneath.
 */

export type EffectVisualFamily =
  | "impairment"
  | "protection"
  | "abilityState"
  | "obligation"
  | "conditional"
  | "registration"
  | "custom";

/** One glanceable Grimoire indicator. Effect instances sharing a `key`
 * aggregate into one indicator (with a multiplicity count). */
export type EffectIndicatorDefinition = {
  key: string;
  label: string;
  family: EffectVisualFamily;
};

export type EffectDefinition = {
  /** The semantic Effect type stored on EffectRecord.type. */
  type: string;
  /** Display name of this semantic Effect. */
  label: string;
  /** The indicator it is drawn with. */
  indicator: string;
  description?: string;
};

const INDICATORS: Record<string, EffectIndicatorDefinition> = {
  drunk: { key: "drunk", label: "Drunk", family: "impairment" },
  poisoned: { key: "poisoned", label: "Poisoned", family: "impairment" },
  protected: { key: "protected", label: "Protected", family: "protection" },
  soberHealthy: { key: "soberHealthy", label: "Sober & healthy", family: "abilityState" },
  abilityLost: { key: "abilityLost", label: "No ability", family: "abilityState" },
  mad: { key: "mad", label: "Mad", family: "obligation" },
  marked: { key: "marked", label: "Marked", family: "conditional" },
  cursed: { key: "cursed", label: "Cursed", family: "conditional" },
  registration: { key: "registration", label: "Registers falsely", family: "registration" },
  redHerring: { key: "redHerring", label: "Red Herring", family: "registration" },
};

/** Known semantic Effect types. Adding one here never changes mechanics. */
const DEFINITIONS: Record<string, EffectDefinition> = {
  drunk: { type: "drunk", label: "Drunk", indicator: "drunk", description: "Has no ability but believes they do." },
  poisoned: { type: "poisoned", label: "Poisoned", indicator: "poisoned", description: "Has no ability but believes they do." },
  protected: { type: "protected", label: "Protected", indicator: "protected",
    description: "Generic protection marker. Storyteller bookkeeping only -- Silverwick draws no rules conclusion from it." },
  safeFromDemon: { type: "safeFromDemon", label: "Safe from the Demon", indicator: "protected" },
  cannotDie: { type: "cannotDie", label: "Cannot die", indicator: "protected" },
  witchCurse: { type: "witchCurse", label: "Cursed by the Witch", indicator: "cursed",
    description: "Dies if they nominate before the next Night, while the Witch still has the ability." },
  retainsAbility: { type: "retainsAbility", label: "Has ability", indicator: "abilityState",
    description: "A Minion the Vigormortis killed keeps its ability while that Vigormortis lives and functions." },
  moonchildChoice: { type: "moonchildChoice", label: "Moonchild's choice", indicator: "marked",
    description: "The good player the Moonchild publicly chose: they die tonight unless protected, if the Moonchild still has the ability." },
  moonchildUnaffected: { type: "moonchildUnaffected", label: "Moonchild's choice (no effect)", indicator: "marked",
    description: "The Moonchild publicly chose an evil player: nothing happens. Kept so the Day does not ask for the same choice twice; it draws no token." },
  shabalothChosen: { type: "shabalothChosen", label: "Chosen by the Shabaloth", indicator: "marked",
    description: "One of the two players the Shabaloth chose on its last night; if dead, it may be regurgitated at the next Dusk." },
  shabalothAlive: { type: "shabalothAlive", label: "Regurgitated", indicator: "abilityState",
    description: "A player the Shabaloth regurgitated: alive again with their ability." },
  survivesExecution: { type: "survivesExecution", label: "Survives execution", indicator: "protected",
    description: "The Devil's Advocate's chosen player: if executed before dusk, they do not die, while the Devil's Advocate has the ability." },
  devilsAdvocateChoice: { type: "devilsAdvocateChoice", label: "Devil's Advocate's choice", indicator: "marked",
    description: "The player the Devil's Advocate chose; it cannot choose them again the next night. It draws no token." },
  exorcistChosen: { type: "exorcistChosen", label: "Chosen by the Exorcist", indicator: "marked",
    description: "The player the Exorcist chose last night; it cannot choose them again the next night. If the Demon was told, the Demon does not wake for their own ability that night." },
  poCharged: { type: "poCharged", label: "Po charged", indicator: "marked",
    description: "The Po chose no-one last night: tonight it chooses three players, one at a time. Drawn as the official 3 ATTACKS token; it clears when the three attacks are made and goes if the Po changes character." },
  gainedAbility: { type: "gainedAbility", label: "Gained ability", indicator: "abilityState",
    description: "The Philosopher's chosen character: the ability it gained. The board draws IS THE PHILOSOPHER when its token was swapped." },
  soberHealthy: { type: "soberHealthy", label: "Sober & healthy", indicator: "soberHealthy" },
  abilityLost: { type: "abilityLost", label: "No ability", indicator: "abilityLost" },
  mad: { type: "mad", label: "Mad", indicator: "mad",
    description: "The Cerenovus's choice: mad about being a character through tomorrow and the next night, while the Cerenovus functions. The Storyteller judges whether they tried." },
  twin: { type: "twin", label: "Twin", indicator: "marked",
    description: "The Evil Twin's other Twin, chosen by the Storyteller. Whether the pair stands is read from the two players' alignments; the reminder never moves by itself." },
  grandchild: { type: "grandchild", label: "Grandchild", indicator: "marked",
    description: "The Grandmother's Grandchild, chosen by the Storyteller before the first night. It names the Grandmother; the Grandchild is never told. If the Demon kills them, the Grandmother dies too. The reminder never moves by itself." },
  jugglerGuess: { type: "jugglerGuess", label: "Juggler's guess", indicator: "marked",
    description: "One of the Juggler's first-Day guesses: a player and a character, and whether it was correct when made. A correct one draws the official CORRECT token." },
  jugglerGuessesDone: { type: "jugglerGuessesDone", label: "Juggler's guesses done", indicator: "marked",
    description: "The Juggler finished guessing that Day. It draws no token." },
  abnormal: { type: "abnormal", label: "Abnormal", indicator: "marked",
    description: "The Mathematician's ABNORMAL mark: this player's ability worked abnormally since dawn due to another character. Counted at the Mathematician's wake, cleared there, gone at dawn." },
  livesOn: { type: "livesOn", label: "Lives on", indicator: "abilityState",
    description: "Storyteller-only: the Zombuul registers as dead but lives on after its first death. Recorded and ended only by the life controls; never shown to players." },
  marked: { type: "marked", label: "Marked", indicator: "marked" },
  registersFalsely: { type: "registersFalsely", label: "Registers falsely", indicator: "registration" },
  fortuneTellerRedHerring: { type: "fortuneTellerRedHerring", label: "Red Herring", indicator: "redHerring",
    description: "Storyteller-private: the good player who registers as a Demon to the Fortune Teller." },
};

/** The order known indicators appear in; unknown ones follow. */
const INDICATOR_ORDER = Object.keys(INDICATORS);

/** Types recorded only through their own path, never offered by the advanced "Add effect" workflow: the Mathematician's ABNORMAL mark
 * is one per player and gone at dawn (PO Q18 A), which its own placement keeps and a manual Effect would not; the Zombuul's hidden
 * life (BM-2) is Life state, changed only by the life controls. */
const OWN_PATH_ONLY: ReadonlySet<string> = new Set(["abnormal", "livesOn"]);

/** Known types offered by the advanced "Add effect" workflow (any other
 * type can still be typed in as a custom Effect). */
export const KNOWN_EFFECT_TYPES: readonly EffectDefinition[] = Object.values(DEFINITIONS).filter((definition) => !OWN_PATH_ONLY.has(definition.type));

const own = <T,>(map: Record<string, T>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

/** "my-curse_mark" -> "My curse mark"; used for unknown/custom types. */
export function humanizeEffectType(type: string): string {
  const words = type.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-:]+/g, " ").trim().toLowerCase();
  return words ? words[0]!.toUpperCase() + words.slice(1) : "Effect";
}

/** The definition of a semantic type; an unknown type gets a synthesized
 * "custom" definition (its own indicator), never an error. */
export function effectDefinitionOf(type: string): EffectDefinition {
  return own(DEFINITIONS, type) ?? { type, label: humanizeEffectType(type), indicator: `custom:${type}` };
}

export function effectIndicatorOf(type: string): EffectIndicatorDefinition {
  const definition = effectDefinitionOf(type);
  return own(INDICATORS, definition.indicator)
    ?? { key: definition.indicator, label: definition.label, family: "custom" };
}

export type EffectIndicatorSummary = {
  indicator: EffectIndicatorDefinition;
  /** Currently applying (active) instances. */
  activeCount: number;
  /** Stored but suppressed instances. */
  suppressedCount: number;
  /** Every stored instance behind this indicator, in stored order. */
  instances: EffectRecord[];
};

function groupBy(effects: readonly EffectRecord[]): EffectIndicatorSummary[] {
  const groups = new Map<string, EffectIndicatorSummary>();
  for (const effect of effects) {
    const indicator = effectIndicatorOf(effect.type);
    let group = groups.get(indicator.key);
    if (!group) {
      group = { indicator, activeCount: 0, suppressedCount: 0, instances: [] };
      groups.set(indicator.key, group);
    }
    group.instances.push(effect);
    if (isEffectActive(effect)) group.activeCount++;
    else group.suppressedCount++;
  }
  const rank = (key: string) => {
    const index = INDICATOR_ORDER.indexOf(key);
    return index < 0 ? INDICATOR_ORDER.length : index;
  };
  // Stable: known indicators in registry order, unknown by first appearance.
  return [...groups.values()].sort((a, b) => rank(a.indicator.key) - rank(b.indicator.key));
}

/** Every stored instance grouped by indicator (Player Drawer: "Poisoned ×2",
 * suppressed ones included and counted separately). */
export function effectGroups(player: Pick<STPlayerRecord, "effects">): EffectIndicatorSummary[] {
  return groupBy(player.effects);
}

/** The Grimoire's glanceable indicators: only EFFECTIVE (active) Effects,
 * one indicator per visual key -- never one badge per EffectRecord. */
export function effectIndicators(player: Pick<STPlayerRecord, "effects">): EffectIndicatorSummary[] {
  return groupBy(player.effects.filter(isEffectActive));
}

/** "Poisoned" / "Poisoned, 2 active effects" -- state and multiplicity in
 * words, never color, icon shape or hover alone. */
export function effectIndicatorLabel(summary: Pick<EffectIndicatorSummary, "indicator" | "activeCount" | "suppressedCount">): string {
  const parts = [summary.indicator.label];
  if (summary.activeCount > 1) parts.push(`${summary.activeCount} active effects`);
  if (summary.suppressedCount > 0) parts.push(`${summary.suppressedCount} suppressed`);
  return parts.join(", ");
}

/** The Grimoire token's accessible Effect summary, e.g. "Poisoned, 2 active
 * effects; Drunk" -- or "" when nothing applies. */
export function effectAccessibleSummary(player: Pick<STPlayerRecord, "effects">): string {
  return effectIndicators(player).map(effectIndicatorLabel).join("; ");
}
