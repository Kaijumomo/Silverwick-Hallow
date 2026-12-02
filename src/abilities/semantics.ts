import { isCanonicalRole } from "@/data/canonical";
import { VERIFIED_DESCRIPTORS } from "./characters";
import { VERIFIED_MANUAL } from "./characters/classification";
import type { RoleRegistry } from "@/data/roleRegistry";
import type { HookScope } from "./modifiers";
import type { AbilityInformationValue, AbilityOutcome, ParticipantBinding } from "@/stores/abilityResolution";
import type { RulesQuery } from "@/stores/rulesQuery";
import type { Alignment, InformationActionId, ParticipantId, RoleDef, RoleId, STPlayerRecord } from "@/stores/types";

/**
 * Phase 10F: the Ability Semantics contract (PHASE10F Section 3.1).
 *
 * A canonical ability definition is a HYBRID:
 *  - a declarative descriptor (timing/invocation, usage, input requirements,
 *    the hook scopes its mechanics touch, the Information Actions it delivers,
 *    and the presentation the Night Order / workspace needs);
 *  - an optional small PURE evaluator for character-specific logic.
 *
 * Nothing here parses ability prose, night prompts or Reminder text. A
 * descriptor is data written (and tested) per character in a semantics module;
 * Silverwick never derives one from a RoleDef's text.
 *
 * Semantics attach ONLY when canonical ownership is proven through the existing
 * Role Ownership Boundary (isCanonicalRole on the definition the active
 * registry resolves -- the same gate Information Actions use). A homebrew
 * character that reuses an official RoleId inherits nothing; unsupported or
 * homebrew abilities go to the Manual workspace.
 */

/** When / how an ability is invoked. Vocabulary only -- the semantics module
 * of a character decides which apply. */
export type AbilityTiming =
  | "firstNight"
  | "otherNight"
  | "day"
  | "triggered"
  | "passive"
  | "setup";

/** How the Storyteller runs it: a participant wake, a Storyteller procedure
 * performed ABOUT a participant, a public Day claim, or no invocation at all. */
export type AbilityInvocation = "wake" | "procedure" | "publicClaim" | "none";

export type AbilityUsage =
  | { kind: "unlimited" }
  /** Once per game: committing a resolution of this ability uses it through
   * the Life boundary (useAbility) in the same final snapshot. */
  | { kind: "oncePerGame" };

/** Who supplies an input value. Silverwick never fills a player choice, a
 * Storyteller choice or a Storyteller judgment on anyone's behalf. */
export type InputSource =
  | "player"
  | "storyteller"
  /** Rules grant the Storyteller discretion, the interaction is ambiguous,
   * or authoritative state is insufficient. */
  | "judgment";

export type AbilityInputKind = "participant" | "character" | "alignment" | "number" | "boolean" | "text";

/** Structural constraints the workspace and the evaluator both apply. A
 * constraint never encodes a rule ruling beyond its literal name. */
export type InputConstraint =
  | "notSelf"
  | "alive"
  | "dead"
  | "distinct";

export type AbilityInputRequirement = {
  /** Stable within the ability. */
  id: string;
  kind: AbilityInputKind;
  source: InputSource;
  /** Exactly this many values (default 1). */
  count?: number;
  /** Phase 10F Slice 7 (participant requirements only): the answer may also
   * be NOBODY -- an explicit empty choice -- instead of exactly `count`
   * (e.g. "you may choose 3 players"). Never a sentinel player. */
  allowNone?: boolean;
  /** SV-1d: the words for that explicit NOBODY answer (default "Nobody"), e.g. "Demon chooses nobody". Presentation only. */
  noneLabel?: string;
  constraints?: readonly InputConstraint[];
  label: string;
  /** SV-5h: answers the Storyteller may not give here (a Vortox: the true ones), by number or character id. The Night card leaves
   * them out; the coordinator refuses them whatever the card offers. Presentation of an evaluator follow-up only. */
  exclude?: readonly (number | RoleId)[];
};

/** Phase 10F presentation metadata for the Night Order / workspace. */
export type AbilityPresentation = {
  /** `simple`: one participant, no judgment, no significant consequence --
   * the inline Target -> Resolve flow. `complex`: the progressive workspace
   * with a consequence preview and explicit confirmation. */
  complexity: "simple" | "complex";
  /** Short imperative for the Night row ("Choose a player to poison"). */
  action: string;
  /** SV-1d: in the Night card, the reason a complete answer is refused ("The Demon may not choose another Demon.") is shown in
   * the card's existing alert line. Absent for every character built before SV-1, whose Night card is unchanged. */
  showsRefusal?: true;
};

/**
 * Phase 10F Slice 7: the VERIFIED Night-trigger vocabulary. A descriptor gains
 * the explicit `nightTrigger` invocation path ONLY by declaring one of these;
 * `"triggered"` timing alone never makes anything actionable.
 *  - actorDiedTonight: the actor's exact participation instance died during
 *    the CURRENT Night, as recorded in the Life Event Window with known
 *    coverage (matrix Section 9). History and Reminders are never consulted.
 *  - actorKilledByDemonTonight (SV-1a, the Sage): the same death, unless its
 *    recorded cause is a character that is not a Demon. An unrecorded cause
 *    stays open; the ability asks the Storyteller.
 *  - actorDiedTodayOrTonight (SV-1b, the Sweetheart and the Barber): the
 *    actor died during the Day just ended or during the current Night. A Day
 *    death's step may already be consumed by the ability's own Day action.
 */
export type NightTriggerKind = "actorDiedTonight" | "actorKilledByDemonTonight" | "actorDiedTodayOrTonight";

export type AbilityDescriptor = {
  roleId: RoleId;
  timing: readonly AbilityTiming[];
  invocation: AbilityInvocation;
  /** Phase 10F Slice 7: an explicit, verified Night trigger (see
   * NightTriggerKind). Interpreted only by the shared invocation contract. */
  nightTrigger?: NightTriggerKind;
  usage: AbilityUsage;
  inputs: readonly AbilityInputRequirement[];
  /** The hook scopes this ability's mechanics touch. A modifier/jinx gates
   * this ability only when its own scopes intersect these. */
  hooks: readonly HookScope[];
  /** Information Actions (by id, from the Role registry) this ability can
   * deliver. */
  informationActions?: readonly InformationActionId[];
  /** Effects this ability creates and whether each keeps applying when its
   * source stops functioning. Read by the Rules Query; an undeclared sourced
   * Effect's applicability is unknown (Storyteller judgment), never assumed.
   * `whileSourceHasAbility` (SV-1b, the Sweetheart): the source's ability keeps working while it is dead ("This ability works while
   * the Sweetheart is dead"), pauses while it is drunk or poisoned, and ends when it changes character. */
  sourcedEffects?: readonly { type: string; persistence: "independent" | "whileSourceFunctions" | "whileSourceHasAbility" }[];
  /** SOL-10F-S7-F2: authoritative Storyteller-FACT Effect types this ability's
   * workflow may initialize INDEPENDENTLY of whether the actor's ability is
   * functioning (e.g. setup bookkeeping the Storyteller establishes before the
   * wake). The coordinator admits such an application through its
   * non-functioning guard only when the type is declared here AND classified
   * `storytellerFact` by the Rules Query AND the Effect carries no source
   * participant / source character. A simulated wake can never create one.
   * Every other mechanical outcome of a non-functioning ability stays
   * forbidden. */
  independentFacts?: readonly string[];
  /** BM-5c (the Pukka): the ability still resolves when a functioning Exorcist chose its Demon tonight ("does not wake to attack tonight, but a
   * player still dies"). The planner then runs the evaluator in its not-woken mode (`context.notWoken`, the reason) instead of refusing
   * the wake. Only the Pukka declares it; every other Demon is refused as before. */
  continuesWhenNotWoken?: boolean;
  presentation: AbilityPresentation;
  evaluator?: AbilityEvaluator;
  /** SV-5h, the shared false-information rule (the Vortox: "Townsfolk abilities yield false info"). What the information would be if
   * it were true, from authoritative state and the Storyteller's rulings so far. Only a Townsfolk information ability declares it;
   * one that does not stays by hand while its information must be false. See src/abilities/falseInformation.ts. */
  truth?: (context: AbilityEvaluationContext) => InformationTruth;
};

/**
 * SV-5h: the truth of one information ability. `isTrue(value)`: this delivered value is true however any player whose registration is
 * the Storyteller's call registers (so it can never be given as false information). A value that some allowed registration makes false
 * is not "true" here: the Storyteller's choice of answer is also their ruling of that registration, as the pages allow. `known: false`:
 * the truth cannot be worked out, so false information cannot be checked and the step is the Storyteller's, by hand.
 */
export type InformationTruth =
  | { known: true; isTrue: (value: AbilityInformationValue) => boolean;
    /** SV-5g (the Mathematician): this delivered value is false however anyone whose registration is the Storyteller's call registers.
     * Absent: falseness is not proven, so a drunk or poisoned player's answer is never marked ABNORMAL by the app. */
    isFalse?: (value: AbilityInformationValue) => boolean }
  | { known: false; reason: string };

/** One answered input, as the workspace collected it. Participant answers
 * are ALWAYS stale-safe bindings -- never a bare PlayerId. */
export type AbilityInputValue =
  | { kind: "participant"; participants: ParticipantBinding[] }
  | { kind: "character"; roleIds: RoleId[] }
  | { kind: "alignment"; alignment: Alignment }
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "text"; value: string };

export type AbilityInputs = Readonly<Record<string, AbilityInputValue>>;

/** Explicit Storyteller judgments, keyed by the requirement / gate id the
 * evaluator or modifier gate asked for. */
export type AbilityJudgments = Readonly<Record<string, AbilityInputValue>>;

export type AbilityEvaluationContext = {
  actor: { binding: ParticipantBinding; player: STPlayerRecord };
  /** The Role whose ability is being performed (the wake identity). */
  roleId: RoleId;
  /** A simulated wake (e.g. a Drunk shown the Empath): no ability at all --
   * only bookkeeping (Information Delivery with performedRole, notation,
   * step completion) may result; the coordinator enforces it. */
  simulated: boolean;
  /** Whether the actor's ability functions (not impaired / not lost), from
   * the Rules Query or, when that is unknown, the Storyteller's explicit
   * judgment. When false the coordinator admits no functioning Current State
   * outcome (10F-AC-12) -- only the ability's use and bookkeeping. */
  functioning: boolean;
  inputs: AbilityInputs;
  judgments: AbilityJudgments;
  query: RulesQuery;
  /** Verified modifier hooks that constrain this evaluation (e.g. an
   * information modifier allowing only certain values). The coordinator
   * also ENFORCES information constraints on the delivered values. */
  constraints: readonly InformationConstraint[];
  /** SV-5h: a Vortox makes this Townsfolk information false (src/abilities/falseInformation.ts). Set by the coordinator only for a
   * descriptor that declares `truth` and an actor who really has the ability (never a simulated wake); the actor's own drunkenness or
   * poisoning does not lift it ("even if they are drunk or poisoned, it must be false"). Absent means false. */
  mustBeFalse?: boolean;
  /** SV-1a: on the verified Night-trigger path, the exact Life Event that
   * fired it (as revalidated by the coordinator). Absent on every other path. */
  trigger?: { eventId: string | null };
  /** BM-4c (the Goon): an ordered multi-attack Demon (the Shabaloth) that named the Goon at this place (0-based) in its picks resolves the
   * attacks before it and none from it. Set by the coordinator only for such a Demon; absent means the whole ability is as it would be
   * (a functioning one) -- or, when the Goon made the actor drunk, `functioning` is false. */
  goonFrom?: number;
  /** BM-5c: set by the coordinator only for a descriptor with `continuesWhenNotWoken` whose actor a functioning Exorcist chose tonight: the
   * reason the Demon does not wake. The evaluator ignores any tap and does only what continues without a wake. */
  notWoken?: string;
};

/**
 * SOL-10F-L5: a typed, normalized information-constraint value. Player-valued
 * information is expressed by stable ParticipantIds (never reusable PlayerIds)
 * with an explicit order rule; the list length is the exact cardinality.
 */
export type InformationConstraintValue =
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "text"; value: string }
  | { kind: "role"; roleId: RoleId }
  | { kind: "alignment"; alignment: Alignment }
  | { kind: "player"; participantIds: readonly ParticipantId[]; order: "ordered" | "unordered" };

export type InformationConstraint = { modifierId: string; requirementId: string; allowed: readonly InformationConstraintValue[]; reason: string };

/**
 * What a pure evaluator returns. Never a partial result: either a complete,
 * ORDERED outcome built only from the frozen primitives, or an explicit
 * reason to ask / stop.
 */
export type AbilityEvaluation =
  | { kind: "outcome"; outcome: AbilityOutcome }
  | { kind: "needsInput"; requirements: readonly AbilityInputRequirement[]; message: string }
  | { kind: "notApplicable"; message: string }
  | { kind: "unsupported"; message: string }
  | { kind: "illegal"; message: string }
  /** Phase 10F Slice 7: a FOLLOW-UP participant answer the evaluator itself
   * asked for (so the coordinator's declared-input validation never saw it)
   * no longer names the bound participation instance. */
  | { kind: "stale"; message: string };

/** A small PURE function: no store, no clock, no randomness, no Reminder
 * reads (architecture-guarded). */
export type AbilityEvaluator = (context: AbilityEvaluationContext) => AbilityEvaluation;

/** The canonical Ability Semantics Registry: RoleId -> descriptor, for
 * characters whose semantics are verified against authoritative BOTC
 * sources. */
export type AbilitySemanticsRegistry = ReadonlyMap<RoleId, AbilityDescriptor>;

/**
 * Phase 10F: production semantics -- exactly the proof / support characters
 * frozen in docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md (Slice 7), assembled
 * from their semantics modules (src/abilities/characters). Every other
 * character resolves through the Manual workspace.
 */
export const CANONICAL_ABILITY_SEMANTICS: AbilitySemanticsRegistry = new Map(VERIFIED_DESCRIPTORS.map((descriptor) => [descriptor.roleId, descriptor]));

export type SemanticsResolution =
  | { kind: "supported"; descriptor: AbilityDescriptor; role: RoleDef }
  /** Slice 7: official rules verified, but the 10F representation is Manual /
   * reference only (matrix Section 2) -- never invokable. */
  | { kind: "verifiedManual"; role: RoleDef; note: string }
  /** No verified semantics for a canonical character. */
  | { kind: "unsupported"; role: RoleDef | undefined; reason: "noSemantics" | "unknownRole" }
  /** The definition is not proven canonical (homebrew / imported / custom /
   * modified) -- an official RoleId alone never transfers automation. */
  | { kind: "homebrew"; role: RoleDef };

/**
 * The ONE place an ability's semantics are resolved: the active registry's
 * definition of `roleId` must be the genuine canonical Role (Role Ownership
 * Boundary), and only then is the semantics registry consulted.
 */
export function resolveAbilitySemantics(
  roleId: RoleId,
  registry: RoleRegistry,
  semantics: AbilitySemanticsRegistry = CANONICAL_ABILITY_SEMANTICS,
): SemanticsResolution {
  const role = typeof roleId === "string" && roleId ? registry.get(roleId) : undefined;
  if (!role) return { kind: "unsupported", role: undefined, reason: "unknownRole" };
  if (!isCanonicalRole(role)) return { kind: "homebrew", role };
  const descriptor = semantics.get(roleId);
  if (!descriptor || descriptor.roleId !== roleId) {
    const note = VERIFIED_MANUAL.get(roleId);
    return note ? { kind: "verifiedManual", role, note } : { kind: "unsupported", role, reason: "noSemantics" };
  }
  return { kind: "supported", descriptor, role };
}
