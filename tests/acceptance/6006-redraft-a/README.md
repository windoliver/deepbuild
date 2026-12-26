# Blind redraft a of #6006: criterion 4's flood and criterion 5's Chrome run

A fresh draft of two clauses of issue #6006, written from the issue, the design and one tree: base commit `ee0024e7c9`
with the issue's first blind suite (`tests/acceptance/6006/`) on top of it (`2a994bedb3`). No implementation, other
branch or pull request of #6006 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

| Criterion | File and test | What it asserts | Replaces in `tests/acceptance/6006/` |
|---|---|---|---|
| AC4 `#6006.1b91e6ab` | `ac4-flood.test.ts`: `AC4 #6006.1b91e6ab a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where a step that asks 8 has all 8 answered by the next` | Step 2 asks the cube's footprint 8 times and step 3 reads 8 answers, none refused, each the cube's one outline. Step 4 asks it 9 times: the run's only trap is `{item: flood, step: 4, kind: services, service: light.shade@1, count: 9}` | `ac4-step-pose.test.ts`: `a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where 8 a step are answered` |
| AC5 `#6006.def6b027` | `ac5-chrome.test.ts`: `AC5 #6006.def6b027 1,000 seeded lit requests and 64 footprints on the 40-caster village have the same answer bytes in headless Chrome's web player as on macOS arm64` | One document, replayed by `deep-show` and exported to the web. On macOS every request is answered, the points are both lit and shadowed, and each footprint has an area. In headless Chrome each answer's bytes sum to what macOS's bytes sum to; a failure names the request's number, kind, light and point or caster | `ac5-hosts.test.ts`: `the same requests in headless Chrome's web player give the answer bytes of macOS arm64` |

The other clauses of both criteria, and the planted twins `shade_answers_from_next_pose` and `shade_outline_hash_order`,
stay in the first suite.

## What was read

- The issue, live, and `node scripts/design-section.mjs --issue 6006`.
- `docs/canvas-primitives.md`: Logic `logic@1`; Logic: between-step services; Check input: logic kinds; Logic:
  checkpoints and bake; Export: web player.
- `tests/acceptance/6006/`: the README, `helpers.ts`, `fixtures.ts` and `programs.ts`, imported read only (the byte
  layouts, the handle probe, the cube and village fixtures, the programs `asker` and `hasher`), and its criterion 4 and 5
  tests, for the fixtures. Its README's Assumed surfaces 1 to 8 hold here.
- `tests/acceptance/172/helpers.ts` (the web export call, the browser driver), `tests/acceptance/213/helpers.ts`,
  `tests/acceptance/213-redraft-ac3b/` and `tests/acceptance/860/ac05-determinism-web.test.ts` (a trap in the replay; a
  replay and a web export in one run).
- At the base, for those surfaces only: `crates/deep-logic/src/services.rs` and `world/world_impl.rs`,
  `crates/deep-play/src/{cast,logic,read}.rs`, `crates/deep-show/src/{logic,picks}.rs`, `export/web.rs`,
  `crates/deep-player/src/play.rs` and `web/element.js`, `crates/deep-canvas/src/columns.rs`.

## Readings

- **The flood's steps.** The `logic` call is `deep_show`'s replay, which runs steps 0 through the first trap's step and
  none after (Check input: logic kinds), so the call asks for steps 0 to 4 and step 4 is the last record.
- **The cap is the footprints'.** The item declares `max_per_step: 16`, so 9 requests are inside its own cap and only the
  service's 8 footprints a step can trap.
- **The requests.** 1,000 points drawn by a fixed seed in the village's box (x ±26, y 0 to 5, z ±17 m), alternately under
  the sun and the lamp, 64 a step; then the footprint of each of the 40 houses under the sun and of the first 24 under the
  lamp, 8 a step.
- **The answer bytes.** On macOS they are read from the replay's services regions. The program writes a 64-bit FNV-1a sum
  of each answer's 6,208 bytes into `asker.sums`, which `probe()` carries; one changed 8-byte word always changes the sum.
- **The player.** `probe()` answers null until the player is `ready`, so the test waits for `ready`, then seeks to 0.5 s
  (step 30), after step 24 has read the last answers.

## Run it

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/6006-redraft-a --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/6006-redraft-a/tsconfig.json
```

Both files build `deep-show` and #544's assembler (read only). `ac5-chrome` is `BLOCKED:` off macOS arm64, without Chrome
(`CHROME_BIN` or the usual path) or without its WebGPU, which is no pass. `lane.json` runs the folder alone. No assertion
reads a time.

## At the base

Not run there. By the base's code both tests fail first at the same assertion, in the handle probe before any request is
asked: `presented`'s `expect(reply.outcome).toBe('presented')` reads `refused`, with the message `the flood: the handle
probe is presented` and `the village: the handle probe is presented`. `crates/deep-play/src/cast.rs` binds only the
physics module's services, so `services.rs`'s `asked` refuses the logic item with "light.shade@1: no service in
logic.service@1 answers it in this build", an error on the document. No assertion on a trap, an answer or the web player is
reached.
