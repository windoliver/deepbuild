# Blind redraft b of #6006: criterion 4's flood and criterion 5's Chrome clause

A fresh draft of two clauses of issue #6006, written by a job that saw no implementation, pull request or comment of it,
from the issue, the design and commit `2a994bedb3` (the base plus the issue's first blind suite, `tests/acceptance/6006/`).
The implementing agent doesn't edit these files (AGENTS.md, Proof). The first suite's planted twins stay there.

| Criterion | File and title | Replaces, in `tests/acceptance/6006/` | What it asserts |
|---|---|---|---|
| `#6006.1b91e6ab` | `ac4-flood.test.ts`: "AC4 #6006.1b91e6ab a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where a step that asks 8 has all 8 answered" | `ac4-step-pose.test.ts`: "… a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where 8 a step are answered" | The replay's one trap is `flood`'s, at step 20, `services`, `light.shade@1`, 9. Step 11 reads 8 answers to step 10's 8 footprints, each criterion 1's rectangle (x 1 to 3, z 0 to 1, 2 m², within 1e-9) |
| `#6006.def6b027` | `ac5-chrome.test.ts`: "AC5 #6006.def6b027 each of 1,000 seeded lit requests and 64 footprint requests on the 40-caster village gives the same answer bytes in headless Chrome's web player as on macOS arm64" | `ac5-hosts.test.ts`: "… the same requests in headless Chrome's web player give the answer bytes of macOS arm64" | Request by request, the 64-bit sum the program took over the answer's 6,208 bytes in Chrome equals the sum of the bytes in macOS arm64's services region; a failure names the request (its number, light, point or house) and both sums |

## What was read

- Issue #6006, live, and `node scripts/design-section.mjs --issue 6006`.
- `docs/canvas-primitives.md`: Logic `logic@1`, Logic: sandbox, Logic: between-step services, Check input: logic kinds,
  Logic: checkpoints and bake, Export: web player.
- `tests/acceptance/6006/`: every file but the tests of criteria 1, 2, 3, 6 and 7. The two replaced tests were read for
  their fixtures; what is asserted here comes from the issue and the design.
- `tests/acceptance/172/` (`helpers.ts`, README's `probe()`), `213/` (`helpers.ts`, criterion 3's test),
  `213-redraft-ac3b/`, `1072-web-redraft/` and `5832/judges.ts`, for conventions.
- At the base: `crates/deep-logic/src/services.rs`, `world.rs`, `bake.rs`, `module.rs` and `piece.rs`;
  `crates/deep-show/src/picks.rs` and `time.rs`; `crates/deep-play/src/read.rs` and `logic.rs`;
  `crates/deep-canvas/src/columns.rs`; `crates/deep-player/src/play.rs` and `web/element.js`.

## Readings

- **The flood's replay ends at step 20.** The `logic` call is `deep_show`'s replay, which runs steps 0 through the first
  trap's step and none after (Check input: logic kinds). The call asks 30 steps, so a service that traps later or never
  shows; the records are steps 0 to 20.
- **"Past 8 footprints"** is 9 from an item whose `max_per_step` is 16, so only the service's own cap on footprints traps.
- **The player is asked once it is ready.** `probe()` answers null and a seek is ignored before `ready` (Export: web
  player), so the test waits for `ready` through #172's driver, then seeks to step 20, past the step 18 that reads the last
  answers.
- **The bytes compared** are each answer's whole result. macOS arm64's are read from the services region of the `logic`
  call's `regions`; Chrome's reach the test as the program's sums, `probe().values["asker.sums"]`. Points are seeded f64
  with full mantissas at heights 0 to 3 m, 105 shadowed of 517 under the sun and 85 of 483 under the lamp by the boxes' own
  geometry. The 64 footprints are every house under the sun and the first 24 under the lamp.
- **The answers are real**: the test also fails when macOS arm64 leaves a request unanswered, calls every point lit or
  every point shadowed, or answers a footprint with a refusal or no outline.

The surfaces assumed (the request and result layouts, `handles.items`, `regions`) are the first suite's README's, 1 to 8.

## Run it

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/6006-redraft-b --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/6006-redraft-b/tsconfig.json
```

Each file builds `deep-show` and #544's assembler once. `ac5-chrome.test.ts` is `BLOCKED:` off macOS arm64 and without
Chrome (`CHROME_BIN` or the usual path) or its WebGPU, which is no pass. `lane.json` runs the folder alone.

## At the base

Not run. By the base's code both fail at the first `deep_show`, the handle probe's (`probeHandles`): `services.rs`'s
`asked` finds no `light.shade@1` in `logic.service@1`, so the document is refused with `logic_refused`, and `presented`'s
first assertion fails, `expected 'refused' to be 'presented'`, for "the flood: the handle probe" and "the village: the
handle probe". No assertion on a trap, an answer or the web player is reached there.
