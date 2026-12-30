# Blind redraft of #543's AC2 and AC4 tests for #6075's action numbering

The owner approved, on 2026-12-19 in #6075, numbering an `actions` control's actions by name, in code-point order as
canonical JSON sorts keys, never in the order a document writes them (docs/canvas-primitives.md, "Control: actions,
key repeat and gamepads", the Values line). The first #543 suite expected the numbers as written. This folder is a
fresh blind draft of the criteria those files cover, and it replaces them:

| Original file (not read) | Replaced by |
|---|---|
| `tests/acceptance/543/ac02-without-logic.test.ts` | `ac02-without-logic.test.ts` |
| `tests/acceptance/543/ac04-release.test.ts` | `ac04-release.test.ts` |

## What was read

- Issue #543's body: its criteria 2 and 4 and their expected values.
- The design: "Control: actions, key repeat and gamepads" and "Input router, focus and gesture serial" in
  docs/canvas-primitives.md. `node scripts/design-section.mjs --issue 543` answers BLOCKED at this base, since #543 is
  closed, so the sections were read by grepping docs/.
- For surfaces only: `tests/acceptance/543/helpers.ts`, `fixtures.ts`, `twins/router-keeps-lock-under-card`,
  `lane.json`, `tsconfig.json` and the README's surface tables; `tests/acceptance/541/helpers.ts` for an action
  entry's form `{action, repeat}`; and the base's deep-show code for the shape of the `registry`, `registries` and
  `card` replies and the planted feature `test-actions-reads-logic-array`. No test file, branch, PR, other draft or
  dispute was read.

## Criteria to tests

| Criterion | Test | What it reads |
|---|---|---|
| AC2 `#543.a50a59a6` | `ac02-without-logic.test.ts`, first test | in the build with `test-leave-out-logic`: `registry.modules` lacks `logic`; `registries`' `control@1` holds all 13 kinds; `context: "rules.mode"` is refused with a `module_missing` issue naming logic; with no `context` the document is presented and W appends `{action: 2, repeat: 0}` |
| AC2 planted | `ac02-without-logic.test.ts`, second test | the build with `test-leave-out-logic,test-actions-reads-logic-array` exits 2 with `seal_refused` and the refusal names `logic.mode` |
| AC4 `#543.b5de2937` | `ac04-release.test.ts`, first test | Esc while locked releases with cause `esc` and appends nothing though `play` binds Esc to `close`; unlocked, Esc appends `{action: 0}` and W `{action: 1}`, and `rules` reads them as `0, 0, 0, 0` and `0, 1, 0, 0`; a press in p2 releases with cause `focus`; a press with `source: "synthetic"` doesn't lock; the track holds look entries only from the three real locks |
| AC4 card, twin `router-keeps-lock-under-card` | `ac04-release.test.ts`, second test | the card's `states` read `presented` then `armed`; the lock is released by `card` no later than `presented`; motions under the card write no look entry. Every failure names the card `ask:01JB543A0000000000000001` |

The by-name numbers: the contexts document writes `north, inventory, up, close`, so by name close is 0, inventory 1,
north 2 and up 3, and W in context 0 (`walk`) writes 2. The look piece writes `north, close`, so close is 0 and north
1. `fixtures.ts`' `indexByName` derives them, and each test also states the number it expects.

Look values follow the design's 1/16 px and the issue's AC8: each lock drops its first motion, so each lock is
followed by a throwaway motion of (5, 5) px before the measured one: (2, 0) px writes (32, 0), (1, 0) px (16, 0) and
(0.5, 0) px (8, 0).

## Planted wrong programs

- `twins.json` names `router-keeps-lock-under-card` for `#543.b5de2937`; `twins/router-keeps-lock-under-card/lines.json`
  is the base suite's twin, copied unchanged: it turns `card_asked()` off in `crates/deep-show/src/input/look.rs`, so the
  card no longer releases the lock, and the second AC4 test fails naming the card.
- AC2's planted operator is the cargo feature `test-actions-reads-logic-array` the base already declares.

## Surfaces

`deep-show run` with the calls `registry`, `registries`, `deep_show`, `input` (`down`/`up`, `key`, `motion`, a
press's `source: "synthetic"`), `pointer_lock` (`held`, `transcript`), `card`, `track` and `logic`, as
`tests/acceptance/543/README.md` names them; the scenario's `card` and two panels. The look piece's logic item is
WebAssembly text assembled by #544's assembler, built from a copy of `tests/acceptance/544/wat` into
`target/acceptance-543r-wat`.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/543-redraft-6075 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=3600000
timeout 300 node node_modules/typescript/bin/tsc -p tests/acceptance/543-redraft-6075/tsconfig.json
```

Each file builds the deep-show it needs in `beforeAll` and copies it into a temporary folder named `deep-543r-*`,
removed after the file. No network, no model call, nothing stopped by name or port.

## The base run

Not run: see `BASE-FAILURE.txt`. The typecheck passes.
