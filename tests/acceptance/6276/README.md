# Acceptance tests for #6276: the train job's tool is behind the physics it steps

Written blind from issue #6276 as of December 22, 2026, and base commit `be0e43ff02`, by a job that never saw an
implementation; none existed, and no other worktree, branch or pull request was read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- The issue, live. It links no design section (`node scripts/design-section.mjs --issue 6276` prints none).
- The names the two blind jobs and the implementer share: the tool `deep-train@1.1.0`; the record
  `crates/deep-train/built.json` (`tool`, `wasm`, `files`); `node scripts/train-tool.mjs [--root <folder>]`, its
  `PASS`, `FAIL` and `BLOCKED train-tool: ` lines and exits 0, 1 and 2; `node scripts/train-wasm.mjs`, the rebuild.
- At the base, for surfaces and names: `packages/jobs/train/` (`index.ts`, `fixture.ts`, `tool/train.mjs`),
  `crates/deep-logic/src/train.rs`, `crates/deep-play/src/beside.rs`, `scripts/train-wasm.mjs`, `scripts/lanes.mjs`;
  suites 184, 191, 4285, 5923, 5935 and 5985. #5923's yard, replica and comparison are imported as they stand.

## The car

`car.ts`: 1,200 kg on four wheels of radius 0.35 m, `rest` 0.3 m, 2 Hz, each with `tyre` and `contact_material`
(#5985), placed where its springs hold it and moving at 2 m/s along +z. AC1 puts it on a road beside the train job's own
corridor fixture, whose logic item also reads `road.occurrences`: a world no logic reads and no logic fires into isn't
stepped by the tool at all. AC3 puts it in #5923's yard, 8 m to the side of the crate.

## The tests

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC1 `#6276.ae007a59` | `ac1-tyres` | the registered tool, run with no hub | the train job registering any tool but `deep-train@1.1.0`; an answer without outputs; a policy with no state; a report not of the 400 steps asked |
| | | twin: the tool's five files as the base commit holds them | not caught by the same judge, or its refusal not `unknown_field` at `bodies/car/vehicle/wheels/fl/tyre` |
| AC2 `#6276.1b0db470` | `ac2-behind` | a planted change | the record's tool or hash not this tool's; the check not passing on the checkout, on a copy of the recorded files, or on the copy with each change undone; a line added to a source file of `deep-physics-rapier`, `deep-canvas-physics`, `deep-logic`, `deep-play` or the vendored `rapier3d` not giving exit 1 and one `FAIL train-tool: ` line that holds the tool, that crate's name and `node scripts/train-wasm.mjs` |
| | | the lint lane | no lint command that runs `scripts/train-tool.mjs` |
| | | twin: a check that reads the record and no source | not caught by the judge of a planted change |
| AC3 `#6276.51466673` | `ac3-car-hashes` | the yard with a car | the tool's episode 0 and the replica's play of its track from its seed differing at a checkpoint, named by step; one checkpoint or none |
| | | twin `copy-steps-logic-only` (`DEEP_5923_PLANT`) | no checkpoint that differs |

`twins.json` names each criterion's twins. AC3's own yard is held by `tests/acceptance/5923/ac2-copy-hashes.test.ts`,
unchanged, which runs whichever tool the train job registers: run it on the rebuilt tool beside this folder.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 15 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6276 --no-file-parallelism \
  --testTimeout=5400000 --hookTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/6276/tsconfig.json
```

`ac1-tyres` and `ac2-behind` build nothing. `ac3-car-hashes` builds `deep-logic`, `deep-drive` (with `env-plants`) and
#555's assembler through the helpers it imports, on macOS only. `lane.json` runs the folder alone.

## Choices beyond the contract

- The tool is run as the supervisor runs it, `node train.mjs` in its folder with one JSON line on stdin, and no hub.
- The planted change is one line added at the end of the last source file, by name, that the record holds for the crate.
- "Any crate it links" is five: the two physics crates, the two the train crate depends on, and one vendored crate.

## Not tested

- That the record holds every file the build read: only a build could say, and the five crates' files are enough for
  the criterion.
- `BLOCKED train-tool: ` and its exit 2: no criterion names a case.
