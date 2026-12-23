# Acceptance tests for #6297: a frame of a logic piece costs what it draws, not how long the piece is

Written first, blind, from issue #6297 (its three acceptance criteria) and the base commit `0f03ae920f`, by a job that
never saw an implementation or any other branch, worktree, pull request or session. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue's body. It links no design section. Of the docs: Mark set: logic columns and Mark set: atlas tiles in
  `docs/canvas-primitives.md`. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes: `deep-show run`'s `deep_show`, `export`, `eval`, `manifest` and `golden` calls, the kit's
  manifest and goldens, `scripts/canvas-kit.mjs`, `scripts/parity-runner.mjs`, and the suites 535, 544, 1269,
  504-redraft-ac7b and 194-redraft-ac11.

## Run them

```sh
npm ci                                                                  # once, if node_modules is missing
export PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
DEEP_LEASE_WAIT=300 scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 180 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6297 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6297/tsconfig.json
```

Each file builds `deep-show` (#535's helpers), and the first two #544's assembler. `/usr/bin/time -l` is macOS's, so on
another system criteria 1 and 2 are `BLOCKED:`. `lane.json` sets the folder alone. `BASE-FAILURE.txt` holds the base run.

## The piece (`traffic.ts`)

The film's own document isn't in the tree, so the piece is a small program of this job's, not `roads@1`: what the
criteria measure is the arrays a run leaves behind, and a program that computes them from the step alone bakes in little
time and needs one 64 KiB page of memory (#6298 copies all of it at every step). It has the issue's count, rows, rate
and size: 12 arrays of 176 rows, of the logic module's four types (two `vec2`, three `f64`, six `i32`, one `bool`), 10
steps a second, 1920 × 1080. Five mark sets of 176 free atlas rows read all 12, `alive` and the positions more than once.

Every value is a function of the step modulo 2,200, 220 s. So the last seconds of the 420 s piece hold the same values
as the last seconds of the piece cut to 200 s, and the two draw the same frames: any difference in what a frame costs
comes from the length of the piece. "Cut to 200 s" is the same document with `transport.span` 200 s.

An export here is the piece shown by `deep_show`, then `export` of its last frames as a PNG sequence at 10 frames a
second, so every frame shows a new step.

## Criteria to tests

| criterion | test | what decides it |
| --- | --- | --- |
| 1 `#6297.a4ee5b39` | `ac1-frame-cost` | a frame's CPU time is the user and system seconds of an export of 61 frames less those of an export of 1, over 60, so start-up and the bake drop out. Two rounds, each of both pieces: `PASS` when the 420 s piece's frame takes at most 1.2 times the 200 s piece's in both, `FAIL` in neither, else `INCONCLUSIVE`; a reading of 0 or less is `INCONCLUSIVE`. First, the 61 frames of both pieces are the same files, and the first and the last show each living vehicle's light where the program puts it |
| 2 `#6297.00699059` | `ac2-peak-memory` | one export of the 420 s piece's last 60 frames: `FAIL` at 2,000,000,000 bytes resident or more, `PASS` when the peak memory footprint is under that too, else `INCONCLUSIVE`, since a machine short of memory compresses pages out of the resident set |
| 3 `#6297.812b10af` | `ac3-kit-pixels`, 1 | each document of the kit's `manifest`, against `base-pixels.json`: the digest of the frame the kit's `golden` call draws on Vello CPU, and, for each document that call draws, the picture `eval` draws of it at 0 and 0.5 s after `deep_show`. Where the base draws no picture (a GPU pass, a refusal), the code it answers must stay |
| 3 `#6297.812b10af` | `ac3-kit-pixels`, 2 | the planted twin: the data module's `points`, drawn with the mismatch its own sidecar plants, is named by that comparison in both frames |

For criteria 1 and 2 the wrong program is the base itself.

## Before

"The same pixels as before" is what the base draws. `record.ts` writes it to `base-pixels.json`, with the tree hash of the
`crates` folder it ran at, and is run at the base commit only:

```sh
node scripts/throttle.mjs test --wait 180 -- node tests/acceptance/6297/record.ts target/debug/deep-show
```

Without the record criterion 3 is `BLOCKED:`. A document the kit gains later isn't judged; one it loses fails. A document
main itself changes after this base differs for that reason, and the failure names it.

## What this job chose

The piece and its values, the 61, 60 and 1 frames, the two rounds, 2 GB as 2 × 10⁹ bytes, and 0 and 0.5 s. The exported
page's frame rate, which the issue mentions and no criterion names, isn't held here.
