import type { AbilityDescriptor } from "../semantics";
import { AL_HADIKHIA } from "./alhadikhia";
import { CULT_LEADER } from "./cultleader";
import { DEVILS_ADVOCATE } from "./devilsadvocate";
import { EXORCIST } from "./exorcist";
import { CHEF } from "./chef";
import { CLOCKMAKER } from "./clockmaker";
import { DREAMER } from "./dreamer";
import { EMPATH } from "./empath";
import { FLOWERGIRL } from "./flowergirl";
import { JUGGLER } from "./juggler";
import { FORTUNE_TELLER } from "./fortuneteller";
import { GAMBLER } from "./gambler";
import { GODFATHER } from "./godfather";
import { GOSSIP } from "./gossip";
import { GRANDMOTHER } from "./grandmother";
import { HARLOT } from "./harlot";
import { IMP } from "./imp";
import { INNKEEPER } from "./innkeeper";
import { MATHEMATICIAN } from "./mathematician";
import { MONK } from "./monk";
import { MOONCHILD } from "./moonchild";
import { NO_DASHII } from "./nodashii";
import { VORTOX } from "./vortox";
import { ORACLE } from "./oracle";
import { PIT_HAG } from "./pithag";
import { POISONER } from "./poisoner";
import { PROFESSOR } from "./professor";
import { RAVENKEEPER } from "./ravenkeeper";
import { SAGE } from "./sage";
import { SEAMSTRESS } from "./seamstress";
import { SWEETHEART } from "./sweetheart";
import { KLUTZ } from "./klutz";
import { BARBER } from "./barber";
import { SNAKE_CHARMER } from "./snakecharmer";
import { FANG_GU } from "./fanggu";
import { PHILOSOPHER } from "./philosopher";
import { CERENOVUS } from "./cerenovus";
import { SAILOR } from "./sailor";
import { COURTIER } from "./courtier";
import { GOON } from "./goon";
import { ASSASSIN } from "./assassin";
import { PO } from "./po";
import { PUKKA } from "./pukka";
import { EVIL_TWIN } from "./eviltwin";
import { SHABALOTH } from "./shabaloth";
import { SLAYER } from "./slayer";
import { TINKER } from "./tinker";
import { TOWN_CRIER } from "./towncrier";
import { UNDERTAKER } from "./undertaker";
import { WITCH } from "./witch";
import { VIGORMORTIS } from "./vigormortis";
import { ZOMBUUL } from "./zombuul";

/**
 * Phase 10F Slice 7: the verified proof / support semantics, each traced to
 * its section of docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md. This list IS the
 * production Ability Semantics Registry (semantics.ts); it is only ever
 * consulted through the canonical ownership gate (resolveAbilitySemantics).
 */
export const VERIFIED_DESCRIPTORS: readonly AbilityDescriptor[] = [POISONER, MONK, CHEF, EMPATH, FORTUNE_TELLER, SLAYER, CULT_LEADER, HARLOT, AL_HADIKHIA, IMP, RAVENKEEPER, UNDERTAKER, PIT_HAG, INNKEEPER, NO_DASHII, VIGORMORTIS, GAMBLER, SHABALOTH, WITCH, GODFATHER, MOONCHILD, TOWN_CRIER, ORACLE, PROFESSOR, DEVILS_ADVOCATE, SAGE, SWEETHEART, KLUTZ, BARBER, SNAKE_CHARMER, FANG_GU, PHILOSOPHER, CERENOVUS, EVIL_TWIN, CLOCKMAKER, SEAMSTRESS, DREAMER, FLOWERGIRL, VORTOX, JUGGLER, MATHEMATICIAN, SAILOR, EXORCIST, ZOMBUUL, TINKER, GOSSIP, GRANDMOTHER, COURTIER, GOON, ASSASSIN, PO, PUKKA];
