import type { RoleRegistry } from "@/data/roleRegistry";
import {
  CANONICAL_ABILITY_SEMANTICS,
  resolveAbilitySemantics,
  type AbilityDescriptor,
  type AbilityEvaluationContext,
  type AbilityInputRequirement,
  type AbilityInputs,
  type AbilityInputValue,
  type AbilityJudgments,
  type AbilitySemanticsRegistry,
  type InformationConstraint,
  type InformationConstraintValue,
} from "@/abilities/semantics";
import { invocationEligibility, isInvocationPath, nightTriggerStatus, type InvocationPath } from "@/abilities/invocation";
import { automationEligibility } from "@/abilities/automationEligibility";
import { falseInformationApplies, falseInformationRefusal } from "@/abilities/falseInformation";
import { abnormalClearingIntents, abnormalInformationIntents, withEffectIntents } from "@/abilities/abnormalInformation";
import { incompleteSuccessionReason } from "@/abilities/completeActionSafety";
import { captureResolvedDemonDeath, automaticDemonDeathEvidenceMode } from "./victoryEvidence";
import { activeModifiers, prospectiveJinxes, type ModifierDefinition } from "@/abilities/modifiers";
import { applyAlignmentPlan, defaultAlignmentIds, planAlignmentTransaction, type AlignmentIdSource, type AlignmentIntent } from "./alignmentResolution";
import { applyEffectPlan, planEffectTransaction, type EffectIdSource, type EffectIntent } from "./effectResolution";
import { applyGameRuleFactPlan, planGameRuleFactTransaction, type GameRuleFactIdSource, type GameRuleFactIntent } from "./gameRuleFacts";
import { applyInformationDeliveryPlan, planInformationDelivery, planManualInformationDelivery } from "./informationDelivery";
import { applyLifePlan, hiddenLifeEffectRefusal, planLifeTransaction, type LifeConfirmationToken, type LifeIdSource, type LifeIntent, type LifeStatusTarget } from "./lifeResolution";
import { nightTriggerStepKey, participantStepKey, planNightStepStatus } from "./nightProgress";
import { applyReminderPlan, planReminderTransaction, type ReminderIdSource, type ReminderIntent } from "./reminderResolution";
import { applyRolePlan, defaultRoleIds, planRoleTransaction, type RoleIdSource, type RoleIntent } from "./roleResolution";
import { boundParticipant, createRulesQuery, effectSemanticsOf } from "./rulesQuery";
import { MAX_RESOLUTION_ID_LENGTH, StorytellerGamePersistedSchema } from "./schemas";
import { wakeIdentity } from "./wakeIdentity";
import { gainedRoleOf } from "./gainedAbility";
import { runsGainedAbility } from "@/abilities/characters/passiveRules";
import { exorcisedDemonReason } from "@/abilities/characters/exorcist";
import { GOON_RESOLVES_FIRST, GOON_SOURCE, goonCuts, goonOperations, goonRider, withRiderOperations } from "@/abilities/characters/goon";
import type { MutationContext } from "./history";
import type {
  ExecutionOutcome,
  ExileOutcome,
  InformationActionId,
  InformationValue,
  NightStepStatus,
  ParticipantId,
  PlayerId,
  RoleId,
  Script,
  StorytellerLobbyRecord,
} from "./types";

/**
 * Phase 10F: the ONE pure ability coordinator (PHASE10F Section 3.3).
 *
 *   planAbilityResolution(game, request, environment)
 *
 *  1. validates the workflow fingerprint and every participant binding;
 *  2. (guided) resolves verified semantics through the canonical ownership
 *     boundary, applies timing / usage / input / modifier gates and runs the
 *     pure evaluator; (manual) takes the Storyteller's already-resolved,
 *     explicitly labelled outcome;
 *  3. plans each ORDERED operation with the frozen 10A-10E planner (or the pure
 *     Information Delivery / Night-step plan) against ONE evolving working
 *     snapshot, applying each accepted plan to that snapshot only;
 *  4. validates the complete composed game against the authoritative persisted
 *     schema;
 *  5. returns a final plan, a true no-op, or a structured, non-throwing refusal.
 *
 * It never calls a store command (no resolveLife / resolveEffects /
 * resolveReminders / resolveRoles / resolveAlignments -- architecture-guarded)
 * and never reads Reminders or History as mechanical truth. The store's
 * resolveAbility commits an accepted plan exactly once.
 *
 * There is NO generic mechanical order (Section 4): an outcome touching more
 * than one mechanical domain must declare that its operation list IS the
 * ability's order; otherwise it is refused as an incomplete definition.
 * Bookkeeping (Reminder notation, Information Delivery, Night-step completion)
 * may only follow the resolved mechanics.
 */

/** A current participant, bound to the participation instance the
 * Storyteller saw. Every workflow choice stores one -- never a bare PlayerId. */
export type ParticipantBinding = { playerId: PlayerId; participantId: ParticipantId };

/** A Life outcome addressed to a BOUND participant. Translated to the frozen
 * PlayerId-addressed Life intent only after the binding is proven against the
 * working snapshot (Sol decision H-06). Window corrections (retract / amend /
 * late record) are correction workflows of their own, never ability outcomes. */
export type AbilityLifeIntent =
  /** BM-2: `livesOn` -- the Zombuul's first death, as ruled by the death gate or the Storyteller (see DeathIntent). */
  | { kind: "death"; target: ParticipantBinding; livesOn?: boolean }
  | { kind: "resurrection" | "useAbility" | "spendGhostVote" | "restoreGhostVote"; target: ParticipantBinding }
  | { kind: "execution"; target: ParticipantBinding; outcome: ExecutionOutcome; confirmations?: readonly LifeConfirmationToken[] }
  | { kind: "exile"; target: ParticipantBinding; outcome: ExileOutcome }
  | { kind: "correctStatus"; target: ParticipantBinding; status: LifeStatusTarget }
  | { kind: "correctAbilityUsed"; target: ParticipantBinding; used: boolean };

/** Information Values with Player-valued answers as bindings. */
export type AbilityInformationValue =
  | Exclude<InformationValue, { kind: "player" }>
  | { requirementId: string; kind: "player"; participants: ParticipantBinding[] };

export type AbilityOperation =
  /** BM-3d: `source` -- the character and player a death in THIS operation is recorded under, when it is not the acting character's: the
   * Grandmother's linked death names the Grandmother (not the Demon) as its cause, so a Sage who dies this way does not wake. */
  | { domain: "life"; intents: readonly AbilityLifeIntent[]; source?: { character: RoleId; participant: ParticipantBinding } }
  | { domain: "effect"; intents: readonly EffectIntent[] }
  | { domain: "reminder"; intents: readonly ReminderIntent[] }
  | { domain: "role"; intents: readonly RoleIntent[] }
  | { domain: "alignment"; intents: readonly AlignmentIntent[] }
  /** Phase 10G: an authoritative game-scoped Rule Fact change, planned by the
   * Rule Fact seam against the evolving working snapshot like every other
   * mechanical domain -- never a post-commit writer. */
  | { domain: "gameRuleFact"; intents: readonly GameRuleFactIntent[] }
  | { domain: "information"; recipient: ParticipantBinding; informationActionId: InformationActionId; values: readonly AbilityInformationValue[]; performedRole?: RoleId }
  /** Phase 10G (PHASE10G Section 12.4): "Information told" in a MANUAL
   * resolution -- bounded text of what was actually communicated, with no
   * registered Information Action. Bookkeeping, never mechanics; a guided
   * evaluator never emits it. `performedRole` is admitted only as the
   * workflow's own simulated wake for its actor. */
  | { domain: "manualInformation"; recipient: ParticipantBinding; text: string; performedRole?: RoleId }
  | { domain: "nightStep"; day: number; stepKey: string; status: NightStepStatus };

export type AbilityDomain = AbilityOperation["domain"];
export const MECHANICAL_DOMAINS: readonly AbilityDomain[] = ["life", "effect", "role", "alignment", "gameRuleFact"];
export const isMechanical = (domain: AbilityDomain): boolean => MECHANICAL_DOMAINS.includes(domain);

/** An already-resolved, ORDERED outcome built only from frozen primitives. */
export type AbilityOutcome = {
  operations: readonly AbilityOperation[];
  /** Required when the outcome touches more than one mechanical domain: the
   * ability (or the Storyteller, for a manual outcome) declares that the list
   * order IS the mechanical order. Never inferred. */
  mechanicalOrder?: "declared";
};

/** Render-time workflow state, revalidated before commit (Section 5.1). */
export type AbilityWorkflowFingerprint = {
  actor: ParticipantBinding;
  actualRole: RoleId;
  shownRole: RoleId | null;
  isTraveler: boolean;
  phase: StorytellerLobbyRecord["phase"];
  day: number;
  abilityUsed: boolean;
  /** The Night step the workflow was opened from, with its status then. */
  step?: { day: number; stepKey: string; status: NightStepStatus | "absent" };
  /** SOL-10F-A10: for a verified Night trigger, the exact LifeEvent that fired
   * it (null when coverage was unknown and the Storyteller judges it). */
  trigger?: { eventId: string | null };
};

export type GuidedAbilityRequest = {
  mode: "guided";
  fingerprint: AbilityWorkflowFingerprint;
  /** SOL-10F-L3-R1: the generic entry point this guided resolution is invoked
   * through -- the ordinary Night Order or the Day entry. Runtime-validated;
   * the coordinator applies the shared invocation-eligibility contract
   * (src/abilities/invocation.ts) for exactly this path. */
  invocationPath: InvocationPath;
  /** The Role whose ability/procedure is performed (the wake identity). */
  roleId: RoleId;
  inputs: AbilityInputs;
  judgments?: AbilityJudgments;
  resolutionId?: string;
  context?: MutationContext;
  /** Also mark the fingerprint's Night step done in the SAME snapshot. */
  completeStep?: boolean;
};

/** Phase 10F Section 15.5: "Resolve manually / unmodeled interaction". The
 * Storyteller's already-resolved outcome over the same frozen primitives,
 * explicitly labelled (never presented as the computed rule). */
export type ManualAbilityRequest = {
  mode: "manual";
  fingerprint?: AbilityWorkflowFingerprint;
  roleId?: RoleId;
  outcome: AbilityOutcome;
  /** Why it is resolved manually (recorded on every record's Provenance). */
  reason: string;
  resolutionId?: string;
  context?: MutationContext;
  completeStep?: boolean;
};

export type AbilityResolutionRequest = GuidedAbilityRequest | ManualAbilityRequest;

export type AbilityRefusalCode =
  | "needsInput"
  | "unsupported"
  | "notApplicable"
  | "stale"
  | "invalid"
  | "illegal"
  | "domain"
  | "invalidComposition";

export type AbilityRefusal = {
  ok: false;
  code: AbilityRefusalCode;
  message: string;
  /** needsInput: the explicit choices / judgments still required. */
  requirements?: readonly AbilityInputRequirement[];
  /** domain: which frozen planner refused, with its own code and indices. */
  domain?: AbilityDomain;
  domainCode?: string;
  operationIndex?: number;
  intentIndex?: number;
};

export type AbilityPlan = {
  game: StorytellerLobbyRecord;
  resolutionId: string;
  outcome: AbilityOutcome;
  /** Section 15.4: whether this resolution needs a consequence preview and
   * explicit confirmation before commit. */
  needsConfirmation: boolean;
};

export type AbilityPlanResult =
  | { ok: true; changed: false }
  | { ok: true; changed: true; plan: AbilityPlan }
  | AbilityRefusal;

export type AbilityIdSources = {
  life?: LifeIdSource;
  effect?: EffectIdSource;
  reminder?: ReminderIdSource;
  role?: RoleIdSource;
  alignment?: AlignmentIdSource;
  gameRuleFact?: GameRuleFactIdSource;
  deliveryId?: () => string;
  resolutionId?: () => string;
};

export type AbilityEnvironment = {
  script: Script | null;
  registry: RoleRegistry;
  semantics?: AbilitySemanticsRegistry;
  /** Defaults to activeModifiers(game, registry). */
  modifiers?: readonly ModifierDefinition[];
  ids?: AbilityIdSources;
};

export const MAX_ABILITY_OPERATIONS = 32;
/** The judgment id the coordinator asks when the actor's functioning is unknown. */
export const FUNCTIONING_JUDGMENT = "actor:functioning";
export const MAX_MANUAL_REASON_LENGTH = 500;

export const newResolutionId = (): string =>
  "res-" + (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

const refuse = (code: AbilityRefusalCode, message: string, extra: Partial<AbilityRefusal> = {}): AbilityRefusal =>
  ({ ok: false, code, message, ...extra });

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isOutcome = (value: unknown): value is AbilityOutcome =>
  isObject(value) && Array.isArray(value.operations) && value.operations.every((operation) => isObject(operation) && typeof operation.domain === "string" &&
    (operation.domain === "information" || operation.domain === "manualInformation" || operation.domain === "nightStep" || Array.isArray(operation.intents)));
const isBinding = (value: unknown): value is ParticipantBinding =>
  isObject(value) && typeof value.playerId === "string" && typeof value.participantId === "string" && !!value.participantId;

// ---------------------------------------------------------------------------
// Fingerprint
// ---------------------------------------------------------------------------

/** Captures the workflow fingerprint from the record the Storyteller sees. */
export function captureFingerprint(
  game: StorytellerLobbyRecord,
  actorPlayerId: PlayerId,
  step?: { day: number; stepKey: string },
  trigger?: { eventId: string | null },
): AbilityWorkflowFingerprint | null {
  const player = Object.prototype.hasOwnProperty.call(game.players, actorPlayerId) ? game.players[actorPlayerId]! : undefined;
  if (!player || player.isEmpty || !player.participantId) return null;
  return {
    actor: { playerId: player.id, participantId: player.participantId },
    actualRole: player.actualRole,
    shownRole: player.shownRole,
    isTraveler: player.isTraveler,
    phase: game.phase,
    day: game.day,
    abilityUsed: player.abilityUsed,
    ...(step ? { step: { ...step, status: game.nightProgress[`${step.day}:${step.stepKey}`]?.status ?? "absent" } } : {}),
    ...(trigger ? { trigger: { eventId: trigger.eventId } } : {}),
  };
}

const PHASES: readonly unknown[] = ["setup", "night", "day", "ended"];
const STEP_STATUSES: readonly unknown[] = ["pending", "done", "skipped", "absent"];
const isNonNegativeInteger = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * SOL-10F-L4: STRUCTURAL validation of a runtime fingerprint, before any
 * comparison with Current State. A malformed / incomplete fingerprint is a
 * malformed caller request (`invalid`), never stale state. Null when well-formed.
 */
export function fingerprintShapeError(fingerprint: unknown): string | null {
  if (!isObject(fingerprint)) return "The workflow fingerprint is missing or malformed.";
  if (!isBinding(fingerprint.actor)) return "The workflow fingerprint names no bound participant.";
  if (typeof fingerprint.actualRole !== "string") return "The workflow fingerprint has no Actual Role.";
  if (fingerprint.shownRole !== null && typeof fingerprint.shownRole !== "string") return "The workflow fingerprint has a malformed Shown Role.";
  if (typeof fingerprint.isTraveler !== "boolean") return "The workflow fingerprint has no Traveler status.";
  if (!PHASES.includes(fingerprint.phase) || !isNonNegativeInteger(fingerprint.day)) return "The workflow fingerprint has no valid Game Moment.";
  if (typeof fingerprint.abilityUsed !== "boolean") return "The workflow fingerprint has no ability-use state.";
  if (fingerprint.trigger !== undefined) {
    const trigger = fingerprint.trigger;
    if (!isObject(trigger) || !(trigger.eventId === null || (typeof trigger.eventId === "string" && trigger.eventId.length > 0))) {
      return "The workflow fingerprint has a malformed trigger event.";
    }
  }
  if (fingerprint.step !== undefined) {
    const step = fingerprint.step;
    if (!isObject(step) || !isNonNegativeInteger(step.day) || typeof step.stepKey !== "string" || !step.stepKey || !STEP_STATUSES.includes(step.status)) {
      return "The workflow fingerprint has a malformed Night step.";
    }
  }
  return null;
}

/** SOL-10F-L4: compares a WELL-FORMED fingerprint with Current State
 * (10F-AC-08). Null when current; otherwise why it is stale. Callers validate
 * the shape first (fingerprintShapeError). */
export function staleReason(game: StorytellerLobbyRecord, fingerprint: AbilityWorkflowFingerprint): string | null {
  const actor = boundParticipant(game, fingerprint.actor);
  if (!actor) return "The player in this seat changed since this workflow opened.";
  if (actor.actualRole !== fingerprint.actualRole || actor.shownRole !== fingerprint.shownRole || actor.isTraveler !== fingerprint.isTraveler) {
    return "This player's character changed since this workflow opened.";
  }
  if (game.phase !== fingerprint.phase || game.day !== fingerprint.day) return "The phase changed since this workflow opened.";
  if (actor.abilityUsed !== fingerprint.abilityUsed) return "This player's ability use changed since this workflow opened.";
  if (fingerprint.step) {
    const current = game.nightProgress[`${fingerprint.step.day}:${fingerprint.step.stepKey}`]?.status ?? "absent";
    if (current !== fingerprint.step.status) return "This Night step changed since this workflow opened.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

/** Section 15.4: significant consequences need a preview + confirmation. */
export function outcomeNeedsConfirmation(outcome: AbilityOutcome, judgmentUsed: boolean): boolean {
  if (judgmentUsed) return true;
  const participants = new Set<string>();
  for (const operation of outcome.operations) {
    if (operation.domain === "role" || operation.domain === "alignment" || operation.domain === "gameRuleFact") return true;
    if (operation.domain === "life" && operation.intents.some((intent) => intent.kind !== "useAbility")) return true;
    const targets: unknown[] = operation.domain === "life" ? operation.intents.map((i) => i.target)
      : operation.domain === "effect" || operation.domain === "reminder" ? operation.intents.map((i) => (i as { target?: unknown }).target)
        : operation.domain === "information" || operation.domain === "manualInformation" ? [operation.recipient] : [];
    for (const target of targets) if (isBinding(target)) participants.add(target.participantId);
  }
  return participants.size > 1;
}

function translateLifeIntent(working: StorytellerLobbyRecord, intent: AbilityLifeIntent): LifeIntent | AbilityRefusal {
  if (!isObject(intent) || !isBinding(intent.target)) return refuse("invalid", "A Life outcome names no bound participant.");
  // Sol decision H-06: prove the bound participant still occupies the seat in
  // the WORKING snapshot immediately before translating to the PlayerId intent.
  if (!boundParticipant(working, intent.target)) {
    return refuse("stale", "A chosen player is no longer in that seat -- review and resolve again.");
  }
  const playerId = intent.target.playerId;
  switch (intent.kind) {
    case "death":
      if (intent.livesOn !== undefined && typeof intent.livesOn !== "boolean") return refuse("invalid", "Malformed Life outcome.");
      return { kind: "death", playerId, ...(intent.livesOn !== undefined ? { livesOn: intent.livesOn } : {}) };
    case "resurrection": case "useAbility": case "spendGhostVote": case "restoreGhostVote":
      return { kind: intent.kind, playerId };
    case "execution":
      return { kind: "execution", playerId, outcome: intent.outcome, ...(intent.confirmations?.length ? { confirmations: intent.confirmations } : {}) };
    case "exile":
      return { kind: "exile", playerId, outcome: intent.outcome };
    case "correctStatus":
      return { kind: "correctStatus", playerId, target: intent.status };
    case "correctAbilityUsed":
      return { kind: "correctAbilityUsed", playerId, used: intent.used };
    default:
      return refuse("invalid", "That Life outcome is not an ability outcome.");
  }
}

function translateInformationValues(working: StorytellerLobbyRecord, values: unknown): InformationValue[] | AbilityRefusal {
  if (!Array.isArray(values)) return refuse("invalid", "Information values must be a list.");
  const out: InformationValue[] = [];
  for (const value of values) {
    if (!isObject(value)) return refuse("invalid", "Malformed information value.");
    if (value.kind !== "player") { out.push(value as InformationValue); continue; }
    if (!Array.isArray(value.participants) || !value.participants.every(isBinding)) return refuse("invalid", "Player-valued information must name bound participants.");
    if (!value.participants.every((binding) => boundParticipant(working, binding))) {
      return refuse("stale", "A player named in the information is no longer in that seat.");
    }
    out.push({ requirementId: String(value.requirementId), kind: "player", playerIds: value.participants.map((b) => b.playerId) });
  }
  return out;
}

/** The structural ordering contract (Section 4). */
function checkOrdering(outcome: AbilityOutcome): AbilityRefusal | null {
  const domains = outcome.operations.map((operation) => operation.domain);
  const mechanical = new Set(domains.filter(isMechanical));
  if (mechanical.size > 1 && outcome.mechanicalOrder !== "declared") {
    return refuse("unsupported", "This ability changes more than one kind of game state but declares no order -- the definition is incomplete. Resolve it manually.");
  }
  const lastMechanical = domains.reduce((last, domain, index) => (isMechanical(domain) ? index : last), -1);
  const firstBookkeeping = domains.findIndex((domain) => !isMechanical(domain));
  if (firstBookkeeping >= 0 && firstBookkeeping < lastMechanical) {
    return refuse("invalid", "Notation, information and step completion follow the resolved mechanics.");
  }
  // A same-participant Role or Alignment chain the frozen seam does not
  // support is refused, never silently collapsed.
  // The Role seam itself accepts ONE Actual Role intent per participant with
  // perception intents alongside it (PHASE10D), so only Actual Role intents
  // form a chain; a perception update with its Role change is not one.
  for (const domain of ["role", "alignment"] as const) {
    const seen = new Set<string>();
    for (const operation of outcome.operations) {
      if (operation.domain !== domain) continue;
      for (const intent of operation.intents) {
        if (domain === "role" && (intent as { kind?: unknown }).kind === "setPerception") continue;
        const target = (intent as { target?: unknown }).target;
        if (!isBinding(target)) continue;
        if (seen.has(target.participantId)) {
          return refuse("unsupported", `This outcome changes one player's ${domain === "role" ? "character" : "alignment"} more than once -- resolve it manually in separate steps.`);
        }
        seen.add(target.participantId);
      }
    }
  }
  return null;
}

type ComposeOptions = {
  automaticAction?: { actor: ParticipantBinding; roleId: RoleId };
  context?: MutationContext;
  resolutionId: string;
  completeStep?: AbilityWorkflowFingerprint["step"];
  /** SOL-10F-A10: the exact trigger-event step a successful Night-trigger
   * resolution ALWAYS consumes in the same snapshot (never caller-optional). */
  consumeTrigger?: { day: number; stepKey: string; status: "done" };
  /** A simulated wake has no ability: only bookkeeping may result. */
  simulated?: { performedRole: RoleId };
  /** SV-3b: the actor performs an ability they gained (the Philosopher's): their own deliveries record it as the performed Role. */
  gained?: { performedRole: RoleId };
  /** BM-4c: the Goon rider's operations (exact objects inside the outcome). They are the Goon's rule, not the chooser's ability, so a
   * simulated wake (a Drunk shown a character) may carry them. */
  riderOperations?: readonly AbilityOperation[];
  /** Phase 10G: a MANUAL resolution's workflow (its Role and actor) -- the
   * only context a Manual delivery's performed Role may come from. Absent for
   * a guided resolution, which never records a Manual delivery. */
  manualWorkflow?: { roleId?: RoleId; actor?: ParticipantBinding };
};

/** SV-1a: the Mutation Context of a guided resolution's Life operation. When it contains a death and nothing more specific was given,
 * the provenance names the acting player and the character whose ability is performed. Every other case is the caller's own context. */
function guidedDeathContext(intents: readonly AbilityLifeIntent[], options: ComposeOptions): MutationContext | undefined {
  const { automaticAction: action, context } = options;
  if (!action || options.simulated || options.manualWorkflow || !intents.some((intent) => isObject(intent) && intent.kind === "death")) return context;
  if (context?.provenance?.sourcePlayer !== undefined || context?.provenance?.sourceCharacter !== undefined) return context;
  return { ...(context ?? {}), provenance: { ...(context?.provenance ?? {}), sourcePlayer: action.actor.playerId, sourceCharacter: action.roleId } };
}

/** PH-b: the Mutation Context of a guided resolution's Role operation. Like a guided death's, the Role change records the acting player and the
 * character whose ability caused it on its History record (no new field), so a Night card can find the player a character changed tonight
 * (the Pit-Hag's YOU ARE row). A manual or simulated resolution records none. */
function guidedRoleContext(options: ComposeOptions): MutationContext | undefined {
  const { automaticAction: action, context } = options;
  if (!action || options.simulated || options.manualWorkflow) return context;
  if (context?.provenance?.sourcePlayer !== undefined || context?.provenance?.sourceCharacter !== undefined) return context;
  return { ...(context ?? {}), provenance: { ...(context?.provenance ?? {}), sourcePlayer: action.actor.playerId, sourceCharacter: action.roleId } };
}

/** Plans an ordered outcome against one evolving working snapshot. Pure. */
export function composeAbilityOutcome(
  game: StorytellerLobbyRecord,
  outcome: AbilityOutcome,
  environment: AbilityEnvironment,
  options: ComposeOptions,
): AbilityPlanResult {
  if (!isOutcome(outcome)) return refuse("invalid", "Malformed ability outcome.");
  if (outcome.operations.length > MAX_ABILITY_OPERATIONS) return refuse("invalid", `At most ${MAX_ABILITY_OPERATIONS} operations can be resolved at once.`);
  if (!outcome.operations.every((operation) => isObject(operation) && typeof operation.domain === "string" &&
    ["life", "effect", "reminder", "role", "alignment", "gameRuleFact", "information", "manualInformation", "nightStep"].includes(operation.domain))) {
    return refuse("invalid", "Malformed ability operation.");
  }
  const ordering = checkOrdering(outcome);
  if (ordering) return ordering;
  // A simulated wake (a Drunk or Marionette shown a character) has no ability: it never changes Life, Effects, Role or
  // Alignment. The one exception is the shown player's OWN once-per-game use, recorded exactly as a poisoned player's
  // spent ability is, so being Poisoned, Drunk or the Marionette behave the same for that ability.
  const selfSpend = (operation: AbilityOperation) => options.riderOperations?.includes(operation) === true || operation.domain === "life" && operation.intents.length > 0 &&
    operation.intents.every((intent) => intent.kind === "useAbility" && isBinding(intent.target) &&
      intent.target.participantId === options.automaticAction?.actor.participantId);
  if (options.simulated && outcome.operations.some((operation) => isMechanical(operation.domain) && !selfSpend(operation))) {
    return refuse("illegal", "A simulated wake has no ability: it never changes Life, Effects, Role or Alignment.");
  }
  const ids = environment.ids ?? {};
  const { context, resolutionId } = options;
  let working = game;
  const deathEvidenceMode = automaticDemonDeathEvidenceMode(options.automaticAction?.roleId);
  const deathEvidence: { before: StorytellerLobbyRecord; eventId: string }[] = [];

  for (const [operationIndex, operation] of outcome.operations.entries()) {
    const domainRefusal = (domain: AbilityDomain, result: { code: string; message: string; intentIndex?: number }): AbilityRefusal =>
      refuse("domain", result.message, { domain, domainCode: result.code, operationIndex, ...(result.intentIndex !== undefined ? { intentIndex: result.intentIndex } : {}) });
    if (operation.domain !== "information" && operation.domain !== "manualInformation" && operation.domain !== "nightStep" && !Array.isArray(operation.intents)) {
      return refuse("invalid", "Malformed ability operation.", { operationIndex });
    }
    // SOL-10F-A2: a bound target that no longer occupies its seat in the
    // WORKING snapshot is stale, whatever the domain -- never retargeted to the
    // seat's new occupant (Life additionally re-checks while translating).
    if (operation.domain === "effect" || operation.domain === "reminder" || operation.domain === "role" || operation.domain === "alignment") {
      for (const [intentIndex, intent] of operation.intents.entries()) {
        const bound = isObject(intent) ? (intent as { target?: unknown }).target : undefined;
        if (isBinding(bound) && !boundParticipant(working, bound)) {
          return refuse("stale", "A chosen player is no longer in that seat -- review and resolve again.", { operationIndex, intentIndex });
        }
      }
    }
    switch (operation.domain) {
      case "life": {
        const intents: LifeIntent[] = [];
        for (const [intentIndex, intent] of operation.intents.entries()) {
          const translated = translateLifeIntent(working, intent);
          if ("ok" in translated) return { ...translated, operationIndex, intentIndex };
          intents.push(translated);
        }
        // SV-1a: a guided death records the character whose ability caused it, and that player, on the death's existing provenance
        // (no new field), so a later trigger can tell a Demon's kill from any other death. A manual resolution records none.
        const lifeContext = operation.source && isBinding(operation.source.participant) && typeof operation.source.character === "string"
          ? { ...(context ?? {}), provenance: { ...(context?.provenance ?? {}), sourcePlayer: operation.source.participant.playerId, sourceCharacter: operation.source.character } }
          : guidedDeathContext(operation.intents, options);
        const result = planLifeTransaction(working, { intents, resolutionId, ...(lifeContext ? { context: lifeContext } : {}) }, ids.life, environment);
        if (!result.ok) return domainRefusal("life", result);
        const next = result.changed ? applyLifePlan(working, result.plan) : working;
        if (options.automaticAction) {
          const incomplete = incompleteSuccessionReason(createRulesQuery(working, environment), outcome,
            options.automaticAction, operation.intents, createRulesQuery(next, environment));
          if (incomplete) return refuse("unsupported", incomplete, { operationIndex });
          if (result.changed && !options.simulated && !options.manualWorkflow &&
              (!environment.semantics || environment.semantics === CANONICAL_ABILITY_SEMANTICS) &&
              deathEvidenceMode) {
            for (const eventId of result.plan.addedEventIds) deathEvidence.push({ before: working, eventId });
          }
        }
        working = next;
        break;
      }
      case "effect": {
        const hidden = hiddenLifeEffectRefusal(working, operation.intents);
        if (hidden) return refuse("invalid", hidden, { operationIndex });
        const result = planEffectTransaction(working, { intents: [...operation.intents], resolutionId, ...(context ? { context } : {}) }, ids.effect);
        if (!result.ok) return domainRefusal("effect", result);
        if (result.changed) working = applyEffectPlan(working, result.plan);
        break;
      }
      case "reminder": {
        const result = planReminderTransaction(working, { intents: [...operation.intents], resolutionId, ...(context ? { context } : {}) }, ids.reminder);
        if (!result.ok) return domainRefusal("reminder", result);
        if (result.changed) working = applyReminderPlan(working, result.plan);
        break;
      }
      case "role": {
        const roleContext = guidedRoleContext(options);
        const result = planRoleTransaction(working, { intents: [...operation.intents], resolutionId, ...(roleContext ? { context: roleContext } : {}) },
          { script: environment.script, ids: ids.role ?? defaultRoleIds });
        if (!result.ok) return domainRefusal("role", result);
        if (result.changed) working = applyRolePlan(working, result.plan);
        break;
      }
      case "alignment": {
        const result = planAlignmentTransaction(working, { intents: [...operation.intents], resolutionId, ...(context ? { context } : {}) },
          { ids: ids.alignment ?? defaultAlignmentIds });
        if (!result.ok) return domainRefusal("alignment", result);
        if (result.changed) working = applyAlignmentPlan(working, result.plan);
        break;
      }
      case "gameRuleFact": {
        // Phase 10G Section 8: the Rule Fact planner reads the WORKING snapshot
        // (so a fact follows, e.g., the Role change ordered before it).
        const result = planGameRuleFactTransaction(working, { intents: [...operation.intents], resolutionId, ...(context ? { context } : {}) }, ids.gameRuleFact);
        if (!result.ok) return domainRefusal("gameRuleFact", result);
        if (result.changed) working = applyGameRuleFactPlan(working, result.plan);
        break;
      }
      case "information": {
        if (!isBinding(operation.recipient)) return refuse("invalid", "The information recipient is not a bound participant.", { operationIndex });
        if (!boundParticipant(working, operation.recipient)) return refuse("stale", "The information recipient is no longer in that seat.", { operationIndex });
        const values = translateInformationValues(working, operation.values);
        if ("ok" in values) return { ...values, operationIndex };
        const ownDelivery = operation.recipient.participantId === options.automaticAction?.actor.participantId;
        const performedRole = options.simulated?.performedRole ?? (ownDelivery ? options.gained?.performedRole : undefined) ?? operation.performedRole;
        const result = planInformationDelivery(working, {
          recipientPlayerId: operation.recipient.playerId,
          informationActionId: operation.informationActionId,
          values,
          resolutionId,
          ...(performedRole ? { performedRole } : {}),
          ...(context ? { context } : {}),
        }, { registry: environment.registry, ...(ids.deliveryId ? { deliveryId: ids.deliveryId } : {}) });
        if (!result.ok) return domainRefusal("information", { code: "refused", message: result.message });
        working = applyInformationDeliveryPlan(working, result.record);
        break;
      }
      case "manualInformation": {
        if (!options.manualWorkflow) return refuse("invalid", "Information without a registered Information Action is recorded only by a manual resolution.", { operationIndex });
        if (!isBinding(operation.recipient)) return refuse("invalid", "The information recipient is not a bound participant.", { operationIndex });
        if (!boundParticipant(working, operation.recipient)) return refuse("stale", "The information recipient is no longer in that seat.", { operationIndex });
        const workflow = options.manualWorkflow;
        // Section 12.3: a performed Role comes from the actual workflow -- its
        // own Role, for its own actor -- never an arbitrary Role.
        const workflowRole = workflow.actor && workflow.actor.participantId === operation.recipient.participantId ? workflow.roleId : undefined;
        const result = planManualInformationDelivery(working, {
          recipientPlayerId: operation.recipient.playerId,
          text: operation.text,
          resolutionId,
          ...(operation.performedRole !== undefined ? { performedRole: operation.performedRole } : {}),
          ...(context ? { context } : {}),
        }, { registry: environment.registry, ...(workflowRole ? { workflowRole } : {}), ...(ids.deliveryId ? { deliveryId: ids.deliveryId } : {}) });
        if (!result.ok) return domainRefusal("manualInformation", { code: "refused", message: result.message });
        working = applyInformationDeliveryPlan(working, result.record);
        break;
      }
      case "nightStep": {
        if (typeof operation.day !== "number" || typeof operation.stepKey !== "string" || !operation.stepKey ||
          !["pending", "done", "skipped"].includes(operation.status)) return refuse("invalid", "Malformed Night step.", { operationIndex });
        working = planNightStepStatus(working, operation.day, operation.stepKey, operation.status) ?? working;
        break;
      }
    }
  }
  if (options.completeStep) {
    working = planNightStepStatus(working, options.completeStep.day, options.completeStep.stepKey, "done") ?? working;
  }
  if (options.consumeTrigger) {
    working = planNightStepStatus(working, options.consumeTrigger.day, options.consumeTrigger.stepKey, "done") ?? working;
  }

  // True no-op: no authoritative state and no requested progress changed.
  if (working === game) return { ok: true, changed: false };

  // Final validation of the WHOLE composed snapshot (10F-AC-05).
  // Evidence is added only after the supported outcome's full consequence
  // chain, while its pre-Life snapshot remains available. No intermediate
  // death or pending successor is ever published or reconstructed later.
  if (deathEvidence.length === 1 && deathEvidenceMode) {
    const candidate = deathEvidence[0]!;
    const evidence = captureResolvedDemonDeath(candidate.before, working, candidate.eventId, environment, deathEvidenceMode);
    if (!evidence.ok) return refuse("invalidComposition", evidence.message);
    working = evidence.game;
  }
  const parsed = StorytellerGamePersistedSchema.safeParse(working);
  if (!parsed.success) {
    return refuse("invalidComposition", "The combined result failed validation -- nothing was recorded.");
  }
  return { ok: true, changed: true, plan: { game: working, resolutionId, outcome, needsConfirmation: outcomeNeedsConfirmation(outcome, false) } };
}

// ---------------------------------------------------------------------------
// Typed information constraints (SOL-10F-L5)
// ---------------------------------------------------------------------------

const CONSTRAINT_KINDS: readonly unknown[] = ["number", "boolean", "text", "role", "alignment", "player"];
function isConstraintValue(value: unknown): value is InformationConstraintValue {
  if (!isObject(value) || !CONSTRAINT_KINDS.includes(value.kind)) return false;
  switch (value.kind) {
    case "number": return typeof value.value === "number" && Number.isFinite(value.value);
    case "boolean": return typeof value.value === "boolean";
    case "text": return typeof value.value === "string";
    case "role": return typeof value.roleId === "string" && !!value.roleId;
    case "alignment": return value.alignment === "good" || value.alignment === "evil";
    case "player": return Array.isArray(value.participantIds) && value.participantIds.every((id) => typeof id === "string" && !!id) &&
      (value.order === "ordered" || value.order === "unordered");
  }
  return false;
}

/** Whether one delivered value is exactly an allowed constraint value. Kinds
 * must match; Player-valued information compares the bound ParticipantIds
 * (never the reusable PlayerId), with the constraint's explicit cardinality and
 * order. */
function constraintAllows(allowed: InformationConstraintValue, delivered: Record<string, unknown>): boolean {
  switch (allowed.kind) {
    case "number": case "boolean": case "text":
      return delivered.kind === allowed.kind && delivered.value === allowed.value;
    case "role": return delivered.kind === "role" && delivered.roleId === allowed.roleId;
    case "alignment": return delivered.kind === "alignment" && delivered.alignment === allowed.alignment;
    case "player": {
      if (delivered.kind !== "player" || !Array.isArray(delivered.participants) || !delivered.participants.every(isBinding)) return false;
      const ids = delivered.participants.map((binding) => binding.participantId);
      if (ids.length !== allowed.participantIds.length) return false;
      const [a, b] = allowed.order === "ordered" ? [ids, [...allowed.participantIds]] : [[...ids].sort(), [...allowed.participantIds].sort()];
      return a.every((id, index) => id === b[index]);
    }
  }
}

// ---------------------------------------------------------------------------
// SOL-10F-A8: runtime structure of EVERY AbilityInputValue
// ---------------------------------------------------------------------------

const INPUT_VALUE_KEYS: Readonly<Record<string, readonly string[]>> = {
  participant: ["kind", "participants"],
  character: ["kind", "roleIds"],
  alignment: ["kind", "alignment"],
  number: ["kind", "value"],
  boolean: ["kind", "value"],
  text: ["kind", "value"],
};

/** SOL-10F-C1: a hostile-input bound on any answer list (far above any real
 * answer: no answer names more participants than seats, or more characters
 * than a script holds). Not a game rule. */
const MAX_ANSWER_ITEMS = 1024;

/** A malformed own answer found while copying it (caught below, never thrown out). */
class MalformedAnswer extends Error {}

/**
 * SOL-10F-C1: the OWN enumerable string-keyed DATA fields of `source`, each
 * property descriptor read exactly once. An accessor-backed field is refused
 * (never executed); a non-enumerable or inherited field is absent. Values are
 * taken from the descriptor, so neither a getter nor a Proxy `get` trap ever
 * runs; a throwing Proxy trap surfaces as a malformed answer.
 */
function ownDataFields(source: object): Map<string, unknown> {
  const fields = new Map<string, unknown>();
  for (const key of Reflect.ownKeys(source)) {
    if (typeof key !== "string") continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (!descriptor || !descriptor.enumerable) continue;
    if (!("value" in descriptor)) throw new MalformedAnswer("An answer field is computed by an accessor, not plain data.");
    fields.set(key, descriptor.value);
  }
  return fields;
}

/** SOL-10F-C1: a fresh, frozen copy of a dense array of own data elements
 * (no holes, no accessor / non-enumerable elements, no extra fields), each
 * element copied by `item`. */
function copyList<T>(source: unknown, item: (value: unknown) => T, message: string): readonly T[] {
  if (!Array.isArray(source)) throw new MalformedAnswer(message);
  const length = Object.getOwnPropertyDescriptor(source, "length")?.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > MAX_ANSWER_ITEMS) throw new MalformedAnswer(message);
  const fields = ownDataFields(source);
  if (fields.size !== length) throw new MalformedAnswer(message);
  const copy: T[] = [];
  for (let index = 0; index < length; index++) {
    if (!fields.has(String(index))) throw new MalformedAnswer(message);
    copy.push(item(fields.get(String(index))));
  }
  return Object.freeze(copy);
}

/** SOL-10F-C1: a fresh, frozen ParticipantBinding holding only the source's
 * own `playerId` / `participantId` DATA strings. */
function copyBinding(source: unknown): ParticipantBinding {
  const message = "A player answer must name bound participants.";
  if (!isObject(source)) throw new MalformedAnswer(message);
  const fields = ownDataFields(source);
  const playerId = fields.get("playerId");
  const participantId = fields.get("participantId");
  if (typeof playerId !== "string" || typeof participantId !== "string" || !participantId) throw new MalformedAnswer(message);
  return Object.freeze({ playerId, participantId });
}

/**
 * SOL-10F-C1: the ONE typed deep copier of a runtime AbilityInputValue --
 * declared inputs, evaluator follow-ups and judgments alike. Returns an inert,
 * frozen copy holding only primitives and fresh arrays / bindings: no
 * caller-owned object survives, and the source is never read again. Structure
 * only (never truthiness): exact cardinality / subject / constraint rules stay
 * with checkInputs (declared requirements) and the evaluator that asked a
 * follow-up. Throws MalformedAnswer (or whatever a hostile Proxy trap throws).
 */
function copyAbilityInputValue(source: unknown): AbilityInputValue {
  if (!isObject(source)) throw new MalformedAnswer("An answer has no recognised kind.");
  const fields = ownDataFields(source);
  const kind = fields.get("kind");
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(INPUT_VALUE_KEYS, kind)) throw new MalformedAnswer("An answer has no recognised kind.");
  const allowed = INPUT_VALUE_KEYS[kind]!;
  if ([...fields.keys()].some((key) => !allowed.includes(key))) throw new MalformedAnswer("An answer carries unexpected fields.");
  // SOL-10F-B3: the payload must be the answer's OWN field -- an inherited one
  // is absent, never consumed.
  if (!allowed.every((key) => fields.has(key))) throw new MalformedAnswer("An answer is missing its value.");
  switch (kind) {
    case "participant":
      return Object.freeze({ kind, participants: copyList(fields.get("participants"), copyBinding, "A player answer must name bound participants.") as ParticipantBinding[] });
    case "character":
      return Object.freeze({ kind, roleIds: copyList(fields.get("roleIds"), (id) => {
        if (typeof id !== "string" || !id) throw new MalformedAnswer("A character answer must name characters.");
        return id;
      }, "A character answer must name characters.") as RoleId[] });
    case "alignment": {
      const alignment = fields.get("alignment");
      if (alignment !== "good" && alignment !== "evil") throw new MalformedAnswer("An alignment answer must be good or evil.");
      return Object.freeze({ kind, alignment });
    }
    case "number": {
      const value = fields.get("value");
      if (typeof value !== "number" || !Number.isFinite(value)) throw new MalformedAnswer("A number answer must be a finite number.");
      return Object.freeze({ kind, value });
    }
    case "boolean": {
      const value = fields.get("value");
      if (typeof value !== "boolean") throw new MalformedAnswer("A yes/no answer must be a real Boolean.");
      return Object.freeze({ kind, value });
    }
    case "text": {
      const value = fields.get("value");
      if (typeof value !== "string") throw new MalformedAnswer("A text answer must be text.");
      return Object.freeze({ kind, value });
    }
  }
  throw new MalformedAnswer("An answer has no recognised kind.");
}

const answerError = (error: unknown): string => (error instanceof MalformedAnswer ? error.message : "An answer could not be read as plain data.");

/** The canonical structural validator of a runtime AbilityInputValue (SOL-10F-A8),
 * expressed through the same deep copier the coordinator consumes. Null when
 * well-formed; otherwise why not. */
export function abilityInputValueError(value: unknown): string | null {
  try {
    copyAbilityInputValue(value);
    return null;
  } catch (error) {
    return answerError(error);
  }
}

/**
 * SOL-10F-B3 + SOL-10F-C1: the canonical answer map of a caller's `inputs` /
 * `judgments` -- a frozen, null-prototype map of its OWN enumerable
 * string-keyed entries, each entry read exactly once (B3) and IMMEDIATELY
 * deep-copied into an inert canonical value (C1) before the next entry is
 * read. Validation and every later read (declared inputs, functioning,
 * modifier confirmations, the Night trigger, the evaluator) use THIS map, so
 * an inherited or non-enumerable answer is absent everywhere and no caller
 * object -- outer map, answer, array or binding -- is ever read again: a
 * getter, Proxy or later caller mutation cannot change what was validated.
 * Null when the caller's value is not a plain answer record; `invalid` for a
 * malformed own answer (or a hostile getter / Proxy trap that throws).
 */
function canonicalAnswerMap(value: unknown, malformed: string): { ok: true; map: Readonly<Record<string, AbilityInputValue>> } | AbilityRefusal {
  const map: Record<string, AbilityInputValue> = Object.create(null);
  let id = "";
  try {
    if (!isObject(value)) return refuse("invalid", malformed);
    for (const key of Object.keys(value)) {
      id = key;
      map[key] = copyAbilityInputValue(value[key]);
    }
  } catch (error) {
    return id ? refuse("invalid", `${answerError(error)} ("${id}")`) : refuse("invalid", malformed);
  }
  return { ok: true, map: Object.freeze(map) };
}

// ---------------------------------------------------------------------------
// Guided evaluation
// ---------------------------------------------------------------------------

/** Structural validation of every declared input. Missing -> needsInput;
 * malformed -> invalid; stale binding -> stale; violated constraint -> illegal. */
function checkInputs(game: StorytellerLobbyRecord, descriptor: AbilityDescriptor, actor: ParticipantBinding, inputs: AbilityInputs): AbilityRefusal | null {
  if (!isObject(inputs)) return refuse("invalid", "Malformed ability inputs.");
  const missing = descriptor.inputs.filter((requirement) => !Object.prototype.hasOwnProperty.call(inputs, requirement.id));
  if (missing.length) return refuse("needsInput", "Choose: " + missing.map((r) => r.label).join(", ") + ".", { requirements: missing });
  for (const requirement of descriptor.inputs) {
    const value = inputs[requirement.id] as AbilityInputValue;
    if (!isObject(value) || value.kind !== requirement.kind) return refuse("invalid", `Malformed answer for "${requirement.label}".`);
    if (value.kind !== "participant") continue;
    const count = requirement.count ?? 1;
    const none = requirement.allowNone === true && Array.isArray(value.participants) && value.participants.length === 0;
    if (!Array.isArray(value.participants) || !value.participants.every(isBinding) || (value.participants.length !== count && !none)) {
      return refuse("invalid", `"${requirement.label}" needs exactly ${count} player${count === 1 ? "" : "s"}${requirement.allowNone ? " (or nobody)" : ""}.`);
    }
    for (const binding of value.participants) {
      const player = boundParticipant(game, binding);
      if (!player) return refuse("stale", "A chosen player is no longer in that seat -- review and resolve again.");
      const constraints = requirement.constraints ?? [];
      if (constraints.includes("notSelf") && binding.participantId === actor.participantId) return refuse("illegal", `"${requirement.label}" cannot be the player themself.`);
      if (constraints.includes("alive") && !player.alive) return refuse("illegal", `"${requirement.label}" must be a living player.`);
      if (constraints.includes("dead") && player.alive) return refuse("illegal", `"${requirement.label}" must be a dead player.`);
    }
    if ((requirement.constraints ?? []).includes("distinct") &&
      new Set(value.participants.map((b) => b.participantId)).size !== value.participants.length) {
      return refuse("illegal", `"${requirement.label}" must name different players.`);
    }
  }
  return null;
}

/** The pure coordinator. Never throws; never writes the store. */
export function planAbilityResolution(
  game: StorytellerLobbyRecord,
  request: AbilityResolutionRequest,
  environment: AbilityEnvironment,
): AbilityPlanResult {
  try {
    return plan(game, request, environment);
  } catch {
    // Backstop: hostile input must surface as a structured refusal.
    return refuse("invalid", "Malformed ability request.");
  }
}

function plan(game: StorytellerLobbyRecord, request: AbilityResolutionRequest, environment: AbilityEnvironment): AbilityPlanResult {
  if (!isObject(request) || (request.mode !== "guided" && request.mode !== "manual")) return refuse("invalid", "Malformed ability request.");
  const { resolutionId: requested } = request;
  if (requested !== undefined && (typeof requested !== "string" || !requested || requested.length > MAX_RESOLUTION_ID_LENGTH)) {
    return refuse("invalid", "Invalid resolution id.");
  }
  const resolutionId = requested ?? (environment.ids?.resolutionId ?? newResolutionId)();
  if (request.fingerprint !== undefined) {
    const malformed = fingerprintShapeError(request.fingerprint);
    if (malformed) return refuse("invalid", malformed);
    const stale = staleReason(game, request.fingerprint);
    if (stale) return refuse("stale", stale);
  }
  const completeStep = request.completeStep ? request.fingerprint?.step : undefined;
  if (request.completeStep && !completeStep) return refuse("invalid", "There is no Night step to complete.");

  if (request.mode === "manual") {
    if (typeof request.reason !== "string" || !request.reason.trim() || request.reason.length > MAX_MANUAL_REASON_LENGTH) {
      return refuse("invalid", "Say why this is resolved manually.");
    }
    // The bypass is visible: every record of this resolution carries it.
    const provenance = { ...(request.context?.provenance ?? {}), reason: "manual", note: request.reason.trim() };
    const result = composeAbilityOutcome(game, request.outcome, environment, { context: { ...(request.context ?? {}), provenance }, resolutionId,
      manualWorkflow: { ...(typeof request.roleId === "string" ? { roleId: request.roleId } : {}), ...(request.fingerprint ? { actor: request.fingerprint.actor } : {}) },
      ...(completeStep ? { completeStep } : {}) });
    if (result.ok && result.changed) result.plan.needsConfirmation = true;
    return result;
  }

  // --- Guided ----------------------------------------------------------------
  if (!isObject(request.fingerprint)) return refuse("invalid", "A guided resolution needs the workflow it was opened from.");
  if (!isInvocationPath(request.invocationPath)) return refuse("invalid", "A guided resolution must name its invocation path (the Night Order or the Day entry).");
  const actor = boundParticipant(game, request.fingerprint.actor);
  if (!actor) return refuse("stale", "The player in this seat changed since this workflow opened.");
  const semantics = resolveAbilitySemantics(request.roleId, environment.registry, environment.semantics ?? CANONICAL_ABILITY_SEMANTICS);
  if (semantics.kind === "homebrew") return refuse("unsupported", `${semantics.role.name} is not a verified official character -- resolve it manually.`);
  if (semantics.kind === "verifiedManual") return refuse("unsupported", semantics.note);
  if (semantics.kind === "unsupported") return refuse("unsupported", "Silverwick has no verified rules for this ability yet -- resolve it manually.");
  const { descriptor } = semantics;

  // The performed Role must be the actor's own ability, an ability they gained that the app runs (SV-3b), or their simulated wake.
  const wake = wakeIdentity(actor, environment.registry);
  const performsActual = request.roleId === actor.actualRole && !(wake?.simulated && wake.shownRoleId !== actor.actualRole);
  const performsGained = !performsActual && !!wake && !wake.simulated && gainedRoleOf(actor) === request.roleId && runsGainedAbility(request.roleId);
  const simulated = !performsActual && !performsGained && wake?.simulated === true && wake.shownRoleId === request.roleId;
  if (!performsActual && !performsGained && !simulated) return refuse("invalid", "That is not this player's ability.");

  // SOL-10F-L3-R1: the SAME timing + invocation contract the entry points use;
  // a crafted request cannot reach an ability its path may not invoke.
  const eligibility = invocationEligibility(descriptor, request.invocationPath, game);
  if (!eligibility.eligible) return refuse("notApplicable", eligibility.reason);
  if (descriptor.usage.kind === "oncePerGame" && actor.abilityUsed) return refuse("notApplicable", "This ability has already been used.");
  // Slice 7: participant-scoped Night progress is the authority for "already
  // acted tonight" -- a step this participation instance already completed or
  // had skipped (e.g. a new Imp after a star-pass) is never re-granted by the
  // ordinary Night Order, whatever the re-derived rows or a crafted request say.
  if (request.invocationPath === "nightOrder" && actor.participantId) {
    const own = game.nightProgress[`${game.day}:${participantStepKey(actor.participantId, request.roleId)}`]?.status;
    if (own === "done" || own === "skipped") return refuse("notApplicable", "This player's step for this ability is already complete or skipped tonight.");
  }
  // SOL-10F-A10: a verified Night trigger is bound to the exact trigger event
  // the workflow was opened for (revalidated below) and consumed by it.
  if (request.invocationPath === "nightTrigger" && !request.fingerprint.trigger) {
    return refuse("invalid", "A triggered ability must name the trigger event it resolves.");
  }

  const actorBinding = { playerId: actor.id, participantId: actor.participantId! };
  // SOL-10F-B3 + C1: canonical own-property DEEP snapshots BEFORE any
  // validation or consumption; no caller object is ever read again below.
  const canonicalInputs = canonicalAnswerMap(request.inputs, "Malformed ability inputs.");
  if (!canonicalInputs.ok) return canonicalInputs;
  const canonicalJudgments = canonicalAnswerMap(request.judgments === undefined ? {} : request.judgments, "Malformed Storyteller judgments.");
  if (!canonicalJudgments.ok) return canonicalJudgments;
  const inputs = canonicalInputs.map, judgments = canonicalJudgments.map;
  const inputCheck = checkInputs(game, descriptor, actorBinding, inputs);
  if (inputCheck) return inputCheck;

  const query = createRulesQuery(game, { registry: environment.registry, script: environment.script, ...(environment.semantics ? { semantics: environment.semantics } : {}),
    modifiers: environment.modifiers ?? activeModifiers(game, environment.registry) });
  // BM-1c: the ONE shared "does not wake tonight" rule. A Demon a functioning Exorcist chose tonight does not use their ordinary night wake;
  // no Demon's own file knows about the Exorcist. Triggered steps, dusk steps and every lasting power are other paths and never reach here.
  let notWoken: string | undefined;
  if (request.invocationPath === "nightOrder" && performsActual) {
    const exorcised = exorcisedDemonReason(query, actorBinding);
    // BM-5c: the Pukka's earlier poison still kills (descriptor.continuesWhenNotWoken); every other Demon is refused as before.
    if (exorcised && !descriptor.continuesWhenNotWoken) return refuse("notApplicable", exorcised);
    if (exorcised) notWoken = exorcised;
  }
  const automation = automationEligibility({ query, descriptor, actor: actorBinding, roleId: request.roleId, simulated, inputs });
  if (automation.kind === "manual") return refuse("unsupported", automation.reason);
  let judgmentUsed = false;
  // 10F-AC-12: impairment is derived, never guessed. Unknown -> an explicit
  // Storyteller judgment; a simulated wake never functions.
  let functioning = false;
  if (!simulated) {
    const answer = query.abilityFunctions(actorBinding);
    if (answer.known) functioning = answer.value;
    else return refuse("unsupported", answer.reason);
  }
  // BM-4c: the ONE shared Goon rule (src/abilities/characters/goon.ts). The first player to choose a working Goon with their own ability at
  // night is drunk at that moment, whoever they are (an impaired or simulated chooser too), so their ability resolves as drunk.
  // A Demon that does not wake (the Exorcised Pukka) chose nobody: a tapped Goon changes nothing.
  const goon = !notWoken && (request.invocationPath === "nightOrder" || request.invocationPath === "nightTrigger")
    ? goonRider(query, { descriptor, roleId: request.roleId, inputs, actor: actorBinding, path: request.invocationPath }) : ({ kind: "none" } as const);
  if (goon.kind === "unsupported") return refuse("unsupported", goon.message);
  let goonFrom: number | undefined;
  if (goon.kind === "triggers") {
    if (goonCuts(goon) && functioning && !simulated) goonFrom = goon.cutAt;
    else if (!GOON_RESOLVES_FIRST.has(request.roleId)) functioning = false;
  }
  // Slice 7: the verified trigger must be established from authoritative state
  // (Life Event Window with coverage); unknown is an explicit Storyteller
  // judgment, never "did not trigger".
  let consumeTrigger: { day: number; stepKey: string; status: "done" } | undefined;
  if (request.invocationPath === "nightTrigger") {
    const trigger = nightTriggerStatus(descriptor, actorBinding, query);
    if (trigger.kind === "notTriggered") return refuse("notApplicable", trigger.reason);
    // SOL-10F-A10: the open trigger must still be EXACTLY the event this
    // workflow was opened for (a consumed, removed or different event is stale);
    // its Role evidence was re-read with it (SOL-10F-A9).
    if (trigger.eventId !== request.fingerprint.trigger!.eventId) {
      return refuse("stale", "The trigger this workflow was opened for is no longer open -- review and resolve again.");
    }
    consumeTrigger = { day: game.day, stepKey: nightTriggerStepKey(actorBinding.participantId, request.roleId, trigger.eventId), status: "done" };
    if (trigger.kind === "unknown") return refuse("unsupported", trigger.reason);
  }
  // SOL-10F-A3: the gate carries BOTH the reaching unverified modifiers and
  // every reaching verified hook result; all of them are enforced together --
  // answering an unverified modifier never discards a verified rule.
  const gate = query.modifierGate(request.roleId, descriptor.hooks);
  const unverified = gate.kind === "gated" ? gate.modifiers : [];
  const verified = gate.kind === "clear" ? [] : gate.results;
  for (const { result } of verified) if (result.kind === "unsupported") return refuse("unsupported", result.message);
  const confirmed = (id: string) => { const answer = judgments[`modifier:${id}`]; return isObject(answer) && answer.kind === "boolean" && answer.value === true; };
  const openModifiers: AbilityInputRequirement[] = [
    ...unverified.filter((modifier) => !confirmed(modifier.id)).map((modifier) =>
      ({ id: `modifier:${modifier.id}`, kind: "boolean" as const, source: "judgment" as const, label: `${modifier.label} does not change this resolution` })),
    ...verified.filter(({ modifier, result }) => result.kind === "judgment" && !confirmed(modifier.id)).map(({ modifier, result }) =>
      ({ id: `modifier:${modifier.id}`, kind: "boolean" as const, source: "judgment" as const, label: (result as { message: string }).message })),
  ];
  if (openModifiers.length) {
    const verifiedJudgment = verified.find(({ modifier, result }) => result.kind === "judgment" && !confirmed(modifier.id));
    return refuse("needsInput", verifiedJudgment && !unverified.some((modifier) => !confirmed(modifier.id))
      ? (verifiedJudgment.result as { message: string }).message
      : "A rule modifier in play could change this ability. Confirm it does not, or resolve manually.", { requirements: openModifiers });
  }
  if (unverified.length || verified.some(({ result }) => result.kind === "judgment")) judgmentUsed = true;
  const constraints: InformationConstraint[] = [];
  for (const { modifier, result } of verified) {
    if (result.kind === "constrainInformation") {
      constraints.push({ modifierId: modifier.id, requirementId: result.requirementId, allowed: result.allowed, reason: result.reason });
    }
  }
  if (!descriptor.evaluator) return refuse("unsupported", "This ability's outcome is not modeled -- resolve it manually.");
  // SV-5h: the shared false-information rule (src/abilities/falseInformation.ts). Unknown is refused here; the Vortox's information
  // modifier normally gates that case first.
  const falseRule = falseInformationApplies(query, descriptor, request.roleId, simulated);
  if (!falseRule.known) return refuse("unsupported", falseRule.reason);
  const mustBeFalse = falseRule.value;
  const evaluationContext: AbilityEvaluationContext = { actor: { binding: actorBinding, player: actor }, roleId: request.roleId, simulated, functioning,
    inputs, judgments, query, constraints, ...(mustBeFalse ? { mustBeFalse } : {}), ...(goonFrom !== undefined ? { goonFrom } : {}), ...(notWoken !== undefined ? { notWoken } : {}), ...(consumeTrigger ? { trigger: { eventId: request.fingerprint.trigger!.eventId } } : {}) };
  const evaluation = descriptor.evaluator(evaluationContext);
  switch (evaluation.kind) {
    case "needsInput": return evaluation.requirements.some(requirement => requirement.source === "judgment")
      ? refuse("unsupported", evaluation.message)
      : refuse("needsInput", evaluation.message, { requirements: evaluation.requirements });
    case "notApplicable": return refuse("notApplicable", evaluation.message);
    case "unsupported": return refuse("unsupported", evaluation.message);
    case "illegal": return refuse("illegal", evaluation.message);
    case "stale": return refuse("stale", evaluation.message);
    case "outcome": break;
    default: return refuse("invalid", "The ability evaluator returned no outcome.");
  }
  const outcome = evaluation.outcome;
  if (!isOutcome(outcome)) return refuse("invalid", "The ability evaluator returned a malformed outcome.");
  const usesOwnAbility = (operation: AbilityOperation) => operation.domain === "life" && operation.intents.length > 0 &&
    operation.intents.every((intent) => intent.kind === "useAbility" && isBinding(intent.target) && intent.target.participantId === actorBinding.participantId);
  // A once-per-game ability that does something must record its use through
  // the Life boundary in the same snapshot (10F-AC-15).
  if (descriptor.usage.kind === "oncePerGame" && !simulated && !outcome.operations.some((operation) =>
    operation.domain === "life" && operation.intents.some((intent) =>
      intent.kind === "useAbility" && isBinding(intent.target) && intent.target.participantId === actorBinding.participantId))) {
    return refuse("unsupported", "This once-per-game ability's definition does not record its use -- the definition is incomplete.");
  }
  // SOL-10F-S7-F2: an independent Storyteller fact -- ONLY an Effect `apply` of
  // a type the descriptor declares in `independentFacts`, classified
  // `storytellerFact`, with no source participant / source character. It is
  // Storyteller-owned bookkeeping, not an outcome of the ability functioning.
  const declaredFacts = Array.isArray(descriptor.independentFacts) ? descriptor.independentFacts : [];
  // BM-5b: taking away a source-free fact of a declared type is the same bookkeeping (the Po's three attacks clear its 3 ATTACKS even when it is
  // drunk, and an Exorcist that was impaired still moves its CHOSEN).
  const removesDeclaredFact = (intent: { target: { playerId: string }; effectId: string }) => {
    const held = game.players[intent.target.playerId]?.effects.find((effect) => effect.id === intent.effectId);
    return !!held && declaredFacts.includes(held.type) && effectSemanticsOf(held.type) === "storytellerFact" && !held.sourceParticipant && !held.sourceCharacter;
  };
  const independentFact = (operation: AbilityOperation) => operation.domain === "effect" && operation.intents.length > 0 &&
    operation.intents.every((intent) => isObject(intent) && (intent.kind === "remove" ? isObject(intent.target) && typeof intent.effectId === "string" && removesDeclaredFact(intent)
      : intent.kind === "apply" && isObject(intent.effect) &&
      typeof intent.effect.type === "string" && declaredFacts.includes(intent.effect.type) &&
      effectSemanticsOf(intent.effect.type) === "storytellerFact" &&
      intent.effect.source === undefined && intent.effect.sourceCharacter === undefined));
  // A non-functioning ability changes no Current State beyond recording its use
  // (and, for a real -- never simulated -- actor, a declared independent fact).
  if (!functioning && !simulated && outcome.operations.some((operation) => isMechanical(operation.domain) && !usesOwnAbility(operation) && !independentFact(operation))) {
    return refuse("illegal", "This ability is not functioning (drunk, poisoned or lost): it changes nothing but its use.");
  }
  // A verified information modifier constrains what may be delivered: EVERY
  // delivered value of the constrained requirement -- Player-valued included
  // (SOL-10F-L5), compared by stable ParticipantId -- must be one the modifier
  // allows. A constraint that cannot be enforced fails safe (unsupported); it
  // is never silently skipped.
  for (const constraint of constraints) {
    if (!Array.isArray(constraint.allowed) || !constraint.allowed.every(isConstraintValue)) {
      return refuse("unsupported", "A rule modifier's information constraint cannot be enforced -- resolve manually.");
    }
    for (const operation of outcome.operations) {
      if (operation.domain !== "information" || !Array.isArray(operation.values)) continue;
      for (const value of operation.values) {
        if (!isObject(value) || value.requirementId !== constraint.requirementId) continue;
        if (!constraint.allowed.some((allowed) => constraintAllows(allowed, value))) return refuse("illegal", constraint.reason);
      }
    }
  }
  // SV-5h: while a Vortox makes this Townsfolk information false, no delivered value may be one the descriptor's truth calls true.
  if (mustBeFalse) {
    const refusal = falseInformationRefusal(descriptor, evaluationContext, outcome);
    if (refusal) return refuse(refusal.kind, refusal.message);
  }
  // SOL-10F-A4: a guided Actual Role change that would itself bring an
  // UNVERIFIED canonical jinx into play is never automated -- the WHOLE
  // resolution goes to Manual before any mutation (no generic "does not change
  // this resolution" confirmation can bypass a rule triggered by the creation).
  // SOL-10F-B4: the changes are listed in declared operation + intent order and
  // simulated one at a time, so a transient or re-created jinx is caught too.
  const roleChanges = outcome.operations.flatMap((operation) => operation.domain === "role"
    ? operation.intents.flatMap((intent) => isObject(intent) && intent.kind === "changeActualRole" && isBinding(intent.target) && typeof intent.actualRole === "string"
      ? [{ playerId: intent.target.playerId, roleId: intent.actualRole }] : []) : []);
  const createdJinxes = prospectiveJinxes(game, environment.registry, roleChanges).filter((jinx) => !jinx.hook);
  if (createdJinxes.length) {
    return refuse("unsupported", `This character change would bring an unverified jinx into play (${createdJinxes.map((jinx) => jinx.label).join(", ")}) -- resolve the whole action manually.`);
  }
  const judgmentAnswered = judgmentUsed || descriptor.inputs.some((requirement) => requirement.source === "judgment") || Object.keys(judgments).length > 0;
  // SV-5g (PO Q17 A, Q18 A): the Mathematician's ABNORMAL marks the app proves by itself, and their clearing at his own Night commit
  // (src/abilities/abnormalInformation.ts), added after every check above so they never count as the ability changing state, and
  // committed with the delivery (one Undo).
  const withMarks = withEffectIntents(outcome, [...abnormalInformationIntents(game, { descriptor, context: evaluationContext, outcome, mustBeFalse }),
    ...abnormalClearingIntents(game, evaluationContext, outcome)], isMechanical);
  // BM-4c: the Goon's rule is added last, after every check above, so it never counts as the chooser's ability changing state.
  const goonOps = goon.kind === "triggers" ? goonOperations(game, actorBinding, goon.goon) : null;
  if (goon.kind === "triggers" && !goonOps) return refuse("stale", "The Goon is no longer in that seat -- review and resolve again.");
  const committed = goonOps ? withRiderOperations(withMarks, goonOps.operations, isMechanical) : withMarks;
  const result = composeAbilityOutcome(game, committed, environment, {
    automaticAction: { actor: actorBinding, roleId: request.roleId },
    resolutionId,
    ...(request.context ? { context: request.context } : {}),
    ...(completeStep ? { completeStep } : {}),
    ...(consumeTrigger ? { consumeTrigger } : {}),
    ...(simulated ? { simulated: { performedRole: request.roleId } } : {}),
    ...(goonOps ? { riderOperations: goonOps.operations } : {}),
    ...(performsGained ? { gained: { performedRole: request.roleId } } : {}),
  });
  // A modeled choice must not create an unresolved dependency cycle. Check
  // newly produced sourced effects against the tentative authoritative state
  // before returning ANY part of the action for commitment.
  if (result.ok && result.changed) {
    const after = createRulesQuery(result.plan.game, environment);
    for (const player of Object.values(result.plan.game.players)) {
      if (!player.participantId || player.isEmpty) continue;
      const previous = game.players[player.id];
      for (const effect of player.effects) {
        if (!effect.sourceParticipant || previous?.effects.some(old => old.id === effect.id) ||
            !(descriptor.sourcedEffects?.some(declaration => declaration.type === effect.type) || effect.sourceCharacter === GOON_SOURCE)) continue;
        const applies = after.effectApplies({ playerId: player.id, participantId: player.participantId }, effect);
        if (!applies.known) return refuse("unsupported", applies.reason);
      }
    }
  }
  if (result.ok && result.changed) result.plan.needsConfirmation = outcomeNeedsConfirmation(outcome, judgmentAnswered);
  return result;
}
