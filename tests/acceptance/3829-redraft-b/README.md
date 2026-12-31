# Acceptance tests for #3829, criterion 1: the canvas skill's Kinds section at most 10,000 bytes

Written blind by a drafting job that saw only these inputs:

- issue #3829's body, as saved verbatim for this job (no comments, no PR, no other issue);
- the base commit `08d10ec350d6df5e3864ff9915884146307012ab`, which holds no implementation of the issue;
- `AGENTS.md`, `GLOSSARY.md`, and `docs/technical-design.md`: "Five ways in, all onto the same core", "Numbers
  version 0 has to hold" and "Dogfooding".

At the base it also read `scripts/canvas-skill.mjs`, `skills/deepbuild-canvas/SKILL.md`, `scripts/proof-runs.mjs`
(`twinOverlay`), `scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`, `scripts/lanes.mjs`, `scripts/wait-ratchet.mjs`,
`tests/acceptance/1832/README.md` (the line form of a twin), and `tests/acceptance/3519/` and `2697/helpers.ts` for
how a suite builds deep-show and calls the generator. No test, script, build or lint was run while drafting; sizes were read with `wc`. The helpers are this folder's
own. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes to a blind redraft.

This draft covers criterion 1 only, `#3829.4575e2c2`: "The Kinds section of the generated canvas skill is at most
10,000 bytes, where it is 37,738."

## Run

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3829-redraft-b \
  --no-file-parallelism --cache=false --fsModuleCache=false --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3829-redraft-b/tsconfig.json --noEmit
```

Node 24 and `cargo` on the `PATH`. `on-disk.test.ts` reads one file. `generated.test.ts` builds deep-show as
`scripts/canvas-skill.mjs` does (`cargo build --locked --bin deep-show --no-default-features --features full`), so
one build serves both, and writes the kinds dump under the system's temporary folder (`deep-3829b-dump-*`), removed
after. Nothing in the checkout is written but cargo's `target/`. `lane.json` runs the folder alone, reason `binary`,
with `generated.test.ts` slow for its cold build.

## Surface, expected value, wrong program

| Test | Surface | Expected | Wrong program |
|---|---|---|---|
| `on-disk.test.ts` | `skills/deepbuild-canvas/SKILL.md` as the checkout holds it | its Kinds section is at most 10,000 bytes | the merge base: every kind's every field on one line each |
| `generated.test.ts` | `canvasSkill(dump)` of `scripts/canvas-skill.mjs`, given the dump `deep-show kinds --dump` writes now | its Kinds section is at most 10,000 bytes | the merge base, and the twin `kinds-keep-every-field` |

**The Kinds section** is the text from the start of the first line that begins `## Kinds` up to the start of the
next line that begins `## ` (a `### ` registry heading doesn't end it), or to the end of the text. Its size is its
UTF-8 byte count, line ends included. A skill with no such line fails: nothing missing passes.

**The twin** `kinds-keep-every-field` is kept as its wrong lines (`twins/kinds-keep-every-field/lines.json`, named in
`twins.json` under `#3829.4575e2c2`). It finds the line `export function canvasSkill(dump) {` in
`scripts/canvas-skill.mjs`, renames the change's function to `indexedCanvasSkill`, and puts in its place a
`canvasSkill` that returns the change's skill with every fielded kind's fields appended, one line a kind with each
field's name, type, unit, range and default, as the base lists them. It is a generator that still writes every
field into the section, which is the fault the issue names. It fails `generated.test.ts` at its size assertion.

## On the base

Both tests fail at their size assertion. Read with `wc` on the base's `skills/deepbuild-canvas/SKILL.md` (53,972
bytes), the section from `## Kinds` to the end of the file is 44,107 bytes. The issue's 37,738 bytes was read on
main at `a3f4d1921`; the ceiling stays the criterion's 10,000 either way.

## Readings and limits

- "The generated canvas skill" is read two ways and both are held: the file the generator writes and the checkout
  keeps, and the generator's output from the core's dump now.
- `generated.test.ts` passes the dump as `deep-show kinds --dump` writes it. The generator's own run also adds each
  free-JSON field's forms from `deep_kinds`; a section that carried those forms would be counted here without them,
  so a few bytes short.
- The twin assumes the change keeps `export function canvasSkill(dump) {` as one line of `scripts/canvas-skill.mjs`,
  and the Kinds section last in the skill, as the base has it. If the line is gone the twin reads `BLOCKED` in the
  before lane; if the section moves, the appended lines land past it and the twin no longer fails, which the before
  lane shows as a FAIL for the twin.
- The twin replaces the generator, not the file on disk, so `on-disk.test.ts` passes on it; that test's wrong program
  is the merge base alone.
