# Silverwick Hollow — Current Handoff

## Current truth (2026-11-09)

- **Production:** `main` = `14f9acdeffb353bd610a61babf7c7a46ff0420e5` (Milestone 3, the Treacherous 30th single-device
  work, merged by PR #16). Firebase Rules were deployed to production and verified, and the Cloudflare Pages client was
  deployed from this commit. The previous `main`, `68ca84c`, is the revert point.
- **Milestones** (owner decisions, 2026-10-31): 1 T30 single-device and 2 T30 rules complete (done); 3 controlled merge
  to `main` (done); 4 multiplayer, tested on an isolated Firebase test project (next); 5 automation, Travellers,
  reminders and CI without auto-deploy; 6 Release 1. Native apps and the advanced Storyteller phone are deferred.
- **SV-6 (Sects & Violets validation), local branch `claude/project-thread-80qkg9` from `main` `d2abdcb`:** documents and tests only. Master pair record `docs/ai/SECTS_AND_VIOLETS_PAIRS.md` (300 pairs + 25 endings), five store-level whole games (`src/stores/sectsAndVioletsWholeGames.test.ts`), privacy/Undo/save-load sweep, 15 gap-pair tests. Wiki revision check (Codex) and three browser replays are pending; the real game is the Product Owner's. Not pushed. Kit and findings log: Library `planning/sv6/`.
- **BM-1 (Bad Moon Rising, "block or protect"), local branch `claude/project-thread-h1jr01` from `main` `f48cc29`, not pushed:** the Pacifist, the Sailor and the Exorcist, in that order (PO answers Q1 A and Q2 A, `planning/BM1_BUILD_PROPOSAL.md`). Pacifist: the "Does X die?" card appears only for a good-or-unknown executed player while a living, certainly sober Pacifist exists, and Execute records "survived" by itself when the rules settle it (one shared rule, `executionSurvivalKnown`). Sailor: `src/abilities/characters/sailor.ts` (one sourced DRUNK, the Storyteller's one two-name ruling on the Night card, self-pick overlay). Exorcist: `src/abilities/characters/exorcist.ts` (source-free `exorcistChosen` fact, official CHOSEN, the Wake row with one Selected You token) and ONE shared rule in the planner (`exorcisedDemonReason`, read in `abilityResolution.ts`) that stops any Demon's ordinary night wake. All three are on the reviewed list. Pair record `docs/ai/BAD_MOON_RISING_BM1_PAIRS.md` (210 pairs, checked by `bm1PairsRecord.test.ts`), scenarios `bm1Pairs.test.ts`, whole games `src/stores/bm1WholeGames.test.ts`. The independent exact-SHA check and the PO's review come before any push, PR or merge.
- **BM-2 (Bad Moon Rising, the Zombuul), local branch `claude/project-thread-qyc2bm` from `main` `c31d1e2`, not pushed:** model B1 (`planning/BM2_BUILD_PROPOSAL.md`, PO decisions 2026-11-25 Q1 to Q6). Stored `alive`/`ghostVote` stay what the table sees; the truth is a Storyteller-only `livesOn` Effect on the PLAYER (`src/stores/lifeState.ts`: `hasHiddenLife`, `isTrulyAlive`), written and ended only by the Life planner (`lifeResolution.ts`); generic Effect edits of it are refused (`hiddenLifeEffectRefusal`). Every file that reads the truth is pinned by the architecture test in `src/stores/zombuulLife.test.ts` (add a new reader there on purpose; no projection, Firebase, player or public file may read it). Zombuul wake: `src/abilities/characters/zombuul.ts` (the Day-death gate is read before sobriety). Derived Zombuul DIED TODAY in `board/marks.ts`. The seat looks alive on the Storyteller's board only while Privacy Mode is off; the first death adds "Announce that they died." to the result line (execution, board Kill / Died, Finish day). Whole games `src/stores/bm2ZombuulWholeGames.test.ts`, screens `day/zombuulScreens.test.tsx`. The protected test `troubleBrewingB2Interactions.test.ts` changed on purpose (Monk protection of a Zombuul inferred; two living Demons keep the Imp Manual). An independent exact-SHA and privacy check found no blockers; its fixes are in the last commit. The PO's approval comes before any push, PR or merge.
- **BM-2 follow-up, mechanical life, local branch `claude/project-thread-xlh79a` from `main` `ff8e89c`, not pushed:** a player who registers as dead but lives on (hidden life) keeps it through a Pit-Hag or Barber change, and every check of the HOLDER'S OWN life now reads `isTrulyAlive` / `query.trulyAlive` (Slayer, Mayor bounce, Vortox, Shabaloth, Imp star-pass and replacement, Virgin, Bureaucrat, Saint, Butler, Mastermind, the Twins, night rows, Day and Night screens). Death triggers (Moonchild, Klutz, Sweetheart, Barber, Sage) wait for the real death. Counts, votes, nominations, thresholds and public choices keep the table's life. Pins: `src/stores/mechanicalLifeGuard.test.ts` (every raw `.alive` read in the rules and ability layers, with its reason) and the truth-reader list in `zombuulLife.test.ts`; regression tests `src/abilities/hiddenLifeCharacterChange.test.ts`. The Slayer row reads the table's life in Privacy Mode. The independent exact-SHA check and the PO's approval come before any push, PR or merge.
- **In progress:** the codebase streamlining review (F-01 to F-23) is being applied on branch
  `claude/project-thread-l704xm`, from `main` `14f9acd`. It needs the owner's retest before any push or merge.
- **Ways of working:** the project owner approves each work package. No push, PR, merge or deploy without explicit
  approval. Codex runs previews, production deploys and Firebase operations.
- **Repository layout:** see `README.md`. Phase contracts (`PHASE*.md`) moved from the repository root to
  `docs/phases/`; `TERMINOLOGY.md` and `SETUP.md` are in `docs/`. Paths in the history below are as they were then.

Everything below this line is the Phase 10H-era handoff, kept as history.

---

**Date:** 2026-10-06\
**State:** **Phase 10H — Storyteller UI/UX & Visual Design System is CLOSED AND INTEGRATED** (2026-10-06 UTC).
- Production RTDB Rules were deployed to `mobile-botc` (instance `mobile-botc-default-rtdb`) and verified **before** `main` integration.
- `main` was then fast-forwarded to `2007f8ca058f472c961b4594e15960acdc4d50e9`, and a docs-only closure commit sits directly on top.

**Phase 11 — canonical character coverage — is now unblocked.**

## Current truth (read this first)

### Current state

- **Phase 10H — Storyteller UI/UX & Visual Design System: CLOSED AND INTEGRATED.** Full record: `PHASE10H.md` (§0 closure record, §§13–20; review history §17; release record §19.1).
  - Start: `e0ba539ae448eb494ca5739564a39c49d2e59467`.
  - Final reviewed implementation: **`9263fc79ed4ce20b9eee85a616038266cbb3ae58` (R3.2)**. It supersedes R2 `668dc3dff4930d42e79e2fcc52b0877812f2abee`, which is now historical.
  - Integration checkpoint: **`2007f8ca058f472c961b4594e15960acdc4d50e9`**, the post-R3 docs reconciliation on top of `9263fc79`. `main` was fast-forwarded to it from `e0ba539` (24 ahead / 0 behind, no merge commit).
  - Final closure record: the single docs-only commit directly on top of `2007f8c` on `main`. It cannot record its own SHA here; read it with `git log -1 origin/main` or from the integration report.
  - `dev/phase-10h-ui` is retained at `2007f8c` as the historical reference.
- **Software evidence (final, at `9263fc79`):**
  - Luna final R3.2 targeted verification **PASS**; Astra final R3-CLOSURE-001 re-closure **PASS**, with no new findings.
  - **4392/4392** normal tests across 192 files; Rules emulator **240/240, zero skipped**; typecheck **PASS**; production build **PASS**; diff check **PASS**.
  - ASTRA-10H-001…009, PR-10H-001…004, R3-ADJ-001 and R3-CLOSURE-001 are all **CLOSED**. No software findings remain.
- **Hardware acceptance:** **AC-064** (real-iPhone Safari touch) and **AC-066** (notched-device safe-area) are **WAIVED, not passed** (`PHASE10H.md` §18). A genuine physical-device defect found later is ordinary follow-up defect/hotfix work.
- **Schema/store:** v26, integrated on `main`.
- **Firebase RTDB Rules:** `revealAcks/{uid}` and `results/{uid}` (`PHASE10H.md` §15). **Deployed to production and verified.** Repository `src/firebase/rules.json` SHA-256: `2ec0aa3795f6a82148273d8cbcd41fb3a6ab56ec37e55d8bca9900bfb454d92e`.
- **Phase 10A–10G mechanical/state program: COMPLETE**, and 10H is now integrated on top of it.
- **Phase 11:** canonical character coverage is **unblocked** and is the next implementation phase. Its architecture/scope challenge has not started.

### Phase 10H release record — Rules first (2026-10-06 UTC)

1. **Rules deployment: SUCCESS.** The project owner ran `npm run rules:deploy` from `2007f8ca058f472c961b4594e15960acdc4d50e9`.
   - Firebase project: `mobile-botc`.
   - RTDB instance: `mobile-botc-default-rtdb`.
   - Rules SHA-256: `2ec0aa3795f6a82148273d8cbcd41fb3a6ab56ec37e55d8bca9900bfb454d92e`.
2. **Rules verification: SUCCESS.** `npm run rules:verify` reported: "Deployed Realtime Database rules for project \"mobile-botc\" match src/firebase/rules.json."
3. **`main` integration**, only after that verification: fast-forward only, `e0ba539ae448eb494ca5739564a39c49d2e59467` → `2007f8ca058f472c961b4594e15960acdc4d50e9`.
   - The merge base was exactly the previous `main`.
   - There was no merge commit, squash, rebase or force push.
   - After the push, `origin/main` = `origin/dev/phase-10h-ui` = `2007f8c` (0 ahead / 0 behind).
4. **Closure record:** this docs-only commit directly on top of `2007f8c` on `main`. It is documentation only, so the deployed Rules still match `main`.

Steps 1–2 were owner-run and owner-reported; the integration session did not observe them directly. The web client ships from `main` automatically, but that production client deployment was **not** independently observed from the integration session.

### Phase 10H review lineage

`6f312591b495e53ff888384f0d733116209c6959` (initial implementation) → R1 `f2abdf832a894cc8751212284c2e1e11da1eee11` → R2 `668dc3dff4930d42e79e2fcc52b0877812f2abee` → initial docs closure `a15dcbc5e5fcb6f46abcc3b02b4919c18539ee1d` → R3 `938e10d55b6363dcb7e2109e3eba2799e6a1b7a0` → R3.1 `05c4fd51d0a592ca480bde36c74cced306a6fdee` → R3.2 / **final reviewed implementation** `9263fc79ed4ce20b9eee85a616038266cbb3ae58` → post-R3 docs reconciliation / **integration checkpoint** `2007f8ca058f472c961b4594e15960acdc4d50e9` → docs-only closure record (final `main`).

Historical only (superseded): the initial closure record at R2 reported 4346/4346 tests across 188 files and 228/228 emulator tests.

### Next

**Next: Phase 11 — canonical character coverage (unblocked).** Start with its architecture/scope challenge and Sol implementation contract on a fresh branch from the exact final `main` carrying the Phase 10H closure record. Verify exact SHAs rather than branch names.

### Previous phase — Phase 10G (CLOSED AND INTEGRATED)

- **Phase 10G — Advanced Storyteller Bookkeeping / Final Visual Integration: CLOSED AND INTEGRATED.** Sol final adjudication: APPROVE — PHASE 10G CLOSED AND INTEGRATED (`PHASE10G.md` §37).
- **Firebase Rules:** unchanged by Phase 10G.

#### Important checkpoints

- Phase 10G start: `52e685b16e76df15154512a52a34831a6aeba399`
- Final production: `7add7c661e43349634e0b6717d7c05ee18a31957`
- Final reviewed branch (`dev/phase-10g`, retained): `2aabccbb925183c2359bef5d48a2ee5cca2dfd03`
- Fast-forward integration checkpoint: `2aabccbb925183c2359bef5d48a2ee5cca2dfd03` (`main` moved 52e685b → 2aabccb; 15 ahead / 0 behind; no merge commit)
- Final documentation closure checkpoint: the single docs-only commit directly on top of `2aabccbb925183c2359bef5d48a2ee5cca2dfd03`, which added this handoff text. It is the tip of `main` at closure (a commit cannot record its own SHA here; read it with `git log -1 main` or from the closure report). That commit is `e0ba539ae448eb494ca5739564a39c49d2e59467`, the Phase 10H starting point and still the tip of `main`.

#### Phase 10G final evidence

- Luna: Vitest 4,190/4,190; Phase 10G tests 213/213; Firebase emulator 201/201, zero skipped; typecheck, production build and diff checks PASS.
- Astra: PASS — READY FOR SOL CLOSURE ADJUDICATION. ASTRA-10G-001, -002, -003 and -004, the hypothetical-query coverage gap, and ASTRA-10G-R1-001 are all CLOSED.

#### Deferred for later work (not Phase 10G blockers)

- store-wide E1 precommit generalization;
- localStorage quota transaction/recovery;
- dynamic Undo trimming;
- broader persistence-health monitoring;
- winner/result modeling, if ever separately authorized. (Phase 10H later added a Storyteller-declared `GameResult`: Good/Evil or End Without Result, with no win-condition evaluation. It is integrated on `main` with Phase 10H.)

#### Next after Phase 10G (historical; completed)

At the 10G closure the next step was Phase 10H design discovery and contract preparation. That work, the frozen contract, implementation and review are now complete. The current next step is in **Next** above.

The sections below are the historical record, oldest phases first, then the Phase 10E–10G records in order, ending with the Phase 10H closure records (the initial R2-era record, the post-R3 reconciliation, then the final integration).

## Phase 10D — CLOSED

Final reviewed implementation checkpoint (before docs-only closure metadata):
`62055408e75ba33a9b1900e19b1d4bcd3cbf93aa`

The docs-only closure commit on top of it, `22dfd49e7220d642eec353c2ea83fa3a2547ce8b`, is the integration checkpoint: `main` was fast-forwarded to it (no merge commit) after the rules-first release step below. A docs-only integration-record commit directly on top of it is the final `main`, and `dev/phase-10e` starts from that exact `main`. Verify exact SHAs rather than branch names.

Lineage on top of `c6fce7dd77e50baf4a34c75529ad48490558296d`: implementation `b2e0c6bf4d43537d770fcfcc2cc9b4abca22c4fe` → post-Luna remediation (same-Role Traveler `restart`) `4ca328256058c48c834c968d63a61a732364227f` → SOL-10D-R2 Astra remediation ASTRA-10D-001…004 + C01/C02 Life amendments `921b73ef102ff3d9b4456b78c759f571893c9b8c` → SOL-10D-C03 duplicate RoleId ownership `a5ef611150ee85f76915e5b4eece828c6ecd30d6` → SOL-10D-C03-R1 Setup compatibility `444820274eb5fd672d567bbc9c95bf24fd0865ef` → CLOSURE-01 immutable pending Traveler requests / CLOSURE-02 deferred request liveness / CLOSURE-03 canonical Traveler downstream ownership `a614496187bbf43cd4541d8a73a30645d7d7bdf2` → LUNA-CLOSURE-03-R1 Almanac RoleId uniqueness `b4068b4f517e51015c3c974d73ddc6503036f416` → ASTRA-FINAL-01 stopped-writer lifecycle `62055408e75ba33a9b1900e19b1d4bcd3cbf93aa` → docs-only closure `22dfd49e7220d642eec353c2ea83fa3a2547ce8b` (integration checkpoint) → docs-only integration record (final `main`).

Schema / store version: **v22**.

Final verification evidence at `62055408e75ba33a9b1900e19b1d4bcd3cbf93aa`:
- typecheck PASS
- normal tests **3172/3172 across 119 files**
- Firebase emulator tests **201/201**, 0 skipped
- production build PASS
- `git diff --check` PASS
- final reviewed worktree clean
- ASTRA-FINAL-01: independently mechanically verified by Luna at the final target (real Firebase-emulator regression at all three awaited-read boundaries; every expected no-mutation assertion passed; complete gate passed)
- Sol verdict: **CLOSED — READY FOR INTEGRATION**

Remaining Blocker/High/Medium implementation or contract findings: **None.** CLOSURE-02 and CLOSURE-03 are closed.

Evidence limitation: the final requested Astra re-confirmation of ASTRA-FINAL-01 could not be executed, because that review environment repeatedly classified the authorized local concurrency regression task as cybersecurity content. Sol adjudicated this as a **review-environment limitation**, not a remaining product defect or product evidence gap: Astra originally established the defect, the exact remediation was implemented, and Luna independently executed the real-emulator regression at all three boundaries with every expected assertion and the complete gate passing. There is **no** Astra PASS for a post-`62055408` confirmation — that run did not occur.

### Release order — Firebase Rules first

Phase 10D changed `src/firebase/rules.json`: a player's pending Traveler request is immutable for the player until the Storyteller or the membership lifecycle clears it. The rules enforce that for every client, including older ones; the new client only discourages a replacement. The web client ships from `main` automatically, but rules change only through `npm run rules:deploy`. Therefore:

1. `npx firebase use <PROJECT_ID>` then `npm run rules:deploy` (Realtime Database rules only);
2. `npm run rules:verify -- --project <PROJECT_ID>` (add `--instance <DB_INSTANCE>` for a non-default instance) must exit 0 with the deployed rules identical to `src/firebase/rules.json`;
3. only then fast-forward `main` to the Phase 10D closure commit.

Release record: the project owner ran `npm run rules:deploy` against the production Firebase project's default Realtime Database instance from `22dfd49e7220d642eec353c2ea83fa3a2547ce8b` (`src/firebase/rules.json` SHA-256 `9cccdc7f474d4948007f5e3b62fa485d0e20e6e06b50194258f348e01e0db076`). The read-only `npm run rules:verify` then reported that the deployed rules match `src/firebase/rules.json`. Both steps were owner-run and owner-reported; the integration session did not observe them directly. `main` was then fast-forwarded on 2026-10-01 (UTC) from `c6fce7dd77e50baf4a34c75529ad48490558296d` to `22dfd49e7220d642eec353c2ea83fa3a2547ce8b`. The integration-record commit on top changes documentation only, so the deployed rules still match `main`. The client ships from `main` automatically; that client deployment was not observed from the integration session.

### Phase 10D frozen behavior (summary)

See `PHASE10D.md` for the full model and semantics.
- `actualRole` is authoritative Current State; `shownRole` / perception stays separate; Actual Alignment stays separate from Role (10D never changes it).
- One participant-bound, pure Role transaction seam (`planRoleTransaction` / `applyRolePlan`, committed through `resolveRoles`); gameplay Role change, Role correction and perception change are distinct; multi-participant Role resolution is atomic (one replacement, one Undo entry, one localSeq step).
- Ordinary ↔ Traveler transitions are supported; a Traveler arrival correction is `preserve` (default) or `restart`.
- Role History is explanatory only; ParticipantId binding refuses stale intents.
- Canonical Role ownership: first-definition ownership for legacy script duplicates, canonical Traveler precedence, ASTRA-10D-004 Fabled/Loric protection — shared by every Role consumer, downstream lists included.
- A player's pending Traveler request is immutable until the Storyteller or membership lifecycle clears it; a later request is a new generation; an in-flight Storyteller callback passes a final synchronous writer-lifetime gate before any local Role mutation (ASTRA-FINAL-01).
- Role changes preserve Life, Effects, Reminders and Actual Alignment unless a separately authorized primitive changes them.
- Store/game schema v22 migration behavior preserved.

## Phase 10C — CLOSED

Final reviewed implementation checkpoint (before docs-only closure metadata):
`ca808fa18e97d758750aad63ceacc2bea3d8f627`

The docs-only closure commit on top of it is the integration checkpoint; `main` was fast-forwarded to it and `dev/phase-10d` was created from that exact `main`. Verify exact SHAs rather than branch names.

Lineage on top of `70864ada51f887399d5d3529a450204468fc8d65`: implementation `94c93390c8cf4bea915b1319fc2910cac81b5ed7` → Luna remediation LUNA-10C-001/002 `7ddc3fb9f566f429a5c5a6e0f4d0b8bbbabb5ae4` → Astra remediation ASTRA-10C-001…004 `ca808fa18e97d758750aad63ceacc2bea3d8f627` → docs-only closure.

Schema / store version: **v21**.

Final verification evidence:
- typecheck PASS
- normal tests **2923/2923 across 112 files**
- Firebase emulator tests **184/184**, 0 skipped
- production build PASS
- `git diff --check` PASS
- Luna final verdict: **PASS — ASTRA-10C-001..004 MECHANICALLY CLOSED; READY FOR ASTRA TARGETED CLOSURE REVIEW**
- Astra final verdict: **PASS — ASTRA-10C-001..004 CLOSED; READY FOR SOL CLOSURE**
- Sol verdict: **CLOSED — READY FOR INTEGRATION**

Remaining Blocker/High/Medium findings: **None.**

Known non-blocking / deferred:
- ASTRA-10C-005 — LOW — the Reminder planner should require `intent.kind` to be an own string property before discriminator lookup; malformed runtime input can otherwise throw or inherit `kind`.
- canonical per-character Reminder token disposition → Phase 10F
- departed-origin correction limitation (same as OPUS-10B-010)

### Phase 10C frozen behavior (summary)

See `PHASE10C.md` for the full model and semantics.
- Reminders are participant-bound, Storyteller-private, non-authoritative notation; mechanics never read Reminders as truth (guarded by `src/stores/reminderArchitecture.test.ts`).
- Current occupied ParticipantIds are globally unique within a game snapshot (enforced by `StorytellerGamePersistedSchema`).
- Empty seats own no Reminders; every new participation instance starts with none.
- Origin (`sourceParticipant`/`sourceCharacter`) and mutation provenance (Mutation Context only) remain separate.
- Cleanup cues are presentation-only; Reminders never expire automatically.
- Legacy History is preserved rather than rewritten; legacy Reminder History is add/remove only.
- One pure planner/apply seam (`planReminderTransaction` / `applyReminderPlan`, `src/stores/reminderResolution.ts`) and one commit seam (`resolveReminders`) remain available for future 10F composition.
- Store v21 migration: explicit marker 20/21 routing; each game entry's own version routes old store migrations; malformed data is never repaired.
- No Firebase rule, writer or fencing change.

## Phase 10B — CLOSED

Final reviewed implementation checkpoint (before docs-only closure metadata):
`3c9e20f4506258bab143b5f20750deb34b290379`

The docs-only closure commit on top of it is the integration checkpoint; `main` was fast-forwarded to it and `dev/phase-10c` was created from that exact `main`. Verify exact SHAs rather than branch names.

Final verification evidence:
- typecheck PASS
- normal tests **2738/2738 across 107 files**
- Firebase emulator tests **184/184**, 0 skipped
- production build PASS
- `git diff --check` PASS
- Luna verdict: **PASS — READY FOR ASTRA ADVERSARIAL REVIEW**
- Astra final verdict: **PASS — ASTRA-10B-001..004 CLOSED; READY FOR SOL CLOSURE**
- Sol verdict: **CLOSED — READY FOR INTEGRATION**

Remaining Blocker/High/Medium findings: **None.**

Known non-blocking / deferred:
- LUNA-10B-001 — duplicate Role choices in the advanced Effect Character dropdown — LOW
- OPUS-10B-010 — correction cannot assign a departed participant as Effect origin
- Reminder empty-seat inheritance → Phase 10C
- character-target convention → Phase 10F
- accepted identical remove/reapply array-order behavior
- accepted equality-based expiry-coupling ambiguity

### Phase 10B frozen behavior (summary)

See `PHASE10B.md` for the full model and semantics.
- store v20: explicit `gameSchemaVersion: 20` on every authoritative game snapshot; Effect `state` (active/suppressed), resolved `expiry` (none / at / unresolved) and typed `parameters`;
- one pure Effect planner (`src/stores/effectResolution.ts`) and one commit seam (`resolveEffects`); `setStatus`/`addEffect`/`removeEffect` are adapters over it; the phase transition commits deterministic expiry in the same replacement;
- `expiry` is the sole mechanical duration authority (declared `lifetime` is metadata; Update may change expiry, only correction changes lifetime); corrections re-derive expiry only while still coupled to the old facts;
- empty seats own no Effects; game-level Effect temporal validity is schema-enforced; suppression is an explicit decision, not derived applicability; `manual:` ids are reserved; mutation provenance comes only from the runtime-validated Mutation Context; net-zero Effect identities leave no History; resolving a legacy `unresolved` end is a correction;
- v19 → v20 migration: manual → active + none, finite → active + unresolved ("Needs check"), History never consulted; v20 evidence blocks every legacy step per entry;
- presentation registry (`src/stores/effectRegistry.ts`), aggregated Grimoire indicators, Drawer quick/active/advanced Effects, Privacy Mode suppression;
- no Firebase rule, writer or fencing change.

## Current checkpoint

Phase 10A is **CLOSED**.

Phase 10A closure checkpoint:
`d798266b988e49f904aa8f8658c917fd5b7e7abb`

Final Phase 10A Astra verdict:
`PASS — READY FOR SOL CLOSURE`

A focused pre-10B Firebase Go Live lifecycle hotfix is also **CLOSED**.

Hotfix closure checkpoint:
`38b10119544ce2c02590e9bc9c741aab995a91d1`

Final hotfix Luna verdict:
`PASS — READY FOR SOL CLOSURE`

Hotfix final gate:
- **2555/2555** normal tests across 102 files
- **184/184** Firebase emulator tests across 3 files, 0 skipped
- typecheck PASS
- build PASS
- `git diff --check` PASS
- remaining findings: None

The hotfix changed no persisted schema, no Firebase rules, and did not modify the `SessionWriter.commit()` fencing path.

## Frozen architecture

- Current State is authoritative.
- History is explanatory, not authoritative.
- Information Delivery is what was communicated.
- PlayerId is reusable; ParticipantId is continuous participation; ParticipantRef is durable history.
- Actual/Shown Role and Actual/Shown Alignment remain distinct.
- Storyteller is the only authoritative game-state writer.
- Firebase lease/guard/revision fencing remains load-bearing.
- Public/private/self projections remain allowlisted.
- Nominations/voting remain out of scope.

## Phase 10A frozen behavior

Life Current State:
- `alive`
- `ghostVote`
- `exiled`
- `abilityUsed`

Recent mechanically relevant Life Events live in bounded `lifeEventWindow` with explicit coverage.

Life Events:
- death
- execution
- exile
- resurrection

Key semantics:
- execution ≠ automatically death;
- exile ≠ automatically death;
- true resurrection ≠ status correction;
- death grants a fresh ghost vote;
- Setup starting life canonicalizes only at genuine Setup → Night 1;
- live play cannot return to Setup via ordinary phase APIs;
- live time is monotonic: Night N → Day N → Night N+1;
- stale confirmations are ParticipantId + Game Moment bound;
- Privacy Mode closes/suppresses private Life Event dialogs.

The generic Life transaction seam supports ordered multiple events for the same participant in one atomic resolution. Al-Hadikhia-shaped resurrection/death sequencing has been proven without splitting the transaction.

## Important review history

Luna caught:
1. migrated Setup life anomalies entering Night 1;
2. live → Setup re-triggering starting canonicalization.

Astra caught:
1. backward phase progression manufacturing false known absence;
2. stale confirmation mutating a replacement occupant;
3. private Life Event dialog leakage under Privacy Mode;
4. one-event-per-participant restriction blocking legitimate atomic resolution.

All were remediated. Final Astra closure found no remaining findings.

A later Luna concern about manually fabricating a context-matching confirmation acknowledgment was adjudicated **not** to be a security defect: the acknowledgment is trusted Storyteller-side context confirmation, not a cryptographic capability. The security boundary is Storyteller identity + single-writer lease/fencing + Firebase rules.

## Pre-10B Firebase lifecycle hotfix — frozen behavior

The production-facing Go Live failure was reproduced as deployed-rule drift:
- pre-9R.6 RTDB rules deny the Storyteller startup read of `membershipRevocations`;
- pre-9R.2 rules deny `rosterParticipants`;
- failure occurs before the initial acknowledged projection/checkpoint flush and before runtime writer exposure.

Frozen hotfix behavior:
- runtime connection state is explicit: connecting/reconnecting/live/blocked/stopped/failed;
- the authoritative runtime writer remains hidden until the first acknowledged flush succeeds;
- startup failures do not reinterpret permission-denied reads as empty state;
- failed-start End Game uses a fresh fenced `SessionWriter` and the existing `close()` path;
- local-only **Leave multiplayer — keep game offline** is permitted only after authoritative server proof that the expected session is active with no checkpoint and no local accepted-live evidence;
- that proof fails closed and is re-checked at click time;
- resume hardening only routes through the existing reconnect/retry seam;
- the core commit path and Firebase fencing remain unchanged;
- `npm run rules:verify -- --project <ID>` is the read-only deployed-rules verification command.

Operational status: production Firebase rules were **not** deployed by the hotfix implementation or verification environments. Before treating the real production incident as closed, verify that deployed RTDB rules match `src/firebase/rules.json`, deploy current rules if needed, and smoke-test Go Live → live lobby → End Game.

Update 2026-10-01: as part of the Phase 10D integration, the project owner deployed the current rules to production and verified them (see the Phase 10D release record above). No production Go Live → live lobby → End Game smoke test is recorded, so the production incident itself is not recorded as closed.

## Phase 10 roadmap

- **10A Life Transition Semantics + visual life-state grammar — CLOSED**
- **10B Effect Lifecycle + visual Effect indicators — CLOSED**
- **10C Reminder Workflow + visual Reminder tokens — CLOSED**
- **10D Role Transitions — CLOSED**
- **10E Alignment Transitions — CLOSED AND INTEGRATED**
- **10F Guided Ability Resolution / Night Actions — CLOSED AND INTEGRATED**
- **10G Advanced Storyteller bookkeeping / final visual integration — CLOSED AND INTEGRATED**
- **10H Storyteller UI/UX & Visual Design System — CLOSED AND INTEGRATED** (final reviewed implementation `9263fc79ed4ce20b9eee85a616038266cbb3ae58`; integration checkpoint `2007f8ca058f472c961b4594e15960acdc4d50e9`; Rules deployed and verified first; newly inserted post-10G; prior 10A–10G closures remain intact)

## Standing Phase 10 UX invariant

Phase 10 may increase Silverwick's mechanical intelligence, but routine Storyteller operation must remain fast, visually clear and low-friction. Complexity belongs under the interface; common table actions use progressive disclosure and should not ask the Storyteller for information Silverwick already knows.

This requirement is inherited by Phase 10H and remains a hard constraint on the redesign.

## Phase 10E frozen implementation direction

The architecture challenge is complete and adjudicated. `PHASE10E.md` is the frozen Sol implementation contract.

Key frozen decisions:
- one participant-bound Actual Alignment planner/commit seam;
- gameplay Alignment change and correction are distinct;
- Actual Role and Actual Alignment never infer each other;
- player-facing alignment perception supports Normal / explicit Good / explicit Evil / Not Told through the existing 10D perception seam;
- Normal ordinary perception derives from Shown Role; Normal Traveler perception follows Actual Alignment;
- v23 normalizes inert legacy Traveler shown-alignment copies to Normal and adds Alignment History correction/correlation support;
- new participation never inherits stale seat alignment;
- Traveler Actual Alignment changes invalidate alignment-dependent private packet material without erasing historical arrival completion or Information Delivery;
- multi-participant Alignment changes are atomic;
- ability evaluation remains Phase 10F.

Do not implement ability resolution in 10E.

## Starting branch

Use:
`dev/phase-10e`

It starts from the exact final `main` of the Phase 10D integration (the docs-only integration record directly on top of the Phase 10D closure commit `22dfd49e7220d642eec353c2ea83fa3a2547ce8b`), with no implementation changes. Verify `dev/phase-10e` equals that `main` before starting.

At the start of any new session, verify the exact branch SHA and read:
- `docs/ai/MASTER_IMPLEMENTATION_PLAN.md`
- `docs/ai/handoffs/CURRENT_HANDOFF.md`
- `PHASE10A.md`
- `PHASE10B.md`
- `PHASE10C.md`
- `PHASE10D.md`
- `TERMINOLOGY.md`

## Phase 10E implementation (delivered, unverified)

Implementation review checkpoint: the `dev/phase-10e` commit named in the implementation report (verify the exact SHA). Started from the contract-freeze commit `98558c506b400d352af8cbff5521114a341f2e57`. Schema / store version: **v23**. No Firebase Rules / authority change. The required local gate results (typecheck, normal tests, emulator rules tests, build, `git diff --check`) are recorded in the implementation report for that exact SHA.

Delivered:
- `src/stores/alignmentResolution.ts` -- pure `planAlignmentTransaction` / `applyAlignmentPlan` (intents `changeActualAlignment` / `correctActualAlignment`; refusal family invalid / phase / notSeated / stale / conflict / mixedCorrection / tooMany; partial-field patches limited to `actualAlignment`, `privateInfo`, `publishedPacket`, `packetEpoch`), committed once by `resolveAlignments`.
- `setActualAlignment` / `setTravelerAlignment` are thin adapters (return the structured result). `setTravelerAlignment` no longer resets `demonInfoComplete` or clears the whole draft (PHASE10E.md 10).
- Phase 10D `setPerception` admits `undisclosed`; `shownAlignmentIntent` helper; projection: Normal / explicit / Not Told for ordinary and Traveler; self decoder renders a shown identity without alignment (never WAITING).
- v22 -> v23 (`migrateEntryV22ToV23`): Traveler `shownAlignment` good/evil -> null, fail-closed stamp; `hasV23Evidence` (undisclosed, alignment `correction` / `resolutionId`) runs before older heuristics; strict v23 Alignment History snapshots in `HistoryRecordSchema`.
- `occupySeat` drops a stale seat `actualAlignment` (every new participation starts unresolved; legacy empty-seat state stays loadable).
- UI: `src/features/players/AlignmentControls.tsx` -- Actual Alignment (one-tap gameplay change, disclosed "Correct the recorded alignment…"), Player-facing alignment (Normal, disclosed Shown Good / Shown Evil / Not told, "View overridden"), ordinary "Player view differs" advisory; used by PlayerDrawer (ordinary) and TravelerArrival (Traveler); Privacy Mode renders none of it.
- Guard: `src/stores/alignmentArchitecture.test.ts`. Tests: `alignmentResolution`, `alignmentPerception`, `alignmentMigration`, `AlignmentControls` suites plus updated version-ladder tests.

Sol pre-Luna adjudication:
1. **REMEDIATED (SOL-10E-R1):** "View overridden" is semantic (`alignmentViewOverridden` / `normalAlignmentOf` in `AlignmentControls.tsx`). Existing Setup explicit Good/Evil equal to Normal must not create routine override noise. Do not change Deal storage or ordinary migration; compute the cue from effective divergence from Normal, with Not told always overridden.
2. **REMEDIATED (SOL-10E-R2):** "Player view differs" may arm only after gameplay `changeActualAlignment`, never after `correctActualAlignment`.
3. **ACCEPTED INTERPRETATION:** before Reveal the separate correction affordance may stay hidden because Setup has no History and a plain change repairs the same Current State.
4. **ACCEPTED INTERPRETATION:** ordinary packet/draft stays untouched by Actual Alignment mutation.
5. The transaction bound remains `MAX_TOTAL_PLAYERS` (one intent per participant).

These are narrow Sol clarifications recorded in `PHASE10E.md` §25; architecture is not reopened.

## Phase 10E Astra adjudication — 2026-10-01

Astra reviewed exact checkpoint `264ab0bc1380452216aaec944bb9e2f5498802cb` and returned REVISE.

Sol accepted five implementation findings for remediation:
- SOL-10E-A1: `setIsTraveler` must be Setup-only, not merely pre-Reveal.
- SOL-10E-A2: a Traveler with an incompatible/non-self Shown Role fails self projection closed / Needs check.
- SOL-10E-A3: Night/Day day-0 is invalid persisted live state; Alignment and Role also refuse if a live Game Moment cannot be formed.
- SOL-10E-A4: the ordinary gameplay disclosure cue must resolve permanently once addressed and never revive because of a correction.
- SOL-10E-A5: strict v23 Alignment History snapshots reject extra raw own keys before generic parsing can erase them.

Sol also froze:
- Traveler -> Traveler Role changes/corrections preserve explicit Alignment perception (`shownAlignment`), including Not Told.
- Setup fresh-assignment operations may canonicalize Actual Alignment; special starting Alignment is applied/re-applied after the final relevant Setup Role refinement. No additional preservation mechanism is added in 10E.

The full adjudication is authoritative in `PHASE10E.md` §26.

Remediation delivered (on top of `3b6fcb90752dc8d591b531d5b954aa0ce193c6e1`; exact checkpoint SHA in the remediation report):
- A1: `setIsTraveler` refuses unless `phase === "setup"` (and before Reveal); the Player Drawer shows the Setup Traveler toggle only in that window.
- A2: `identityState` (projections.ts) treats any Traveler whose Shown Role is not their own Traveler character as unsafe / Needs check.
- A3: `StorytellerGamePersistedSchema` rejects Night/Day with `day < 1`; the Alignment and Role planners refuse a live phase without a live Game Moment before drawing any id.
- A4: `AlignmentControls` models the advisory as one gameplay cue `{ participantId, alignment }`, disarmed when no longer pending and cleared by any accepted correction.
- A5: `HistoryRecordSchema` checks v23 Alignment snapshots' raw own keys before generic parsing (legacy History unchanged).
- Traveler -> Traveler Role change/correction preserves `shownAlignment` (roleResolution.ts); ordinary -> Traveler still starts at Normal.
- Regressions: `src/stores/alignmentAstraRemediation.test.ts`, `src/features/players/alignmentAstraRemediation.test.tsx`.

## Phase 10E closure — 2026-10-01

Final reviewed implementation checkpoint:
`f978c366ab18fffb873b7ea150c1b3ec69e8f71b`

Sol verdict:
**CLOSED — READY FOR INTEGRATION**

Closure evidence:
- Luna targeted verification: PASS.
- Astra targeted closure: PASS — ASTRA-10E-001..005 CLOSED.
- normal tests: 126 files, 3321/3321, 0 skipped.
- Firebase emulator/rules: 201/201, 0 skipped.
- typecheck PASS.
- build PASS.
- `git diff --check` PASS.
- remaining findings/evidence gaps: none.

Schema/store version: **v23**.

## Phase 10E integration — 2026-10-01

Phase 10E is **CLOSED AND INTEGRATED**.

- Final reviewed implementation checkpoint: `f978c366ab18fffb873b7ea150c1b3ec69e8f71b`.
- Docs-only closure/integration checkpoint: `6129c7f4585da0e12aeea3a9a5007c88fb508ad7`.
- `main` fast-forwarded to the closure checkpoint with no merge commit.
- No Firebase Rules change or deployment was required.
- Luna targeted remediation verification: PASS.
- Astra targeted closure: PASS — ASTRA-10E-001..005 CLOSED.
- remaining findings/evidence gaps: none.
- schema/store: v23.

## Phase 10F — frozen contract / implementation start

The independent architecture challenge is complete and Sol has adjudicated it. `PHASE10F.md` is the authoritative implementation contract.

Frozen core:
- one pure ability coordinator composes frozen 10A–10E planners against one evolving working snapshot;
- one accepted resolution commits exactly once (one Undo, one localSeq, one projection cycle);
- mechanical operation order is character semantics, never a generic domain fallback;
- every actor/target workflow binding is ParticipantId-safe and stale-checked;
- deterministic mechanics are automated; player choice, Storyteller choice, discretion, ambiguity and unsupported interactions remain explicit;
- Reminders remain write-only notation for mechanics;
- Effect applicability is derived, never cached into Effect lifecycle state;
- v24 makes Information Delivery composable and able to identify a performed/simulated Role;
- v24 makes player Night progress participant-scoped;
- during Night, public/player-town projection withholds Life State rather than reconstructing a pre-Night truth;
- the Night Order becomes an interactive operating dashboard with inline simple actions and a progressively disclosed workspace for complex/judgment-heavy resolutions;
- full canonical semantic coverage moves to Phase 11 after 10G.

Implementation lineage:
- `727530e9364a0c971326c06ce45855adcf39828b` — create/freeze `PHASE10F.md`;
- `069dd36` / `dc38a6a` / `5ee705f` — pre-handoff pure Information Delivery extraction (Sol-authored);
- `f57ea42` / `36e5290` — roadmap / handoff docs;
- `800eedc` — **review remediation (verdict REVISE)**: the pre-handoff extraction failed the gate -- an unused import broke `tsc -b` (typecheck and build), the 10D Role-seam guard (run by the Role and Alignment guard suites) failed on the moved Actual Role snapshot, and refusal precedence drifted ("Unknown script." before the recipient checks). Fixed, with equivalence / purity / composability / one-commit evidence;
- `edeafc3` (+ `8dc6ebd` build-artifact restore) — Slice 1: v24 strict deliveries (authorized `performedRole`, `resolutionId`), participant-scoped Night progress (`src/stores/nightProgress.ts`), v23 → v24 migration (seat-keyed participant progress dropped, never re-keyed), Night public-Life withholding (projection, wire decoder, Public Display, player town list);
- `0d8714d` — Slice 2: Life `useAbility` / `correctAbilityUsed`; `setAbilityUsed` is an adapter (Night/Day only, records Life History); abilityUsed writer guard;
- `c142fc2` — Slice 3: ability semantics contract (`src/abilities/semantics.ts`), hook/modifier gating (`src/abilities/modifiers.ts`), Rules Query (`src/stores/rulesQuery.ts`), pure coordinator (`src/stores/abilityResolution.ts`), pure `planNightStepStatus`;
- `364d4f2` — Slice 4: one-commit `resolveAbility`;
- `5429e48` — Slices 5–6: interactive Night Order, workspace, Manual path, Grimoire target picker, Privacy Mode;
- `6deda52` — generated coverage manifest (`src/abilities/coverage.ts`) and 10F architecture guards;
- `2b8ad61` — preview label polish;
- `403f641` — guided request without a fingerprint refuses `invalid` (**implementation review checkpoint**);
- docs commit on top — `PHASE10F.md` trailing-double-space hard breaks converted to `\\` hard breaks (identical rendering, no content change) so the range `git diff --check` passes; roadmap / handoff / terminology.

Gate at `403f641` (plus the docs commit on top): see the final implementation report (typecheck, full normal suite, Firebase emulator suite, production build, `git diff --check`).

Behavior changes to note for review:
- `setAbilityUsed` now goes through the Life boundary: refused in Setup / after the game ends, and a live toggle records one Life History record (`correction: true` when clearing).
- During Night, public / player-town views show no Life State for anyone (including earlier deaths); Day restores it.
- v23 → v24 drops seat-keyed participant Night progress (a one-night bookkeeping reset), preserving global and custom steps.

No character-specific mechanics are encoded: `CANONICAL_ABILITY_SEMANTICS` is empty, so every Night row offers "Resolve manually / unmodeled interaction"; guided flows are exercised with rules-neutral fixtures only (`src/test/abilityFixtures.ts`). The official BOTC wiki/site was not reachable from the implementation environment (network policy).

No Firebase Rules / writer-fencing change was made.

### Proof-character rules evidence still required (contract Slice 6)

The official BOTC wiki / site was unreachable from the implementation environment; only the pinned canonical data (ability text, night order, jinxes) was available, and ability text alone is not a ruling. Before any proof-character module is written, these need authoritative answers:

1. **Poisoner** -- exact duration boundary of the poison (through which phase transition); does it end immediately if the Poisoner dies, becomes drunk/poisoned or loses their ability mid-Night/Day (Effect persistence `whileSourceFunctions` vs `independent`); may the Poisoner choose themself or a dead player?
2. **Monk** -- does "safe from the Demon" cover every Demon-caused death that Night (including a Demon's self-kill / star-pass and Demon abilities other than the nightly kill); does it persist if the Monk dies or becomes impaired later that Night; exact expiry boundary?
3. **Imp** -- kill resolution against Safe-from-the-Demon / Cannot-die / generic protection; on self-kill, which Minion becomes the Imp (Storyteller choice among living Minions?) and its interaction with the Scarlet Woman; mechanical order of the Imp's death vs the Minion's Role change; does the new Imp act again that Night; does an impaired Imp's self-kill still pass the Demon?
4. **Fortune Teller** -- the red herring as an authoritative Setup fact (where it lives; may it change); registration of Recluse / Spy / other misregistering characters as Storyteller judgment; what an impaired Fortune Teller may be told; dead-player choices.
5. **Drunk shown as Empath** -- any constraint on the arbitrary information (or purely Storyteller choice)?
6. **Ravenkeeper** -- which Night deaths trigger it (any cause, including Minion abilities / executions at night?); is an impaired Ravenkeeper still woken; ordering when the death happens after the Ravenkeeper's night position.
7. **Slayer** -- does an impaired Slayer use up the ability; may a dead Slayer act; may they target themself; registration of the target as Demon (Recluse) as judgment.
8. **Cult Leader** -- which neighbour's alignment (living neighbours? Storyteller choice when they differ); does the Cult Leader learn the change; Shown Alignment handling.
9. **Pit-Hag** -- legal destinations (not in play only?), alignment of the changed player, the "arbitrary deaths" when a Demon is created (who decides, ordering), does the changed player act with the new ability tonight, ability-use reset.
10. **Al-Hadikhia** -- exact order of the three choices and outcomes, "choose to live" for an already-dead player, and the all-three-live case.
11. **Tinker** -- confirm pure Storyteller discretion with no protection interactions (Monk / Soldier / Cannot-die).
12. **Harlot** -- consent flow, who decides the deaths, simultaneous or ordered deaths, timing.
13. **Toymaker** -- an authoritative home for "the Demon has skipped an attack" history (10G), first-night evil information below 7 players.
14. **Baron** -- confirm Setup-only (no in-game mechanic) for the negative proof.

## Luna rules-neutral review — 2026-10-02

Luna reviewed exact target `b1d6bd7f071c8f5195c5f440abcaa43441446aaf` in a fresh isolated clean worktree and returned **REVISE**. Required gates all passed: typecheck; **3,474/3,474** normal tests across 134 files; **201/201** Firebase emulator tests, 0 skipped; production build; worktree and baseline-range `git diff --check`.

Sol accepted seven targeted findings, frozen in `PHASE10F.md` §22:

- **SOL-10F-L1 HIGH:** jinx activation must use canonical authoritative represented-character state, not script membership alone.
- **SOL-10F-L2 HIGH:** AbilityWorkspace must faithfully render every declared typed input/cardinality, including typed judgments.
- **SOL-10F-L3 HIGH:** add a Storyteller-private Day ability entry point using the same workspace/coordinator.
- **SOL-10F-L4 MEDIUM:** malformed fingerprint → `invalid`; valid-but-changed fingerprint → `stale`.
- **SOL-10F-L5 MEDIUM:** verified information constraints may not silently skip Player-valued information.
- **SOL-10F-L6 MEDIUM:** prose-derived `RoleDef.oncePerGame` may not drive mechanical Night suppression; usage authority is the verified AbilityDescriptor.
- **SOL-10F-L7 MEDIUM:** strengthen Role/Alignment writer guards; Luna mutation proved an ordinary semicolon-terminated Role write escaped the older regex.

Accepted without remediation from this pass: live-only `setAbilityUsed` compatibility; modal Grimoire picker limitation with accessible fallback; Fabled/Loric scope table as non-semantic safety metadata; v24 migration, Night Life withholding, Information Delivery extraction, Rules Query purity and one-commit coordinator.

Production `CANONICAL_ABILITY_SEMANTICS` remains empty.

## SOL-10F-L1…L7 remediation — 2026-10-02

Targeted remediation on top of `32770202c3865cffa1e600e0c28f781f93c6dc6c` (the Luna-remediation handoff). No proof-character mechanic, no 10A–10E contract change, no Firebase Rules change; production `CANONICAL_ABILITY_SEMANTICS` is still empty.

- `b334420b25551d1d4f65ed4a2296602f8a7ebdc4` — **L1:** `representedCanonicalCharacters` (Actual Role of a current occupied participant, dead included, canonical ownership via `isCanonicalRole` on the active registry's definition); a jinx is active only when BOTH endpoints are represented. Script-only / unassigned / Shown Role / empty seat / homebrew-reusing-an-official-id never activate it; Fabled / Lorics still come from `game.fabled` / `game.lorics`.
- `aa0f4ed7a377adc1e5cf1b1d95ddb13a3d4ef3fe` — **L2:** `RequirementInput` renders every declared kind (participant with `count` / `notSelf` / `alive` / `dead` / `distinct`, character, alignment, number, boolean, text) for descriptor inputs AND evaluator-asked typed judgments; no default values; the exact typed payload reaches the evaluator and `resolveAbility`.
- `f4c10d7a90c9953bf285b3829d179a98652bc51f` — **L3:** Storyteller-private Day entry point (`AbilityEntry` in the Player Drawer): offers a guided ability only when a verified descriptor acts in the current phase, otherwise the Manual path; same workspace, same coordinator, same one-commit `resolveAbility`; hidden in Privacy Mode and outside Night/Day.
- `54b0cad64c1f3abd16ee756666d2f96f2171eefb` — **L4/L5:** a malformed fingerprint is `invalid`, a well-formed but changed one is `stale`; information constraints are typed (`InformationConstraintValue`; Player-valued constraints compare stable ParticipantIds with an explicit order rule and exact cardinality); a malformed constraint is `unsupported`, a mismatch `illegal` — never silently skipped.
- `2808f6ed5fd7b8bc9fdf4df327f7bd4da8270b26` — **L6:** prose-derived `RoleDef.oncePerGame` no longer suppresses a Night row; usage authority is the verified `AbilityDescriptor.usage`; guarded (no production `.oncePerGame` mechanical read).
- `f2a1697d70fa225f2cda2073d49c618ff92cc82b`, `e5a9b9d019d469609a3c6246043b18dc5d72bf62` — **L7:** one shared formatting-independent write detector (`src/test/writerGuard.ts`) for the Role, Alignment and abilityUsed guards (catches `{ ...p, actualRole: x };`, `})`, multi-line literals, property / bracket assignment, delete; excludes type members). Newly visible sites are asserted, not merely allowlisted: the Alignment seam's single AlignmentChange log entry; the `setShownAlignment` / `setBehaviorMode` perception specs inside `setPerception(id, { … })`; and the 10F read-only snapshot modules (`abilityResolution.ts` → `captureFingerprint`, `informationDelivery.ts` → `planInformationDelivery`, `nightOrder.ts` → `computeNightOrder`) admitted only as verbatim `field: player.field` copies inside that unit. Planted-mutation evidence (each restored): `actualRole` / `actualAlignment` `};` writers in an allowlisted store unit and in a non-reviewed module, an `actualRole` writer in an allowlisted snapshot module outside its unit, direct and literal `abilityUsed` writers, the coordinator calling `resolveLife`, a Reminder read in the Rules Query, and a Night public `alive` leak — every one fails its guard.

Gate and exact counts: see the remediation report for the final HEAD.

## Next task after L1…L7 (done — Luna re-verified at `180b20e`)

Luna re-verifies the SOL-10F-L1…L7 remediation at the exact `dev/phase-10f` HEAD named in the remediation report (code checkpoint `e5a9b9d019d469609a3c6246043b18dc5d72bf62` plus the docs-only handoff commit). Do not implement proof-character semantics, merge, deploy or close 10F. Authoritative BOTC rules research can proceed in parallel, but Sol does not freeze the proof-character matrix until the rules-neutral foundation passes Luna re-verification.


## Luna remediation re-verification — 2026-10-02

Luna re-verified exact target `180b20e173b5dcccc3a6a1853d37987c6589c4de` and returned **REVISE** on one remaining High finding. The full gate passed: typecheck; **3,498/3,498** normal tests across 137 files; **201/201** Firebase emulator tests, 0 skipped; production build; worktree and baseline-range diff checks.

Closed by Luna: **SOL-10F-L1, L2, L4, L5, L6, L7**.

Still open:

- **SOL-10F-L3-R1 HIGH — invocation eligibility.** The Day entry uses the shared workspace/coordinator, but `triggered` and `passive` timing are currently treated as actionable in either live phase without consulting `AbilityDescriptor.invocation`. A passive descriptor with `invocation:"none"` can therefore be offered and accepted.

Sol froze the narrow correction in `PHASE10F.md` §23: generic Day guided entry requires explicit `day` timing plus `publicClaim`/ `procedure`; ordinary Night cadence requires first/other-Night timing plus `wake`/ `procedure`; triggered/passive are not automatically actionable and remain Manual/reference until an explicit supported invocation path exists; coordinator and UI must share/enforce the same rule.

## SOL-10F-L3-R1 remediation — 2026-10-02

Narrow remediation on top of `6309152625c86e08ef418d916588fd4cacd9d73a`; code checkpoint `93b850d77ea9b8a7adf3ae4db3f4ac7dc7d54a68`. No proof-character mechanic, no Firebase Rules / writer change; production `CANONICAL_ABILITY_SEMANTICS` stays empty; L1, L2, L4–L7 untouched.

- `src/abilities/invocation.ts` — the ONE pure, rules-neutral `invocationEligibility(descriptor, path, moment)` contract: `dayEntry` = Day + explicit `day` timing + `publicClaim` / `procedure`; `nightOrder` = Night + explicit `firstNight` (Night 1) / `otherNight` (later Nights) + `wake` / `procedure`. `triggered` / `passive` timing never yields a generic path (no trigger inferred from timing); invocation `none` is never directly actionable; `setup` stays Setup-owned.
- Guided requests carry a runtime-validated `invocationPath: "nightOrder" | "dayEntry"` (missing / unknown → `invalid`). `planAbilityResolution` replaces `timingAllows` with the shared contract and refuses an ineligible descriptor `notApplicable` without mutation.
- The Day entry (`AbilityEntry`) and the Night Order rows use the same contract through `pathAbility()`; an ineligible descriptor falls back to the Manual path with the reason. The Day entry offers no guided action at Night.
- Regressions: `src/abilities/invocation.test.tsx` (§23 matrix, an exhaustive 360-combination helper = entry point = coordinator agreement check, rendered Day entry and Night Order rows, crafted-request refusals, path validation, Manual path); architecture guard (only `abilities/invocation.ts` interprets descriptor timing / invocation). Planted mutations (coordinator ignoring eligibility, Day entry ignoring it, the old triggered/passive rule, timing-only eligibility, unvalidated path) each fail the guards.

## Immediate next task

Luna narrowly re-verifies SOL-10F-L3-R1 at the exact `dev/phase-10f` HEAD named in the remediation report (code checkpoint `93b850d77ea9b8a7adf3ae4db3f4ac7dc7d54a68` plus the docs-only handoff commit). Production `CANONICAL_ABILITY_SEMANTICS` remains empty. Do not implement proof-character semantics, merge, deploy or close 10F.


## Luna invocation closure / rules-neutral foundation PASS — 2026-10-02

Luna re-verified exact target `aeda04351895175eb78a147fe9c133519fd4f3ba` and returned:

**PASS — SOL-10F-L3-R1 CLOSED; RULES-NEUTRAL FOUNDATION READY FOR SOL CHARACTER-RULE FREEZE**

Gate evidence:

- invocation suite **64/64**;
- targeted regression smoke **295/295** across 12 files;
- full normal suite **3,563/3,563** across 138 files;
- Firebase emulator suite **201/201**, 0 skipped;
- typecheck PASS;
- production build PASS;
- worktree and baseline-range diff checks PASS;
- final detached review worktree clean.

No findings remain in the rules-neutral foundation review. Production `CANONICAL_ABILITY_SEMANTICS` is still empty.

Accepted Sol interpretations retained: Night guided work is owned by Night Order while the Player Drawer keeps the Manual fallback; `nightOrder` path does not require a Night-step fingerprint unless completing a step; late-arriving Traveler first-night exceptions remain Manual/deferred until verified Traveler semantics.

## Immediate next task

Sol researches and freezes the authoritative proof-character rules matrix for Poisoner, Monk, Imp, Fortune Teller, simulated Drunk→Empath, Ravenkeeper, Slayer, Cult Leader, Pit-Hag, Al-Hadikhia, Tinker, Harlot, Toymaker and Baron. Use official BOTC sources for character behavior and distinguish explicit rules from Storyteller judgment. Do not implement production semantics until the rules matrix is frozen.


## Phase 10F proof-character rules freeze — 2026-10-02

Sol completed the authoritative rules research and froze contract Slice 6 in:

`docs/ai/PHASE10F_CHARACTER_RULES_MATRIX.md`

The matrix is grounded in the publisher Blood on the Clocktower Wiki character How-to-Run pages plus the Abilities / States / Glossary rules pages, cross-checked against Silverwick's pinned canonical data revision `f10cd02e3401af227ce406287eaae7bb99a06a42`.

Authorized implementation set:

- Poisoner — guided Effect;
- Monk — guided safe-from-Demon Effect;
- Imp — guided kill/star-pass with narrow Scarlet Woman priority dependency;
- Fortune Teller — guided information + authoritative Red Herring Effect;
- Empath support semantic + simulated Drunk→Empath delivery;
- Ravenkeeper — verified Night death trigger + information;
- Slayer — guided Day public claim / once-per-game;
- Cult Leader — guided nightly Alignment; Day cult vote stays Manual/out of voting scope;
- Pit-Hag — guided non-Demon Role change; Demon creation stays Manual pending 10G arbitrary-death state;
- Al-Hadikhia — ordered three-player Life resolution;
- Tinker — verified Manual;
- Harlot — guided consent/info/might-death;
- Toymaker — verified Manual/10G skip-state dependency;
- Baron — Setup-owned negative proof.

Key architecture decisions are in PHASE10F.md §25 and the matrix.

## Slice 7 — proof-character semantics implemented — 2026-10-03

Implemented in the frozen order on top of `e656642e3c99a09aaba6d0883c07e817af67d043` (see `PHASE10F.md` §26 for the generic seams and the full gate):

- `7a341d9` — Poisoner and Monk;
- `cb94ac8` — Empath (support), Drunk shown as the Empath, Fortune Teller + authoritative Red Herring;
- `40863b9` — Slayer and Cult Leader (nightly portion);
- `167dc1c` — Harlot (owner-authorized `harlot-other-night` Information Action) and Al-Hadikhia; a follow-up commit records the owner-specified final action shape (`chosenPlayer` + `role`, other Nights) and its ownership tests;
- `f256b0b` — Imp star-pass + narrow Scarlet Woman priority;
- `0499583` — Ravenkeeper + explicit verified Night trigger;
- `6c78644` — Pit-Hag (non-Demon branch; Demon creation Manual);
- `1f1765f` — Tinker / Toymaker / Drunk verified-Manual, Baron Setup-owned, coverage manifest;
- `aa14fee` — proof-character architecture guards (code checkpoint);
- docs-only handoff commit on top (also normalizes four pre-existing trailing-whitespace hard breaks in the matrix header so the baseline-range `git diff --check` passes).

Gate at final code checkpoint `d9b927a` (Harlot action `chosenPlayer` + `role`): typecheck PASS; full normal suite 3,751/3,751 across 153 files (0 skipped); Firebase emulator 201/201 (0 skipped); build PASS; diff checks PASS. Earlier gate at `aa14fee`: typecheck PASS; full normal suite 3,745/3,745 across 153 files (0 skipped); Firebase emulator 201/201 (0 skipped); build PASS; diff checks PASS (after the whitespace normalization). Seven planted mutations (Reminder-as-Red-Herring, History-based trigger, generic trigger path, star-pass store call, Reminder-based Toymaker skip, live Baron semantics, prose parsing) were each caught and restored.

Manual / deferred boundaries kept: Cult Leader Day vote; Pit-Hag Demon creation (10G), Traveller transformation, concealed identities; Tinker discretion (Manual path does not check protection — reference text says to); Toymaker skip history (10G); mid-game Fortune Teller without a Red Herring; Baron live ability (none).

## Immediate next task

Luna independently and mechanically verifies Slice 7 at the exact pushed `dev/phase-10f` HEAD named in the implementation report. Do not merge, deploy or close 10F.


## Sol pre-Luna Slice 7 adjudication — 2026-10-03

Sol spot-checked the pushed Slice 7 checkpoint `eb4822e421e4b18a72dbef91adcea0ac8e00204e`. The owner-authorized Harlot Information Action (`chosenPlayer` + `role`) is accepted. Two targeted fidelity defects remain before Luna:

- **SOL-10F-S7-F1 HIGH — Harlot self-target.** Official How-to-Run permits the Harlot to point at any player; the matrix requires one living participant and no `notSelf`. Current semantics incorrectly forbids self.
- **SOL-10F-S7-F2 HIGH — Fortune Teller Red Herring initialization.** Red Herring is established while preparing the first Night and is source/functioning-independent authoritative Storyteller state. Current impaired Night-1 branch skips creation because ordinary non-functioning abilities cannot change Current State. Add the narrow generic independent-storyteller-fact seam frozen in `PHASE10F.md` §27; simulated Drunk-as-Fortune-Teller must not create the fact.

Do not send this checkpoint to Luna yet.

## Immediate next task

Claude Code remediates F1/F2 only, adds the §27 regressions, runs the full gate, pushes one exact clean checkpoint, and stops for Luna. Phase 10F remains open.

## SOL-10F-S7-F1 / F2 remediation — 2026-10-03

F1 (Harlot may choose themself; one death attempt per participant) and F2 (descriptor-declared independent Storyteller facts; the actual Fortune Teller's Red Herring is established on Night 1 even while impaired) are remediated at code checkpoint `53ab172a723d70b2de4220d448ec8da8f79a173a` with a docs-only record on top (`PHASE10F.md` §28). Full gate green; schema/store v24 and Firebase Rules unchanged. Awaiting Sol's decision on the Luna hand-off; 10F is not closed.


## Sol accepts F1/F2 remediation — Luna handoff — 2026-10-03

Sol independently spot-checked exact pushed target `bd9050c97acef292173ef3437b139465f8493f2e` and accepts the §27 fixes for independent review:

- Harlot self-target now matches the frozen/source-backed rule: one living participant, self legal, one death attempt per ParticipantId.
- Fortune Teller Night-1 Red Herring initialization is now an independent Storyteller fact, not a functioning-ability outcome; actual impaired FT establishes it, simulated Drunk-as-FT does not, and the generic non-functioning guard remains narrow.

No additional Sol blocker was found in this targeted pre-Luna spot-check.

## Immediate next task

Luna independently reviews the complete Slice 7 implementation at exact target `bd9050c97acef292173ef3437b139465f8493f2e`, including all proof characters/support semantics, Manual/deferred boundaries, the Harlot Information Action, Red Herring state, Ravenkeeper trigger, Imp star-pass, Toymaker/Tinker/Baron boundaries, architecture mutation guards and the full gate. Phase 10F remains open.

## Luna Slice 7 review — documentation-only revise — 2026-10-03

Luna reviewed exact target d80333000497eea51508fd5cf5ab94bbd3c54a9e. All Slice 7 proof-character semantics and focused foundation checks passed. The sole finding was LUNA-10F-S7-001: PHASE10F.md had been truncated by a docs-only commit and was missing §§24–27.

Sol restored PHASE10F.md by taking the complete §§1–27 contract from 9153b4548f33445cb39b6635f3b8b6971b5efd81 and appending the existing §§28–29 records unchanged. The restored contract now contains §§1–29. No production code, schema/store version, or Firebase Rules changed.

Luna's prior gate: 543/543 focused tests across 27 files; 3,766/3,766 full tests across 153 files; 201/201 emulator tests; typecheck/build/diff checks all passed.

## Immediate next task

Luna performs a narrow documentation-only recheck at the exact current dev/phase-10f HEAD. Verify §§1–29 are present and the repair is documentation-only. If PASS, hand Slice 7 to Astra. Phase 10F remains open.

## Luna documentation recheck — stale current summaries remediated — 2026-10-03

Luna's narrow recheck confirmed that `PHASE10F.md` now contains the complete §§1–29 and that the missing-section defect `LUNA-10F-S7-001` is closed. The repair was documentation-only.

The recheck returned one remaining Medium documentation finding:

- **DOC-10F-RECHECK-001:** the Master Plan and Current Handoff top-level current-state summaries still described Slice 7 as awaiting Luna and named older checkpoints/tasks.

Sol remediated that finding by updating only the current-state summary fields and the newest immediate-next-action guidance. Historical dated review/implementation records are intentionally preserved unchanged.

Current truth after this remediation:

- Slice 7 substantive Luna review: **PASS on code/semantics**;
- `LUNA-10F-S7-001`: **closed**;
- `DOC-10F-RECHECK-001`: **remediated, awaiting narrow Luna confirmation**;
- Phase 10F: **open**;
- next gate after confirmation: **Astra adversarial Slice 7 review**;
- production code remains at code checkpoint `53ab172a723d70b2de4220d448ec8da8f79a173a`;
- schema/store remains v24;
- no Firebase Rules change;
- no merge or deploy.

## Immediate next task

Luna performs one final narrow documentation/current-summary confirmation on the exact current `dev/phase-10f` HEAD. Verify the top-level Master Plan and Current Handoff summaries now match the current state above and that the latest repository changes are documentation-only. On PASS, hand Slice 7 to Astra. Phase 10F remains open.

## Luna final documentation confirmation — PASS / Astra handoff — 2026-10-03

Luna independently rechecked exact target `abef4b6e3fb5d0b1792bf72b283a779fa6d50099` and returned:

**PASS — DOC-10F-RECHECK-001 CLOSED; PHASE 10F SLICE 7 READY FOR ASTRA**

Verified:

- exact branch/HEAD and expected baseline relationship;
- Master Plan current summary;
- Current Handoff current summary;
- historical review records preserved;
- complete `PHASE10F.md` §§1–29;
- documentation-only repair scope;
- both diff-hygiene checks.

No remaining Luna finding exists for Slice 7. The substantive character-semantic review had already passed all character, coverage, architecture/mutation and foundation-regression checks.

## Immediate next task

Astra adversarially reviews the complete Slice 7 implementation. Attack the surviving safety/correctness claims rather than repeating Luna's mechanical acceptance matrix. Focus on reachable state/composition edge cases, participant identity, modifier interaction, Undo/recovery, privacy, unusual schema-valid state and future-primitive safety. Distinguish proven/supported defects from unproven concerns. Hand findings to Sol for adjudication. Phase 10F remains open.

## Astra Slice 7 adversarial review — REVISE / Sol adjudication — 2026-10-03

Astra reviewed exact target `f87ab315a5ccef3819fb1e5126107b0a9ce73e56`. Baseline gate remained green, but Astra reproduced eight defects:

- follow-up answers transferred across target changes;
- inline/Manual PlayerId selections rebound to replacement occupants;
- unverified modifiers suppressed verified hooks;
- Pit-Hag creation missed a jinx activated by the created character;
- known source death was weakened to unknown by functioning uncertainty;
- Al-Hadikhia asked later players before settling earlier protection judgments;
- ParticipantId prefix matching cleared another participant's Night progress;
- malformed evaluator-follow-up Boolean payloads were consumed mechanically.

Sol accepted all eight as §31 A1…A8.

Sol also resolved two Astra design questions into remediation requirements:

- **A9:** Ravenkeeper trigger evidence must prove the participant was Ravenkeeper at the triggering death; add an optional Actual Role snapshot to new unreleased-v24 Life Events, with absent legacy evidence treated as unknown.
- **A10:** a verified Night trigger is consumed by exact LifeEvent identity in the same resolution; callers cannot opt out with `completeStep:false`. Distinct qualifying deaths remain distinct triggers.

Not promoted: multiple Scarlet Women (Storyteller choice remains fail-safe) and departed sourced-Effect origin (remains unknown, not inferred dead).

## Immediate next task

Claude Code remediates SOL-10F-A1…A10 exactly as frozen in `PHASE10F.md` §31, adds regressions for Astra's reproductions and A9/A10, runs the full gate and returns one exact clean checkpoint to Luna. Do not merge, deploy or close 10F.

## SOL-10F-A1…A10 remediation — 2026-10-03

All ten §31 findings are remediated at code checkpoint `9b6a25bdd134f7d60fb8366c8f781252b2f4f3a6` with a docs-only record on top (`PHASE10F.md` §32). Full gate green; schema/store v24 (optional additive `actualRoleAtEvent`) and Firebase Rules unchanged. Next: Luna targeted mechanical verification of A1…A10 (not Astra directly). 10F is not closed; nothing merged or deployed.

## Sol accepts A1…A10 remediation for Luna — 2026-10-03

Claude Code remediated all §31 findings at code checkpoint `9b6a25bdd134f7d60fb8366c8f781252b2f4f3a6`; the reported gate is green (3,827/3,827 normal tests, 201/201 emulator tests, typecheck/build/diff checks PASS).

Sol independently spot-checked the key authority seams and accepts the checkpoint for Luna targeted verification.

A docs-only packaging regression truncated `PHASE10F.md` to §32 only. Sol restored the exact full §§1–31 contract from `a5df7674067344900a57c508ecbfde0fb261ba0c`, preserved §32 unchanged, and added §33. No production code changed in this repair.

## Immediate next task

Luna targets SOL-10F-A1…A10 and the restored documentation at the exact current `dev/phase-10f` HEAD. If PASS, send the same implementation back to Astra for adversarial re-verification. Phase 10F remains open.

## Luna A1…A10 targeted verification — PASS / Astra re-review handoff — 2026-10-03

Luna independently reviewed exact target `ce8b11df9b992023398bbdad7c0a2ee7ec0bc59c` and returned:

**PASS — SOL-10F-A1…A10 CLOSED; PHASE 10F SLICE 7 READY FOR ASTRA RE-VERIFICATION**

Independent evidence included 577/577 targeted remediation/proof/foundation tests, 3,827/3,827 full normal tests, 201/201 emulator tests, typecheck/build/diff checks PASS, complete §§1–33 documentation, and no remaining finding.

## Immediate next task

Astra adversarially re-verifies the same remediated production checkpoint and the exact current branch target, focusing on bypasses/regressions around A1…A10 and cross-seam composition. Phase 10F remains open.

## Astra A1…A10 adversarial re-verification — REVISE / Sol B1…B6 adjudication — 2026-10-03

Astra re-verified exact target `cf980bf1d6a240dfb49dc1c100151c546a84c03f`. The original A1…A10 counterexamples remained closed and the baseline gate stayed green, but Astra established six additional defects:

- incomplete multi-slot participant UI binds earlier slots only when the whole answer completes;
- Al-Hadikhia can reuse an earlier protection judgment after relevant evolving state changes;
- inherited/prototype judgments can be consumed even though validation inspects only own entries;
- final-set prospective-jinx comparison misses transient creation and removal/recreation;
- raw ParticipantId + RoleId Night-progress composites can collide;
- `encodeURIComponent` leaves dotted LifeEvent ids Firebase-invalid in trigger keys.

Sol accepts these as `SOL-10F-B1…B6` in `PHASE10F.md` §35.

Not promoted: ordinary Role-away-and-back same-Night replay policy and multiple null/unknown trigger occurrences.

## Immediate next task

Claude Code remediates B1…B6 exactly as frozen in §35, adds direct Astra counterexample regressions, preserves A1…A10, runs the full gate and returns one exact clean checkpoint to Luna. Phase 10F remains open.

## SOL-10F-B1…B6 remediation — 2026-10-03

All six §35 findings are remediated at code checkpoint `b9a7c58cca86a5e0b7b54ccdd1957aef90c866f2` with a docs-only record on top (`PHASE10F.md` §36): per-slot ParticipantBinding capture with a visible stale state (B1); attempt-scoped Al-Hadikhia protection judgments (B2); canonical own-property answer maps (B3); ordered prospective-jinx simulation (B4); one shared collision-free, Firebase-key-safe Night-progress component encoding (B5/B6). Gate: typecheck PASS; 3,897/3,897 normal tests across 158 files; 201/201 emulator tests, 0 skipped; build and both `git diff --check` PASS; installed-SDK key proof PASS. Store stays unreleased v24 (final key encoding, no migration); Firebase Rules unchanged. A1…A10 closures preserved (the one A6 test that asserted reuse of an initial protection judgment in the final sequence now asserts the B2 contract).

## Immediate next task

Luna targets SOL-10F-B1…B6 (and A1…A10 preservation) at the exact current `dev/phase-10f` HEAD. Do not send directly to Astra. If Luna passes, Astra performs the closure re-verification. Phase 10F remains open; nothing merged or deployed.

## Sol accepts B1…B6 remediation for Luna — 2026-10-03

Claude Code remediated all §35 findings at code checkpoint `b9a7c58cca86a5e0b7b54ccdd1957aef90c866f2`; §36 records the implementation and green gate.

Sol independently spot-checked the six repaired authority seams and accepts the code checkpoint for Luna targeted verification. The complete contract remains intact; no production code changed after the code checkpoint.

## Immediate next task

Luna independently verifies B1…B6, A1…A10 preservation, proof-character/foundation regressions, Firebase-safe Night-progress encoding and documentation integrity at the exact current `dev/phase-10f` HEAD. If PASS, Astra performs the closure adversarial re-verification. Phase 10F remains open.

## Luna B1…B6 targeted verification — PASS / Astra closure handoff — 2026-10-03

Luna independently reviewed exact target `ace4382963ac3eeec6209dac696ea3b415c07535` and returned:

**PASS — SOL-10F-B1…B6 CLOSED; PHASE 10F SLICE 7 READY FOR ASTRA CLOSURE RE-VERIFICATION**

Independent evidence included 119/119 targeted B/A remediation tests, 3,897/3,897 full normal tests, 201/201 emulator tests, 19/19 Firebase SDK key-compatibility tests, typecheck/build/diff checks PASS, A1…A10 preservation and complete §§1–37 documentation.

## Immediate next task

Astra performs the closure adversarial re-verification of the remediated Slice 7 implementation, focusing on bypasses/regressions around B1…B6 and cross-seam composition with A1…A10. Phase 10F remains open.

## Astra Slice 7 closure re-verification — REVISE / Sol C1…C3 adjudication — 2026-10-03

Astra closure-reverified exact target `1bda40ced3d31cfa2993c4129a2c02c1b1ba97cb`. All original A1…A10 and B1…B6 permanent counterexamples remained closed and the baseline gate passed, but Astra established three additional defects:

- nested answer objects remain caller-owned after outer-map canonicalization, allowing getter/Proxy values to change after validation;
- Al-Hadikhia protection attempt ids do not include authoritative protection dependencies outside the selected/procedure prefix;
- long schema-valid identifiers can still expand an encoded Night-progress path beyond Firebase's 768-byte destination-relative limit.

Sol accepts these as `SOL-10F-C1…C3` in `PHASE10F.md` §39.

The synthetic guided Role-correction concern is not promoted; no shipped proof-character evaluator emits correction intents.

## Immediate next task

Claude Code remediates C1…C3 exactly as frozen in §39, preserves all prior closures, runs the full gate and returns one exact clean checkpoint to Luna. After Luna PASS, Astra performs a narrow C1…C3 closure recheck. Phase 10F remains open.

## SOL-10F-C1…C3 remediation — 2026-10-03

All three §39 findings are remediated at code checkpoint `c3ae6910ba6752bac62162a6f67f81076c598502` with a docs-only record on top (`PHASE10F.md` §40): one typed deep copier over the `AbilityInputValue` union whose canonical values are frozen primitives / arrays / bindings read through property descriptors only, so accessor-backed nested fields and throwing Proxy traps are `invalid` and no caller object is read after canonicalization (C1); `RulesQuery.protectionDependencyStamp` — an exact snapshot of every occupied participant's identity, alive state as seen by the query (`assumingAlive` overlays included), Actual Role and Effect records — bound into every UNKNOWN protection judgment id, scoped and unscoped, with Harlot's order probe comparing protection answers directly (C2); the store's `resolveAbility` runs the existing `validateFirebaseWritableValue` against the live lobby's Storyteller destination, or the canonical maximum room-code shape (`src/firebase/roomCode.ts`) before a room exists, and refuses an unwritable plan as `invalidComposition` before `set()` (C3). Gate: typecheck PASS; C1…C3 46/46; B1…B6 70/70; A1…A10 61/61; 3,943/3,943 normal tests across 160 files; 201/201 emulator tests, 0 skipped; build and both `git diff --check` PASS; installed-SDK boundary proof PASS. Store stays unreleased v24; Firebase Rules unchanged; no new character-rule work.

## Immediate next task

Luna independently verifies SOL-10F-C1…C3, A1…A10 / B1…B6 preservation, the full gate and §§1–40 documentation integrity at the exact current `dev/phase-10f` HEAD. Do not send directly to Astra. After Luna PASS, Astra performs a narrow C1…C3 closure recheck. Phase 10F remains open; nothing merged or deployed.

## Luna C1…C3 targeted verification — PASS / Astra final closure handoff — 2026-10-03

Luna independently reviewed exact target `87bfa2c781fb0b46651a1f7f060732846bd2c8ed` and returned:

**PASS — SOL-10F-C1…C3 CLOSED; PHASE 10F SLICE 7 READY FOR ASTRA FINAL CLOSURE RECHECK**

The final gate is one narrow Astra C1…C3 closure recheck. On PASS, hand Slice 7 to Sol for closure adjudication. Phase 10F remains open.

## Astra final C1…C3 recheck — REVISE / Sol D1-D2 adjudication — 2026-10-03

Astra rechecked exact target `7173499e8a8c495393f00f82706fbd14f7cbfb12`. The original C1/C2/C3 reproductions are blocked and prior A/B closures remain intact, but Astra established two residual defects:

- the shared Firebase compatibility helper omits the installed SDK's 10 MiB single-string-leaf size ceiling, allowing an ability result to commit locally and then fail SDK validation;
- the protection-dependency stamp includes `sourceParticipant.nameAtTime`, so a display-only Effect source snapshot refresh unnecessarily invalidates an otherwise identical protection judgment.

Sol accepts these as `SOL-10F-D1/D2` in `PHASE10F.md` §42. A stale current roadmap status is also corrected; historical records remain unchanged.

## Immediate next task

Claude Code remediates D1/D2 exactly as frozen in §42, preserves A/B/C closures, runs the full gate and returns one exact clean checkpoint to Luna for narrow D1/D2 verification. After Luna PASS, Astra performs one narrow D1/D2 closure recheck. Phase 10F remains open.

## SOL-10F-D1/D2 remediation — 2026-10-03

Both §42 findings are remediated at code checkpoint `a0968d0ff6149b7f16eb9fabb7e1eb8dda32ea0c` with a docs-only record on top (`PHASE10F.md` §43). D1: `validateFirebaseWritableValue` mirrors the installed SDK's `MAX_LEAF_SIZE_` (10,485,760 bytes, counted with the existing `firebaseStringLength`) for every string leaf, so the unchanged C3 preflight in `resolveAbility` refuses an oversized Manual text delivery or Effect field as `invalidComposition` before `set()`. D2: the protection-dependency stamp carries only an Effect source ParticipantRef's mechanical identity (kind, PlayerId, ParticipantId), never `nameAtTime`; the stored ref is not rewritten. Gate: typecheck PASS; D1/D2 17/17; C1…C3 46/46; B1…B6 70/70; A1…A10 61/61; 3,960/3,960 normal tests across 162 files; 201/201 emulator tests, 0 skipped; build and both `git diff --check` PASS; installed-SDK boundary proof PASS. Store stays unreleased v24; Firebase Rules unchanged.

Residual observation for Sol (not in §42 scope, not remediated; see §43): the writer's `lobbies/{code}/checkpoint` leaf is `JSON.stringify({ game, roster })`, so a game whose individual strings all pass D1 can still exceed 10 MiB in that single leaf and make the writer's whole update fail (reproduced with two 6 MB Manual deliveries).

## Immediate next task

Luna performs the narrow D1/D2 verification at the exact current `dev/phase-10f` HEAD. Do not send directly to Astra. After Luna PASS, Astra performs one narrow D1/D2 closure recheck; then Sol closure adjudication. Phase 10F remains open; nothing merged or deployed.

## Sol accepts derived checkpoint persistence gap as E1 — 2026-10-03

D1/D2 are implemented and their full gate is green. The additional checkpoint observation in §43 is independently accepted as `SOL-10F-E1` in `PHASE10F.md` §44 because it breaks the production persistence guarantee C3 was intended to establish: `resolveAbility` may commit a game whose structured Storyteller value is Firebase-compatible while the production writer's required derived checkpoint string is not.

Do not send the current D1/D2 checkpoint to Luna yet.

## Immediate next task

Claude Code remediates E1 only: shared exact checkpoint serialization, conservative proven roster envelope for the pre-commit store proof, and exact writer-side defense-in-depth validation. Preserve D1/D2 and all earlier closures. After the full gate, Luna verifies D1/D2/E1 together, then Astra performs one narrow closure recheck. Phase 10F remains open.

## SOL-10F-E1 remediation — 2026-10-03

The §44 finding is remediated at code checkpoint `c6a2938e4e3c5ef3b17013c833cd335fe623b6f8` with a docs-only record on top (`PHASE10F.md` §45). One pure shared serializer, `serializeCheckpoint` (`src/firebase/checkpoint.ts`), is the exact `JSON.stringify({ game, roster })` the writer stores. `writeProjections` validates that exact string — real roster, real `lobbies/{code}/checkpoint` destination — with the existing `validateFirebaseWritableValue` before `backend.update`, and throws `LifecycleError("invalid")` without projecting anything when it cannot be written. `resolveAbility` additionally proves, before its single `set()`, that the planned game's checkpoint fits with the conservative supported-roster envelope: every PlayerId record of the planned and current games bound to a distinct worst-case UID of `MAX_AUTH_UID_LENGTH` (128, Firebase Authentication's own limit, `src/firebase/authUid.ts`) characters at six serialized bytes each, with the game's `code` / `storytellerUid` at their supported maxima; otherwise `invalidComposition` and nothing is committed. Checkpoint format, Firebase Rules and recovery contract unchanged; store stays unreleased v24.

Gate: typecheck PASS; E1 17/17; D1/D2 17/17; C1…C3 46/46; B1…B6 70/70; A1…A10 61/61; Firebase SDK compatibility 385/385; 3,977/3,977 normal tests across 163 files; 201/201 emulator tests, 0 skipped; build and both `git diff --check` PASS. The two-6-MB-delivery reproduction failed before the fix (both committed; the installed SDK rejected the 12,004,275-byte checkpoint) and is refused atomically after it; the installed SDK agrees at the exact 10,485,760-byte checkpoint boundary.

## Immediate next task

Luna performs one narrow combined D1/D2/E1 mechanical verification at the exact current `dev/phase-10f` HEAD (D1/D2 code `a0968d0ff6149b7f16eb9fabb7e1eb8dda32ea0c`, E1 code `c6a2938e4e3c5ef3b17013c833cd335fe623b6f8`, §§1–45). Do not send directly to Astra. After Luna PASS, Astra performs one narrow D1/D2/E1 final closure recheck; then Sol closure adjudication. Phase 10F remains open; nothing merged or deployed.

## Luna D1/D2/E1 verification — production behavior PASS, test harness REVISE — 2026-10-03

Luna independently verified exact target `3d51f061ca6ed1ab090082e96128057aea277430`. D1, D2 and E1 behavioral checks passed. The only red gate is a Windows-only path-separator assertion in the E1 static single-serializer source scan.

Sol records this as `LUNA-10F-E1-TEST-01` in `PHASE10F.md` §47. The correction is test-only and must preserve the guard's exact meaning.

## Immediate next task

Luna confirms the exact clean checkpoint after the test-only path-normalization correction. On Luna PASS, Astra performs the final narrow D1/D2/E1 closure recheck. Phase 10F remains open; nothing merged or deployed.

## Phase 10F closure — Sol adjudication — 2026-10-03

**CLOSED — READY FOR INTEGRATION**

Astra's final narrow D1/D2/E1 review of exact target `a2d6d1b99242317269bf86f54e6d234e0644df33` returned PASS with no established in-scope defect. Sol independently verified the reviewed target and records closure in `PHASE10F.md` §49.

Final production checkpoint: `c6a2938e4e3c5ef3b17013c833cd335fe623b6f8`.

Final reviewed target: `a2d6d1b99242317269bf86f54e6d234e0644df33`.

Deferred post-10F hardening remains recorded: generalize the E1 checkpoint-envelope precommit guard from the ability command to older Storyteller mutators that can grow persisted state. This does not reopen Phase 10F.

## Immediate next task

Integrate the closed Phase 10F branch into `main`, verify the resulting ancestry/diff, record the integration checkpoint, then create `dev/phase-10g` from that exact integrated `main`.

## Phase 10F integration — complete — 2026-10-03

Phase 10F is **CLOSED AND INTEGRATED**.

- pre-integration `main`: `2252c5e76284fcd12d0e4d5debdfc34f66f86a17`
- fast-forward integration checkpoint: `6f51f8acb78a71f73ee704ffced636f6b4ea0300`
- final reviewed target in lineage: `a2d6d1b99242317269bf86f54e6d234e0644df33`
- final production code checkpoint in lineage: `c6a2938e4e3c5ef3b17013c833cd335fe623b6f8`
- Firebase Rules: unchanged in 10F
- merge commit: none
- this integration record: documentation only

Deferred store-wide checkpoint-preflight hardening remains recorded for later work and does not reopen 10F.

## Immediate next task

Create `dev/phase-10g` from the exact final integrated `main`. Do not code 10G yet. First perform the architecture challenge and freeze the Phase 10G implementation contract.

## Phase 10G — implementation checkpoint — 2026-10-04

Contract: `PHASE10G.md` §§1–32 (Sol contract frozen 2026-10-03, recorded verbatim). Implementation record: §33. Gate: §34.

- branch: `dev/phase-10g`, started from `52e685b16e76df15154512a52a34831a6aeba399` (identical to `main`, 0 ahead / 0 behind)
- slices: `02f70ce` (Rule Facts, v25, migration) → `9645add` (Pit-Hag / arbitrary-death gate / Toymaker) → `3c2c7fc` (Manual Delivery, Activity) → `ab169ce` (Dawn Review) → `9f27622` (Grimoire markers, Rule-Fact strip) → `bb3c28f` (Finish Game, ended review, text caps) → `cf5efc5` (phone-width Grimoire target picking, a Section 24 finding that predates 10G)
- schema/store: v24 → v25 (per-entry migration of Current State, Undo snapshots and recovered checkpoint games)
- Firebase Rules: unchanged; no stop condition arose
- deferred hardening (recorded, not reopened): store-wide E1 precommit generalization; localStorage quota transaction/recovery (Opus-reproduced quota failure recorded as evidence); dynamic Undo trimming; persistence-health monitoring; broader final-result/winner model

## Immediate next task

Luna mechanical verification of the exact `dev/phase-10g` HEAD against `PHASE10G.md`. Then Astra adversarial review, Sol adjudication, closure and integration. Nothing merged or deployed.

## Phase 10G — Astra remediation implemented — 2026-10-04

Sol accepted Astra's four findings on `681775d`: ASTRA-10G-001 (High, Go Live could attach a lobby after Finish game), ASTRA-10G-002 (High, the waiting queue could mutate an ended game), ASTRA-10G-003 (Medium, explicit v25 data could omit `gameRuleFacts`) and ASTRA-10G-004 (Medium, registered Rule Fact lifetimes not validated on recovery), plus a test-strength gap (hypothetical Rules Query overlays). The bounded remediation is `b7b7780` (003/004) → `b4b0100` (test gap, test-only) → `bd3b5c8` (001) → `3fc3891` (002), with this docs-only record on top. No schema bump, no Firebase Rules change, no architecture change. Record and gate: `PHASE10G.md` §35.

## Immediate next task

Luna targeted verification of the exact `dev/phase-10g` HEAD against `PHASE10G.md` §35. Phase 10G is not closed; nothing merged or deployed.

## Phase 10G — final Astra cleanup-failure remediation implemented — 2026-10-04

Sol accepted ASTRA-10G-R1-001 (Medium): a failed cleanup of a superseded Go Live lobby was reported only in GameScreen's own state and vanished after navigation. Remediation `7add7c6`: the failure is recorded in a dedicated, never-persisted runtime field (`useSessionRuntime.unattachedCleanupFailures`) and shown by the App shell on every Storyteller view until dismissed. The superseded lobby is still never attached and no writer starts. Record and gate: `PHASE10G.md` §36.

## Immediate next task

Luna targeted R1-001 verification of the exact `dev/phase-10g` HEAD. Phase 10G is not closed; nothing merged or deployed.

## Phase 10G — CLOSED AND INTEGRATED — 2026-10-04

Sol final adjudication: APPROVE — PHASE 10G CLOSED AND INTEGRATED. `main` was fast-forwarded from `52e685b16e76df15154512a52a34831a6aeba399` to the reviewed branch head `2aabccbb925183c2359bef5d48a2ee5cca2dfd03` (final production `7add7c661e43349634e0b6717d7c05ee18a31957`), with no merge commit. One docs-only closure commit sits directly on top. Record: `PHASE10G.md` §37. Phase 10 is complete.

## Immediate next task

Phase 10H design discovery and contract preparation on `dev/phase-10h-ui`. Do not begin broad UI implementation until `PHASE10H.md` is frozen with the visual north star, scope boundaries, representative states, responsive/accessibility obligations and review evidence. Phase 11 canonical character coverage follows 10H.

## Phase 10H — CLOSED — READY FOR RULES-FIRST INTEGRATION — 2026-10-06 (initial record at R2; superseded below)

Sol status decision: Phase 10H software implementation and review are **COMPLETE**. Status: **CLOSED — READY FOR RULES-FIRST INTEGRATION**. This is not yet CLOSED AND INTEGRATED, because production RTDB Rules deployment and `main` integration have not occurred. Record: `PHASE10H.md` §0 and §§13–20.

- start: `e0ba539ae448eb494ca5739564a39c49d2e59467`; branch: `dev/phase-10h-ui`
- lineage: initial implementation `6f312591b495e53ff888384f0d733116209c6959` → Astra remediation R1 `f2abdf832a894cc8751212284c2e1e11da1eee11` → Astra remediation R2 / final reviewed implementation `668dc3dff4930d42e79e2fcc52b0877812f2abee`
- Luna final targeted verification PASS; Astra final targeted closure PASS; ASTRA-10H-001…009 CLOSED
- full suite 4346/4346 across 188 files; typecheck, production build and final targeted diff check PASS; final reviewed worktree clean
- Rules emulator 228/228, zero skipped, at the last Rules-affecting checkpoint (not rerun for R2, which changed no Firebase/Rules production source)
- store/schema v26; new RTDB Rules paths `revealAcks/{uid}` and `results/{uid}`
- AC-064 and AC-066 WAIVED FOR PHASE CLOSURE — not passed
- this record is documentation only: no production source, tests, packages, Firebase Rules/config, vendored tooling, design assets or generated files changed; nothing merged or deployed

## Immediate next task

Production RTDB Rules deploy from the Phase 10H closure checkpoint, then `npm run rules:verify` confirming the deployed Rules equal `src/firebase/rules.json`. Only after both succeed, integrate the closure checkpoint into `main` and verify the integration, then record Phase 10H as CLOSED AND INTEGRATED. `main` stays at `e0ba539ae448eb494ca5739564a39c49d2e59467` until then. Phase 11 does not begin before the 10H integration completes.

## Phase 10H — post-closure review R3–R3.2 / final reconciliation — 2026-10-06 (pre-integration; superseded by the integration record below)

The initial closure record above named R2 `668dc3dff4930d42e79e2fcc52b0877812f2abee` as the final reviewed implementation. That is superseded. Opening PR #1 triggered an additional independent Codex review after that record. Its accepted findings caused a narrow software-review reopening (terminal lifecycle and game-scoped UI state), not a 10H design reopening.

- R3 post-closure PR review remediation `938e10d55b6363dcb7e2109e3eba2799e6a1b7a0` → R3.1 lifecycle-fence remediation `05c4fd51d0a592ca480bde36c74cced306a6fdee` → R3.2 irreversible terminal-boundary remediation `9263fc79ed4ce20b9eee85a616038266cbb3ae58` (**final reviewed implementation**)
- PR-10H-001, PR-10H-002, PR-10H-003, PR-10H-004, R3-ADJ-001 and R3-CLOSURE-001: all CLOSED. ASTRA-10H-001…009 remain CLOSED.
- Luna final R3.2 targeted verification PASS (required coverage complete); Astra final R3-CLOSURE-001 re-closure PASS (required coverage complete; no new findings)
- normal suite 4392/4392 across 192 files; Rules emulator 240/240, 0 skipped; typecheck, production build and diff check PASS; final review worktrees clean
- `src/firebase/rules.json` unchanged by R3–R3.2 (SHA-256 `2ec0aa3795f6a82148273d8cbcd41fb3a6ab56ec37e55d8bca9900bfb454d92e`); production Rules still not deployed
- AC-064 and AC-066 remain WAIVED FOR PHASE CLOSURE — not passed; no physical-device evidence performed
- status unchanged: CLOSED — READY FOR RULES-FIRST INTEGRATION; `main` still `e0ba539ae448eb494ca5739564a39c49d2e59467`
- this reconciliation is documentation only; nothing merged or deployed

## Immediate next task

Production RTDB Rules deploy from the final Phase 10H closure checkpoint (the post-R3 docs reconciliation on top of `9263fc79`), then `npm run rules:verify` confirming the deployed Rules exactly equal `src/firebase/rules.json`. Only after both succeed, integrate that checkpoint into `main` and verify the integration, then record Phase 10H as CLOSED AND INTEGRATED. `main` stays at `e0ba539ae448eb494ca5739564a39c49d2e59467` until then. Phase 11 does not begin before the 10H integration completes.

## Phase 10H — CLOSED AND INTEGRATED — 2026-10-06 (UTC)

Rules first, then client:
- Production RTDB Rules were deployed (SUCCESS) and verified (SUCCESS) **before** `main` moved: project `mobile-botc`, instance `mobile-botc-default-rtdb`, Rules SHA-256 `2ec0aa3795f6a82148273d8cbcd41fb3a6ab56ec37e55d8bca9900bfb454d92e`.
- The verifier reported: "Deployed Realtime Database rules for project \"mobile-botc\" match src/firebase/rules.json."
- Deploy and verify were owner-run and owner-reported.

Integration:
- Only after verification, `main` was fast-forwarded `e0ba539ae448eb494ca5739564a39c49d2e59467` → `2007f8ca058f472c961b4594e15960acdc4d50e9` (24 ahead / 0 behind, no merge commit).
- After the push, `origin/main` = `origin/dev/phase-10h-ui` = `2007f8c`.
- This docs-only closure commit sits directly on top.

Final state:
- Final reviewed implementation: `9263fc79ed4ce20b9eee85a616038266cbb3ae58`. Luna PASS; Astra PASS; 4392/4392 across 192 files; Rules emulator 240/240, zero skipped; typecheck and build PASS; no remaining software findings.
- AC-064 and AC-066: WAIVED, not passed.
- The production client deployment from `main` was not independently observed by the integration session.

**Phase 10H: CLOSED AND INTEGRATED. Phase 11: unblocked.**

## Immediate next task

Phase 11 — canonical character coverage. Create its branch from the exact final `main` carrying this Phase 10H closure record, verifying the exact SHA. Then perform the architecture/scope challenge and have Sol freeze the Phase 11 implementation contract before any implementation.
