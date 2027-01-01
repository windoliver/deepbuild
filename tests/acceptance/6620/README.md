# Acceptance tests for #6620: the web player's sound module is behind the mix

Written blind from issue #6620 as of December 31, 2026, and base commit `72fb127a3c`, by a job that never saw an
implementation; none existed, and no other worktree, branch or pull request was read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Nothing here has been run: this job ran no test, build, lint or type check. What the tables say of the merge base is
read from the code and its history.

## What was read

- The issue, live, and the design section it links, `docs/canvas-primitives.md`: Processor: shaper, crush and modulate;
  beside it As built (#294), the web player's sound.
- At the base, for surfaces and names: `crates/deep-player-sound/` (the module's calls), `crates/deep-player/web/`
  (`worklet.js`, `element.js`, `bundle.js`), `crates/deep-show/src/export/web.rs` and `web_sound.rs`,
  `crates/deep-canvas-media/src/plan.rs` and `shape.rs`, `crates/deep-show/gallery/media_03_echo.json` (a bus with a
  processor), `scripts/train-tool.mjs`, `scripts/player-sound-wasm.mjs`, `scripts/lanes.mjs`.
- Suites 294, 155, 169, 928 and 6276, for their calls and shape. No helper is imported from them: 294's and 169's also
  hold a browser.

## The tests

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC1 `#6620.4854a988` | `ac1-shaper` | the bundle's module against `media_mix`, without a shaper, then at oversample 2 and 4 | one sample whose bits differ; the message names the oversample value, or `no shaper`, the first sample that differs, its channel and both values |
| AC2 `#6620.94b4abcc` | `ac2-behind` | the check on the checkout and on a copy | the record's `module` or `wasm` not the checked-in module's; no PASS on the checkout, on a copy that holds only what the record names, or on the copy with every change undone; a line added to a linked file, or a byte added to the module, not giving exit 1 and `FAIL player-sound: ` lines that hold the names the criterion lists |
| | | the lint lane | no lint command that runs `scripts/player-sound.mjs` |
| | | planted: a check that reads the record alone | the judge of the first test not catching it on a changed file and on another module |

## Wrong programs

- **AC1: the merge base.** Its `sound.wasm` was built on 2026-11-30, before #4398 changed the shaper. The piece without
  the shaper is judged first, so a failure at the base that names an oversample value also says the control read the
  same there. A failure that names `no shaper` at the base would mean the criterion's own premise doesn't hold.
  `twins/shaper_4x_runs_at_2x` is laid only if the base doesn't fail: the app's shaper runs at 2x when the piece asks for
  4x and the module isn't rebuilt, which is the issue's fault planted again. It should differ at oversample 4 alone.
- **AC2: the merge base.** It has no `crates/deep-player-sound/built.json`, no `scripts/player-sound.mjs` and no such lint
  command, so each test fails there at an assertion. No line twin is given: the script it would change doesn't exist at the
  base. The third test writes its wrong check itself, into a temporary folder.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
node scripts/throttle.mjs test --wait 15 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6620 --no-file-parallelism \
  --testTimeout=5400000 --hookTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/6620/tsconfig.json
```

`ac1-shaper` takes `deep-show` from `DEEP_BIN_DIR`, else builds it with cargo; a build that fails reads `BLOCKED:`. It
opens no browser. The export itself draws the stills of the bundle's fallback page, so `deep-show` needs an adapter that
draws; where it answers that none does, the test reads `BLOCKED:`. `ac2-behind` builds nothing.

## Choices beyond the issue

- The piece: 1 s of stereo 16-bit WAV at 48 kHz, 440 and 6,300 Hz on the left, 660 and 9,100 Hz on the right, through the
  bus `driven` at -6 dB. Without the shaper the bus has no processor and nothing else changes.
- "The same samples" is every sample of the piece's one second, both channels, compared as 32-bit patterns.
- The module is driven as the page and the worklet drive it: one copy decodes each file, another takes the held sound and
  the plan and renders 128 frames at a time from sample 0.
- The linked files changed are `shape.rs` of `deep-canvas-media`, `sound.rs` of `deep-codecs` and `ops.rs` of
  `deep-canvas`; each must be in the record.
- For a module that isn't the recorded build, the failure must name the module and the rebuild command. No crate changed,
  so none is asked for.

## Not tested

- A seek, or playback in a browser: the criterion asks for the module alone.
- That the record holds every file the build read, and what `crates` holds: only a build could say.
- `BLOCKED player-sound: ` and its exit 2: no criterion names a case.
- That `node scripts/player-sound-wasm.mjs` writes the record: the tests read the checked-in record and module.
