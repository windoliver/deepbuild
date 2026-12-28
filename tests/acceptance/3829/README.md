# Acceptance tests for #3829: the canvas skill lists kinds as an index

Issue #3829: the generated canvas skill's Kinds section writes every field of every kind. It should become an index:
each kind's name and its written line, grouped by module, with one sentence saying `deep_kinds` gives a kind's
fields. No test fixture kind is listed, and `scripts/canvas-skill.mjs` writes the index from the same dump.

Written first, blind, on December 11, 2026, at the base `08d10ec350d6df5e3864ff9915884146307012ab` (origin/main,
"Merge pull request #5407 …"), by a job that saw only the issue (its body, Scope, five acceptance criteria and Proof),
`docs/technical-design.md` (Five ways in, all onto the same core; Numbers version 0 has to hold; Dogfooding; the
lines on what a session loads and how a client loads tools), `AGENTS.md`, and the code at the base. Per AGENTS.md the
implementing agent doesn't edit these files; a dispute goes to a blind redraft by this job. Nothing here was run but
`tsc` on the folder, the comment, wait and twins lints, and the parsers on the fixture with Node; no cargo, no build.

## Read at the base

- `scripts/canvas-skill.mjs`: `dumpKinds`, `canvasSkill(dump)`, `fieldLine`, `drift(dump, onDisk)` and `--check`.
- `crates/deep-show/src/kinds.rs` (`kind_rows`, `fields_of`, `dump_value`, the hand-written lines) and
  `crates/deep-show/src/kinds/replies.rs` (`kinds_field`, the `deep_kinds` `field` op).
- `scripts/tool-load.mjs` (how a skill loaded whole is counted), `scripts/proof-runs.mjs` (`twinOverlay`, how a
  twin's `lines.json` is laid and which planted paths a twin may hold), `scripts/twins-lint.mjs`,
  `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`, `scripts/proof-change.mjs` (`criterionId`).
- `tests/acceptance/3519/`, `tests/acceptance/2697/helpers.ts`, `tests/acceptance/3525-amended/`,
  `tests/acceptance/3850/` for conventions. Nothing is imported from them.

## Run

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3829 \
  --no-file-parallelism --cache=false --fsModuleCache=false --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3829/tsconfig.json --noEmit
```

`cargo` on the `PATH`. Each file builds `deep-show` once in `beforeAll`, with the arguments #2697's, #3519's and the
generator's own build use (`cargo build --locked --bin deep-show --no-default-features --features full`), so one build
serves them all. A failed build fails every test `BLOCKED`; a missing export of the generator throws `BLOCKED`; a
`deep-show run` that doesn't finish throws `INCONCLUSIVE`. Nothing passes on a missing input. Dumps and evidence
folders go under the system's temporary folder (`deep-3829-*`) and are removed after each file.
`c4-check.test.ts` also runs `node scripts/canvas-skill.mjs --check`, which builds `deep-show` itself.

## Surfaces

- The canvas skill as the checkout ships it, `skills/deepbuild-canvas/SKILL.md`.
- The generator, `scripts/canvas-skill.mjs`, imported from the checkout by a dynamic import: `canvasSkill(dump)` (the
  generated skill) and `drift(dump, onDisk)` (the generator's check, the failures `--check` prints), and
  `node scripts/canvas-skill.mjs --check`, its exit code and stderr.
- The core's dump: `deep-show kinds --dump <dir>`, each structured field given its forms from `deep_kinds` `field` as
  the generator's own `dumpKinds` does, so the dump the tests hand the generator is the one it reads.
- `deep_kinds {op: "field", path: "<kind>"}` on `deep-show run`, one call per listed kind.
- The pinned tokenizer, gpt-tokenizer's o200k_base, as `scripts/tool-load.mjs` counts a skill.
- `fixtures/base-canvas-SKILL.md`: the merge base's canvas skill, `skills/deepbuild-canvas/SKILL.md` at `08d10ec350`,
  byte for byte (sha256 `08a7e1cd4e27e2efb9cc5a7ede3b58363f6f359d0e5a08851dd8ce4587f5e139`, 53,972 bytes).

## Criteria and tests

Each ID is `#3829.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed,
checked against the live issue body. Each test's name starts with its ID, written literally.

| # | ID | File: tests | Asserts | On the base |
|---|---|---|---|---|
| 1 | `#3829.77dc26b6` | `c1-size.test.ts`: *the generated canvas skill's Kinds section is at most 10,000 bytes, and the skill falls …*; *the canvas skill as the checkout ships it is what the generator writes …* | The Kinds section of `canvasSkill(dump)` and of the shipped skill is ≤ 10,000 bytes; the shipped skill equals the generated one; against the fixture, the whole skill falls by at least what its Kinds section falls, in bytes (less 64) and in o200k_base tokens (less 32) | Both fail: the section is 44,107 bytes |
| 2 | `#3829.a030330d` | `c2-entries.test.ts`: *… each listed kind's entry holds its name and the written line the core's dump gives it, and no entry's name begins test.* | In the generated and the shipped skill: no index entry's name begins `test.`; every listed kind's entry line holds the `description` the dump gives that kind; at least one kind is listed | Fails: `test.slab@3`, `test.rect@1`, `test.dot@1`, `test.defaults@1` are listed, and no entry holds a written line |
| 3 | `#3829.c5f68705` | `c3-fields.test.ts`: *for every kind the generated index lists, one deep_kinds field call returns every field …* | For each listed kind, one `deep_kinds` `field` call answers `lines` with no error and no next page; where the fixture lists the kind, the fields rendered as the merge base's generator rendered them equal the fixture's entry, field for field | Passes: the base lists every field, and `deep_kinds` gives the same. Proved by `twins/kinds-field-drops-range` |
| 4 | `#3829.3191c858` | `c4-check.test.ts`: *the check passes on what the generator writes and on the skill the checkout ships, whose index holds every kind of the dump but test fixtures, and no other*; *the check fails naming the kind when the index leaves out a kind the dump holds, when the dump lacks a kind the index lists, and when the index lists a kind no dump holds* | `drift` is empty on `canvasSkill(dump)` and on the shipped skill, `--check` exits 0 with nothing on stderr, and the generated index names every non-`test.` kind of the dump's `kind@1` registry and no name the dump lacks; then `drift` names `camera@1` for an index without its line and for a dump without it, and `planted.kind@1` for an index with a copied line under that name | Both pass: the base's check compares the whole text and names each `name@major` the dump lacks. Proved by `twins/generator-drops-kind` |
| 5 | `#3829.15ba35fd` | `c5-planted.test.ts`: *a generator that drops a kind from the index fails criterion 4's check, naming the kind*; *a deep_kinds that leaves out a field's range fails criterion 3's comparison, naming the kind and the field* | Criterion 4's judgement (`drift` and the index-against-dump coverage) is empty on the generator's output and names `camera@1` on that output without `camera@1`'s line; criterion 3's comparison is empty on `deep_kinds` as built and names `camera@1` and `fov` on its replies with `camera@1.fov`'s `range` left out | Both pass. Proved by both twins: each fails its test's precondition |

## Twins (`twins.json`)

Kept as wrong lines (`lines.json`), laid by `scripts/proof-runs.mjs` over the change; neither file is imported by a
test (the generator is loaded by a dynamic import), so each is code under test.

- `generator-drops-kind` (criteria 4 and 5): `scripts/canvas-skill.mjs`'s `canvasSkill` drops `camera@1` from the
  dump it writes from, so the index lacks it while `drift`'s own dump holds it. It fails both criterion 4 tests (the
  generated index lacks a dump kind) and the first criterion 5 test (its precondition). A check that only compares
  the skill with the generator's own output would pass it; the coverage assertion in the tests does not.
- `kinds-field-drops-range` (criteria 3 and 5): `deep_kinds`' `field` op (`kinds_field` in
  `crates/deep-show/src/kinds/replies.rs`) leaves `range` out of `camera@1.fov`'s line. It fails the criterion 3 test
  (`camera@1.fov` renders `fov: number deg = 40` where the fixture lists `fov: number deg [0, 179] = 40`) and the
  second criterion 5 test's precondition. The dump, and so the generator, is untouched.

Each `find` matches one line at the base: `export function canvasSkill(dump) {` and
`            l["module"] = e["module"].clone();`. A change that rewrites either line leaves its twin stale; the lane then
reports it stale and the criterion open, and a dispute goes to this job's blind redraft.

## Readings where the issue leaves a choice

1. **"The Kinds section".** From the line `## Kinds …` to the next `## ` heading or the end of the skill, in UTF-8
   bytes, its final newline included. At the base that is 44,107 of 53,972 bytes; the issue's 37,738 of 54,932 were
   read at another commit. The ceiling stays the criterion's 10,000.
2. **"The generated canvas skill".** What `canvasSkill(dump)` returns for the dump of the checkout's own `deep-show`
   build, and the skill the checkout ships, which must be the same bytes.
3. **"The count #2688 keeps for the canvas skill".** Nothing at the base counts the canvas skill: #2688's count is not
   in the code. Read as the size of the canvas skill a session loads whole: its tokens by the pinned tokenizer, as
   `scripts/tool-load.mjs` counts the other skill, and its bytes, the unit the issue gives. "Falls by the difference"
   is read as: from the fixture to the shipped skill, the whole skill falls by at least what the Kinds section falls,
   less 64 bytes and 32 tokens for the version and module-set stamps and the tokenizer's seam at the heading. A
   change that moves the listing elsewhere in the skill fails it.
4. **"A kind" and "the index".** A kind is an entry of the dump's `kind@1` registry; other registries (ease@1,
   gpu.step@1 and so on) are not kinds and may stay or go. A test fixture kind is one whose name begins `test.`. An
   index entry is a line of the section that isn't a heading and that begins, after a list or table marker and any
   backticks or asterisks, with one or more `name@major` tokens (each with an optional parenthesised note), separated
   by commas. The kinds the section lists are those names that are `kind@1` entries of the dump, or begin `test.`.
   Grouping by module and the sentence naming `deep_kinds` are in the Scope, not the criteria, and are not tested.
5. **"A written line".** The `description` the core's dump gives the kind, white space collapsed, standing in the
   kind's entry line. A kind with no description, or with the generated `a kind (<module>): …` line, fails. #2059
   (a dependency) writes the missing ones.
6. **"No entry's name begins test.".** Every index entry's names, in any registry, and the first word of an entry
   line that has none, so `test.x` without a major is caught too.
7. **"One deep_kinds call returns its fields".** One `deep_kinds` call `{op: "field", path: "<kind>"}` per listed kind
   (all in one `deep-show run`), answering `lines` with no `error`, `next`, `cursor` or `truncated: true`.
8. **"Equal what the merge base's skill lists".** Each returned field rendered as the merge base's generator rendered
   it (`name: type unit [min, max] = default`; a structured field's type as its forms joined by ` | `), compared with
   the fixture's entry under `### kind@1`: equal as a whole, or each field equal to one `; `-separated field of the
   entry with the same total length, so order doesn't matter. A kind the fixture lists bare must return no fields. A
   kind the fixture doesn't list (new since the base) needs only its one call; there is nothing of the base's to
   equal.
9. **"The generator's check".** `drift(dump, onDisk)` exported from `scripts/canvas-skill.mjs`, whose lines
   `--check` prints, and `--check` itself on the checkout. The plants are handed to `drift` directly: an index line
   removed, the dump without a kind, an index line copied under `planted.kind@1`. The failure must name the kind.
   `camera@1` is the planted kind throughout: a first-party kind every build holds, on its own line at the base.
10. **"Planted: a generator that drops a kind … fails criterion 4".** In process, the generator's real output with
    `camera@1`'s line removed, judged by criterion 4's check and the coverage of the dump; and as the twin
    `generator-drops-kind`, which the lanes run against criteria 4 and 5. **"A deep_kinds that leaves out a field's
    range fails criterion 3"**: in process, the real replies with `camera@1.fov`'s `range` deleted; and as the twin
    `kinds-field-drops-range`.

## Not covered here

- Grouping by module and the sentence naming `deep_kinds` (Scope, not criteria): diff review.
- Whether agents author as well with fewer tokens (#1701).
- Other suites that read the canvas skill (#508's and #3519's do; whether they read the field lines wasn't checked):
  any dispute there goes to their own redrafts.
