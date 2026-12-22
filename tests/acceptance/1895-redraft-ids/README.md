# Blind redraft of #1895's acceptance tests: criterion IDs in the test names

The lanes (`node scripts/proof.mjs before`, `trace`) know a criterion only by its ID: `#1895.` and the first 8 hex
digits of the SHA-256 of the criterion's text, trimmed, white space collapsed (`criterionId` in
`scripts/proof-change.mjs`). The first draft, `tests/acceptance/1895/`, names its tests `#1895 ...`, which carries no
criterion, so no lane sees them. This folder redrafts them with the IDs and adds the planted wrong programs (twins) the
before lane needs, since the merge base these tests land on already holds the implementation and every tagged test
passes there. The first draft is not edited; `../1895/helpers.mjs` is imported from it unchanged.

## What was read

Issue #1895's body as saved for this job (not its comments); `docs/technical-design.md`, "The canvas core" and "How
we know version 0 works" (Wrong programs, Dogfooding); `docs/parallel-proof.md` (the alone block and a suite's own
lane file); AGENTS.md; the first draft `tests/acceptance/1895/` and its base `0b865648bf`; for conventions
`tests/acceptance/5416-redraft-ids/`, `3065-redraft-ids/`, `1832/README.md` (the line form of a twin),
`scripts/proof-change.mjs`, `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`, `prepare`, `atAssertion`, `before`),
`scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`. To
write twins whose lines match, the files each twin edits were read at this folder's base (main `19e3a414dd`):
`crates/deep-canvas/src/lib.rs`, `crates/deep-gpu-layer/src/main.rs`, `crates/deep-module-catalog/src/lib.rs`,
`crates/deep-show/kit-ledger.json`, `crates/deep-logic/src/golden.rs`, and `crates/deep-show/src/main.rs` where it
seals a set. No pull request, issue comment or commit message of the implementation was read.

## Criteria, IDs, tests and twins

| ID | Criterion (short) | Tagged test (file › name) | Twins (`twins/<name>/lines.json`) |
|---|---|---|---|
| `#1895.5d8cbc5f` | `crates/deep-canvas/src` names no module crate's marks or modifiers; a planted name fails | `core-names-no-module.test.mjs` › `#1895.5d8cbc5f crates/deep-canvas/src names no mark or modifier a module crate registers` | `core-names-sphere`: `crates/deep-canvas/src/lib.rs` gains `pub const PLANTED_MARK: &str = "mark.sphere@1";`. `core-names-subdivide`: the same file gains a function returning `"mod.subdivide@1"` |
| `#1895.3536550c` | One catalog of shipped sets; a planted second list in a host fails; a host sealing a set the catalog doesn't name fails | `one-catalog.test.mjs` › `#1895.3536550c no host lists two or more shipped canvas modules itself` | `second-list-in-gpu-layer`: `crates/deep-gpu-layer/src/main.rs` gains a function building `vec![deep_canvas_marks::modules::text(), deep_canvas_marks::modules::data()]` |
| `#1895.3536550c` | (same) | `one-catalog.test.mjs` › `#1895.3536550c one catalog crate every host depends on carries every shipped module crate and names the sets core, r1, r2, full, figure and game2d` | `catalog-drops-game2d`: `crates/deep-module-catalog/src/lib.rs` renames its `player.game2d` set to `player.arcade`, so deep-player seals a set the catalog no longer names |
| `#1895.0e0de3dd` | Every digest that changes is named in the PR with its old and new value, and no other golden moves | `digests-named.test.mjs` › `#1895.0e0de3dd every digest that changes is named in the PR with its old and new value, and no other golden moves` | `ledger-digest-unnamed`: the `cells` digest in `crates/deep-show/kit-ledger.json` moves to a value no PR names. `golden-moved-unnamed`: `crates/deep-logic/src/golden.rs`'s ULP distance gains one, a golden file the PR doesn't name |
| `#1895.17c1d596` | The canvas kit passes | `kit.test.mjs` › `#1895.17c1d596 the canvas kit passes` | `core-set-unlinked-module`: the catalog's `core` set adds `lettering`, a module no build links, so every build set fails to seal and `deep-show run` stops before the kit reports PASS |

Both twins of a criterion are laid for each test tagged with it; each tagged test fails at its assertion on at least
one of them, and a twin whose lines no longer match reads BLOCKED. Checked by applying each `lines.json` to the files
above as main holds them and running the first draft's helpers over the result (not through a lane): each twin
applies at one place per edit and flips its check (`namesFoundIn` finds the planted name, `hostModuleLists` the
planted list, `setNamesMissingFrom` returns `game2d`, `digestMoves` two moves, `unnamedGoldens` the golden file). The
kit twin was not run: it needs a kit run.

Only one tagged test needs the canvas kit (`#1895.17c1d596`), so the kit runs three times in a before lane: on the
change, on the merge base and on `core-set-unlinked-module`. The other twins name only tests that read files.

## Differences from the first draft

- The IDs above replace `#1895` in the names of the tests that check the criteria. The first draft's tests of its own
  helpers on planted inputs (the `planted twin:` tests) are kept with their inputs and expected values, named
  `1895 planted case: ...` without an ID: a twin can't edit the test paths, so no twin could fail them, and the before
  lane would read them as proving nothing. The planted cases the criteria name are now the twins.
- `kit.test.mjs`'s ledger test (`1895 the committed kit ledger holds the digests the kit computes now`) carries no ID,
  so the kit's three runs serve one tagged test; its "the kit did not pass" stop is a plain error, not an assertion.
- `digests-named.test.mjs` reads the change as the working tree against the merge base (`git diff <base>`), not
  `HEAD` against it, so a twin laid over the checkout is seen; it leaves out this folder's own files, as the first
  draft leaves out its own; it finds the pull request by `gh pr view`, else by searching the head commit in the
  repository the checkout's origin (or, in a lane's copy, the origin of the repository its objects come from) names;
  and a missing merge base or pull request stops it with a plain error, so a lane never reads that stop as a failure
  at its assertion.

## What these tests don't prove

- **"A module added to a set reaches every host that seals that set with no second edit."** As in the first draft,
  only through structure: one catalog crate every host depends on, and no host listing modules itself. No test adds a
  module to a set and reads each host's sealed list.
- **"A host that seals a set the catalog doesn't name fails a test."** No test reads which set names each host passes
  to the catalog. The twin `catalog-drops-game2d` is that wrong program, and it fails the set-name check, not a
  host-by-host one.
- **The implementing PR's digest list.** The digest test reads the pull request of the change it runs on. This folder
  lands after the implementation merged, so in its own lanes it reads this folder's PR, which moves no digest; the
  implementation PR's list is not read here.
- **That the twins build.** Each twin's lines are Rust or JSON that should compile (the planted functions are
  `#[allow(dead_code)]`, the planted list calls two constructors deep-gpu-layer links), but no cargo build was run.

## Running

```sh
npm ci                                                       # once
node --test tests/acceptance/1895-redraft-ids/core-names-no-module.test.mjs tests/acceptance/1895-redraft-ids/one-catalog.test.mjs
node --test tests/acceptance/1895-redraft-ids/digests-named.test.mjs   # needs gh signed in and origin/main
node --test tests/acceptance/1895-redraft-ids/kit.test.mjs             # the whole canvas kit, over an hour
```

`lane.json` keeps the folder alone, for the reason the first draft's gives, with `kit.test.mjs` slow. None of these
were run on this Mac.
