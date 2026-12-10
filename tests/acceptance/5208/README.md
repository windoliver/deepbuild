# Acceptance tests for #5208: a refusal reads in the hub's own words everywhere

Written first and blind, at the base `e612e94c4` (main, Merge pull request #5210), from issue #5208 (its problem, Scope, two
criteria and Proof) and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5208 (no comments). `node scripts/design-section.mjs --issue 5208` links no section; the epic #1453's sections were
  not needed for a refusal's words beyond what the base code says.
- At the base: `packages/hub/src/wire.ts` (`refusal`, `refusedLine`: a refusal is `{code, retryable, remediation, path,
  actual, evidence}` and no `message`), `crates/deep-app/src/hub.rs` (`why` reads `message`, else `plain.hub_refused`),
  `crates/deep-app/src/card/hand_on.rs` and `card/refusal.rs` (the hand-on reads `message`, else `card.not_sent`),
  `crates/deep-app/src/words.rs` (the box on a session's page sends `session.note`, a refusal read through `hub::why` as
  `words.not_steered`), `crates/deep-app/src/question/hand_on.rs`, `card.rs`, `answer.rs`, `actions.rs`, `plain.rs`,
  `copy/en.json`; `crates/deep-replica/src/drive/hubcopy.rs` and `drive/core.rs` (every refusal written with `message`;
  `hub` state `refusing` refuses `session.note`), `drive/mod.rs`; `packages/hub/src/answer-delivery.ts` (`note`),
  `human-answers.ts` (`hand`, `askCard`), `trusted-actions.ts`, `people.ts`, `paths.ts`; `packages/asks/src/routes.ts`
  (`handTargets`, `handRefusal`) and `index.ts` (`handOn`).
- The suites `1806` (its `helpers.ts` and `probe.swift` are imported as they are: worlds, builds, the real app's driver,
  the replica's driver), `16`, `1461`, `1462`, `1462-redraft-ac2`, `3407` and `4438`.

## How to run

With Node 24.22 and cargo 1.99.1 first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS,
in a logged-in, unlocked session whose test runner has Accessibility:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5208 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5208/tsconfig.json
```

- **Builds.** `../1806/helpers.ts` builds, under one `scripts/throttle.mjs build --wait 240` grant with
  `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, `deep-hook`, `deep-drive --features env-plants,deep-app/test-confirm`
  and `deep-app --features env-plants,test-confirm,test-secrets`, the last two copied out to
  `$TMPDIR/da1806-bin-<uid>-<8 hex of the checkout's path>/`, when any is older than a Rust source. `CARGO_TARGET_DIR` is
  honored.
- **Folders and processes.** Every HOME is a temp folder under `/tmp`; nothing touches the real `~/.deepbuild`. Only what
  a test started is stopped, by PID. No network, no model. The real window is read and pressed through the Accessibility
  API by `../1806/probe.swift`; keys are posted to the app's PID alone.
- Vitest writes `tests/acceptance/5208/node_modules/.vite/` under `--root`; delete it before committing.

## The surfaces

**A view's call: the box's note.** On a session's page the box sends your words to the session as `session.note`
(`words.rs`, read through `hub::why`). The world is #1806's: one session seeded into the record with the hub stopped, so it
has never reached the hub, and the real hub refuses the note with the remediation `No session <id> has reached the hub;
send the note to one deep status lists.` (`answer-delivery.ts`). The real app opens `session/<id>` (`deep open`), takes ⌘N
("Write in the box"), the words typed and Return.

**A card's hand-on.** One choice ask on a project shared with `bob`: the session and the ask are seeded with the project ID
of `github.com/acme/shop` (`paths.ts` `projectIdOf`), the fixture's folder has that origin, and bob is added with
`person.add`. The ask's card then offers `card-hand-on:0` ("Hand on to bob"). The why is written in the box (⌘N, typed),
bob is revoked (`person.revoke`), and `card-hand-on:0` is pressed (the OS confirms you through the `test-confirm` file).
The real hub refuses `ask.hand_on` with the remediation `bob isn't on ask:<id>'s project, whose people are you` and records
no `ask.handed`.

**The generic line** is either base fallback, read from `crates/deep-app/copy/en.json`: `plain.hub_refused` ("the hub
turned it down. …") and `card.not_sent` ("… DeepBuild isn't reachable. …"). A shown text containing either fails.

**The replica.** `deep-drive` launched on a copy of the note world's record (`launch.from: "fixture"`), its hub copy set
`refusing` (`{call: "hub", hub: {state: "refusing"}}`), the same session's page opened, `box-draft` pressed, the words typed
and Return. Its `see` reply's `hub` list gives the `session.note` call and its `error`, the words the app read from the
hub copy's refusal (`deep_app::hub::why`).

## The plant, and what the implementer must add

| Plant | Criterion | The wrong program | Must fail naming |
|---|---|---|---|
| `refusal-reads-message` | AC1, AC2 | the app reads a refusal's words from `message`, as the base does, in `hub::why` and in the card's hand-on | the call (`session.note`, `ask.hand_on`) |

Selected by `DEEP_HUB_PLANT=refusal-reads-message` and read through `deep_app::plain::planted` in the `env-plants` builds
above. It doesn't exist on the base, which is that program already; a plant test first holds the clean run to the same
judge. The implementer adds:

1. The app reads a refusal's words from `remediation` in `hub::why` and in the card's hand-on, so the box's line and the
   card's failed line (`card-failed`) show the hub's remediation.
2. `crates/deep-replica/src/drive/hubcopy.rs` (and `drive/core.rs`) write every refusal with `remediation` and no
   `message`, so the replica shows a refusal of its hub copy in the same line, built from the refusal's own words, as the
   real app shows the hub's.
3. The plant `refusal-reads-message` in both places the app reads a refusal's words.

## Criterion to tests

IDs are `#5208.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | Test |
|---|---|---|
| AC1 the real hub refusing a view's call and a card's hand-on shows its `remediation`; a planted app that reads `message` fails, naming the call | `#5208.49e76250` | `note.test.ts` (2: the view's call and its plant), `hand-on.test.ts` (2: the hand-on and its plant) |
| AC2 the replica's hub copy's refusals carry `remediation` and no `message`; a replica run shows the same words as the real app | `#5208.0de2fc5e` | `note.test.ts` (2: the same words; no `message`) |

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **A view's call** is the box's `session.note` on a session's page: a write a view sends, refused by the real hub with
   remediation of its own, which the replica's hub copy also refuses (when `refusing`), so one call is driven on both.
2. **The same words.** The hub copy's refusal of the note has words of its own, not the real hub's, so "the same words"
   is the same line: the replica's line equals the real app's line with the hub's remediation replaced by the words the
   replica's app read from the hub copy's refusal, and those words are not the generic line.
3. **Carries no `message`** is read through the plant: an app that reads `message` shows the generic line for the hub
   copy's refusal only when the refusal has no `message`; the clean replica showing words of its own shows it carries
   `remediation`.

## Files

`helpers.ts` (the plant, the generic lines, the note and hand-on worlds and drives, the replica's note), `note.test.ts`
(AC1's view's call, AC2), `hand-on.test.ts` (AC1's hand-on), `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
