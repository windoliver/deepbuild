# Acceptance tests for #3829, criterion 1: the canvas skill's Kinds section is at most 10,000 bytes

Written blind on 2026-12-29 at the base `08d10ec350d6df5e3864ff9915884146307012ab`, by a job that saw only issue
#3829's body as saved for it, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (Five ways in, all onto the same
core; Numbers version 0 has to hold; Dogfooding) and the code at the base. It read no later commit, no other branch, no
PR and no other suite for #3829. It ran nothing. Per AGENTS.md the implementing agent doesn't edit these files; a
dispute goes to a blind redraft.

## Criterion

`#3829.4575e2c2`: "The Kinds section of the generated canvas skill is at most 10,000 bytes, where it is 37,738."

- **Surface.** `scripts/canvas-skill.mjs`'s exported `canvasSkill(dump)`, given the kinds dump `deep-show kinds --dump`
  writes now, and the checked-in `skills/deepbuild-canvas/SKILL.md`, which that generator writes and `--check` holds
  equal to its output.
- **The Kinds section.** From the first line that starts `## Kinds` to the line before the next line that starts `## `
  (a level-2 heading), or to the end of the skill. Its size is the UTF-8 byte length of those lines joined by `\n`. A
  skill with no such heading fails: nothing missing passes.
- **Expected value.** At most 10,000 bytes, in both. At this base the checked-in section is 44,107 bytes by this count;
  the issue's 37,738 was read on a later main, and the tests depend on neither number.
- **Wrong programs.** The base itself: the generator lists every field of every kind, and both tests fail at their
  assertion. The planted twin `index-keeps-every-field`: a generator that writes whatever the change writes, with every
  kind's fields (name, type, unit, range, default) put back under the `## Kinds` heading. It fails the generator test
  at its assertion.

## Files

- `kinds-section.test.ts`: the two tests, each titled with `#3829.4575e2c2`.
- `twins.json` and `twins/index-keeps-every-field/lines.json`: the twin in the line form (`tests/acceptance/1832/README.md`).
  Its one edit finds the line `export function canvasSkill(dump) {` in `scripts/canvas-skill.mjs`; a change that renames
  or reshapes that line leaves the twin stale, which the before lane reads as `BLOCKED`, for a redraft.
- `lane.json`: the folder runs alone, `binary`, and its one file is slow, for a cold build of `deep-show`.

## Run

Node 24, `npm ci` once, and `cargo` on the `PATH`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3829-redraft-a \
  --no-file-parallelism --cache=false --fsModuleCache=false --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3829-redraft-a/tsconfig.json --noEmit
```

With `DEEP_BIN_DIR` set, the generator test runs `deep-show` from there. Without it, it builds `deep-show` in this
checkout's `target/` with `cargo build --locked --bin deep-show --no-default-features --features full`, the build
`scripts/canvas-skill.mjs` makes. The dump goes to a temporary folder (`deep-3829a-dump-*`), removed after. Nothing in
the checkout is written but cargo's `target/`.

## Not covered here

The index's entries (criterion 2), `deep_kinds`' fields (criterion 3), the generator's check (criterion 4) and their
plants (criterion 5). `canvasSkill` is given the dump as `deep-show kinds --dump` writes it; the forms of structured
fields that `scripts/canvas-skill.mjs` adds from `deep_kinds` when run as a command are not added, and the checked-in
skill's test reads the generator's full output.
