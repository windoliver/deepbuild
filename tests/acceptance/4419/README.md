# Acceptance tests for #4419: a merge is checked, keeps every `requires` field, and holds writers to their layers

These were written first and blind. The job saw only issue #4419, the design and base commit `51a747be4`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4419 as of December 3, 2026: its evidence note, four findings, Scope, three acceptance criteria and Proof,
  and its one comment. The comment says `main` at `6616e1f` no longer has the `requires … .ok()` line; the base
  `51a747be4` still has it (`crates/deep-canvas/src/document/merge.rs`, the `requires` pick), so finding 3 stands here.
- The design: `node scripts/design-section.mjs --issue 4419` (canvas primitives: Order keys; technical design: Document
  check), and canvas primitives' Writer layer and Patch: a patch writes only its writer's layer, your patch may take
  another writer's item into your layer, `not_your_layer`, `ref_unresolved`, `cycle` and `over_budget` are refusal
  codes. Also AGENTS.md and GLOSSARY.md.
- The base, read for surfaces and format only, never for expected values: `crates/deep-canvas/src/document/merge.rs`,
  the `merge` and `check` subcommands of `crates/deep-canvas/src/main.rs`, `crates/deep-canvas/src/document/check.rs`
  (issue codes, the `requires` fields, the fill-light count against a budget class), `crates/deep-canvas/src/budget.rs`
  (class names), and `tests/acceptance/96` (its merge test, helpers, board fixture). For the TLA+ test:
  `tests/acceptance/4416/model.test.ts` and `formal/tla-trust/README.md`.

## Surfaces

As the brief for this job fixed them:

- `deep-canvas merge`, one JSON line in and one out. In: `{"base", "a", "b"}` and optionally
  `"writers": {"a": "<writer>", "b": "<writer>"}`, each spelled as a layer's `writer` (`you:you`, `agent:<thread>`).
  Out: `{"outcome":"merged","doc","hash"}`, `{"outcome":"conflict","conflicts":[{"map","id"}]}`, or
  `{"outcome":"invalid","issues":[<issue as check prints it, with "code">]}`.
- `deep-canvas check`, as on the base, to show each side alone carries no error of the code its merge must raise.
- `formal/tla-canvas/CanvasMergeAndUndo.tla` with `CanvasMergeAndUndo.cfg` checking `NoParentCycleInCleanMerge`,
  `NoDanglingRefInCleanMerge`, `NoSilentRequiresConflictDrop` and `NoCrossLayerOwnershipViolation`, and the planted
  `CanvasMergeAndUndo.no-check.cfg`, `.whole-requires.cfg` and `.no-owner.cfg` beside it.

The Rust surfaces (`Merged::Invalid`, `merge_as`) are reached through the binary, the smallest surface that names
writers and prints the outcome; no Rust test file is added.

## Run them

```sh
npm ci
CARGO_TARGET_DIR=<a target dir of this checkout's own> JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4419 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4419/tsconfig.json
```

`merge.test.ts` builds `deep-canvas` with cargo into `CARGO_TARGET_DIR`, or the checkout's `target/` when it is unset.
Without `JAVA` and `TLA2TOOLS`, `model.test.ts` throws `BLOCKED:` once the model files exist.

`lane.json` runs the folder alone: `merge.test.ts` builds a binary with cargo, and `model.test.ts` is slow (TLC four
times). Nothing in it is timed.

## Criteria and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 1 `#4419.3f202bc5` | `model.test.ts`: TLC checks `CanvasMergeAndUndo.tla` with its `.cfg` and finds 0 violations of the four invariants | Fails: the `.tla` does not exist |
| 1 `#4419.3f202bc5` | `model.test.ts`: TLC reports `no-check` violating `NoParentCycleInCleanMerge` or `NoDanglingRefInCleanMerge`, `whole-requires` violating `NoSilentRequiresConflictDrop`, `no-owner` violating `NoCrossLayerOwnershipViolation` | Fails: the planted configs do not exist |
| 2 `#4419.f88da7fc` | `merge.test.ts`: disjoint parent edits `you.x -> you.y` and `you.y -> you.x` are `invalid` with `cycle`; deleting `you.y` beside a new `you.child` whose parent is `you.y` is `invalid` with `ref_unresolved` naming `you.child`; 20 + 20 fill lights in a `figure` document (its `fill_shaded` is 32) are `invalid` with `over_budget`. Each side alone checks without that code and merges | Fails: each merges |
| 2 `#4419.f88da7fc` | `merge.test.ts`: `agent:thread-alpha` moving bravo's `bravo.t` is `invalid` with `not_your_layer`; each agent in its own layer merges; `you:you` taking `bravo.t` into `you-main` merges with it there. `requires.core` `1.0.1` against `1.0.2` is a conflict `{map: "requires", id: "core"}`; `core` on one side and `preview` on the other merge with both kept | Fails: the cross-layer write merges |
| 3 `#4419.6910f2db` | `merge.test.ts`: on each new case, `merge(base, a, b)` and `merge(base, b, a)` (writers swapped with their sides) print the same line; disjoint `params` fields (`box`, `paint`) and `at` fields (`pos`, `scale`) of `you.x` merge with all four kept | Fails: the disjoint fields are a conflict on `you.x` |

Criterion 3's 10,000-item merge budget is `tests/acceptance/96/budgets.test.ts`, which this suite cites and does not
repeat.

### Twins

Each twin is a `lines.json` that edits one line the base holds and the brief keeps.

| Criterion | Twin | Wrong program | Fails |
| --- | --- | --- | --- |
| 2 `#4419.f88da7fc` | `the-check-finds-nothing` | the document check drops every error before it answers, so the merge's post-merge check passes whatever it is given: the criterion's "planted merger skipping post-merge `check()`" | The cycle merges |
| 3 `#4419.6910f2db` | `both-changed-requires-takes-a` | `merge` takes side `a` whole when both sides changed `requires` | `merge(base, a, b)` prints a's `core`, `merge(base, b, a)` b's |

The second twin lays on `merge`'s base signature; it reaches the binary only if `deep-canvas merge` with no `writers`
goes through `merge`. If the implementation routes that line through `merge_as` alone, the twin needs a redraft.

Criterion 1 has no `lines.json` twin: its wrong programs are the three planted configs, and its second test fails
unless TLC reports each one's invariant.

### Not run

No implementation existed, so neither twin was run against a program that passes these tests: whether each twin is
caught is shown by reading, not by a run.

`merge.test.ts` was not run at all: two waits for a build grant (30 and 20 minutes) got none on a loaded machine, so
it is INCONCLUSIVE at the base, and its fixtures were not checked by `deep-canvas check`. Its "At base" column above is
read from the base's `merge.rs`, not observed. `BASE-FAILURE.txt` holds the run of `model.test.ts` at the base and the
two grant refusals.
