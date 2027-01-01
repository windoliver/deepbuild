# Acceptance tests for #928: a listener on an item, doppler that stays pure in time, and reverb zones with a bus send

Written first and blind, from issue #928 as it stood at its edit of 2026-12-31T03:07:41Z (its Scope, with the bullet
"Surface, added 2026-12-31 on the owner's word", six acceptance criteria, its Proof line) and its comments (the test
surfaces of 2026-12-30, which say criterion 5 stays open in the first PR), the design sections it links and the base
commit, by a job that never saw an implementation. No other branch, worktree, pull request, stash or session note was
read, nor an earlier withdrawn draft. The base is this worktree's HEAD, `1b173c8cb6` ("Merge pull request #6589").
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- The issue, live with `gh issue view 928 --repo windoliver/deepbuild --comments` and `--json body,updatedAt`.
- `node scripts/design-section.mjs --issue 928`: The media module; Cut, or deferred; Emitter; Spawn; Spawn: tempo grid
  and air (its "As built (#293)" paragraph: a scene item's `position` as a vec3 or keys, `media_mix`'s reply).
  `docs/technical-design.md`: Dogfooding.
- At the base, for surfaces only: `crates/deep-show/src/mixdown.rs` (`media_mix`'s document: `strips`, `emitters`
  with `item`, `src.strip`, `distance`, `cone`; `scene.camera.position` and `forward`; `listener`, whose right is
  forward × up; an item's facing from its `yaw` as `(sin yaw, 0, cos yaw)`); `crates/deep-show/src/main.rs` (the
  scenario's `planted`, an unknown name answering `bad_input`); `crates/deep-canvas-media/src/lib.rs` (`PLANTED`) and
  `mix.rs` (`BLOCK` 128); `crates/deep-canvas/src/document/check/transport.rs` (`transport.frame_rate`);
  `crates/deep-player` (`probe()` in `web/element.js` and `src/play.rs`: no key for block readings).
- For form only: `tests/acceptance/293/` (README, helpers, fixtures, `twins.json`, `lane.json`) and
  `tests/acceptance/1832/README.md`; `scripts/proof-change.mjs` (criterion IDs), `scripts/wait-ratchet.mjs` and
  `scripts/comment-ratchet.mjs` (headers), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
  `fingerprint`, `validateBudgets`), `scripts/budget-tasks.mjs`. Helpers are copied from 293's and cut down; nothing
  is imported from another suite.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  scripts/lease npx vitest run --root tests/acceptance/928 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/928/tsconfig.json
```

Each file takes `deep-show` once, in `beforeAll`: from `DEEP_BIN_DIR` when the run lends it, else `cargo build
--locked --bin deep-show`, honoring `CARGO_TARGET_DIR`, copied into a temporary folder. Every test passes a 90-minute
timeout. Evidence stores and binaries are temporary and deleted by the tests' own code. No process is started but
`cargo`, `git` (criterion 6's merge base) and `deep-show` (and the media worker it starts), each waited for.

`lane.json`: alone (`binary`: builds with cargo and reads `target/`), with `ac6-budget.test.ts` timed. No file is
listed slow: none has a recorded run. Nothing here was run on the Mac that wrote it (see `BASE-FAILURE.txt`).

## The surface under test

All of it is the issue's Surface bullet and its 2026-12-30 comment: `deep-show run`, one scenario line
`{evidence, planted?, calls}`, with `{"call": "media_mix", "doc", "segments"}`, as 293's suite drives it.

| Surface | What the tests send and read |
|---|---|
| `scene.listener` | `"camera"` or `{item: "hero"}` (offset at its default 0), beside `scene.camera` |
| `scene.zones` | `[{box: {min: [x, y, z], max: [x, y, z]}, send: {bus, dB}, fade}]`, axis-aligned, in metres, world space |
| `doppler` | `{c: 343, scale: 1}` on an Emitter and on a Spawn |
| `mix.emitters.<ID>.blocks` | one row per 128-sample block, `{t, pitch, gain, pan, sends}`; `t` the block's first sample in flicks |
| `mix.voices[].blocks` | the same rows for each spawned voice, the voice named by its `spawn` and `occurrence` |
| `sends` | `{<bus>: dB}`, a bus the voice sends nothing to absent |
| The scenario's `planted` | the five names below |
| `benchmarks/budgets.json` | a task whose `criteria` hold `#928.d96feebb`, valid by `validateBudgets` against the merge base's |

Readings where the issue leaves a choice:

- **"The camera 6 m behind the hero" and "2 m to the hero's left".** The hero at the origin with `yaw: 0`, so it
  faces +z by the base's yaw rule for a scene item (`(sin yaw, 0, cos yaw)`, as an Emitter's item faces); the camera
  at (0, 0, −6) with `forward` (0, 0, 1); the chime at (2, 0, 0), the hero's left (its right is forward × up, −x, as
  the base's `listener` takes it). From the hero it is 2 m away (gain 1 ÷ 2), from the camera √40 m (0.158).
- **"Panned fully left".** Every block row's `pan` at or under −0.999, and the right channel silent (at or under 2⁻²⁰).
- **"While 100 m away and closing / leaving".** The kart runs from (−150, 0, −5) to (150, 0, −5) over 10 s, the
  listener the still camera at the origin; the block holding the flick at which it is 100 m away, before and after it
  passes, reads its `pitch`.
- **"A voice 2 m inside its box".** The zone's box is the 8 m cube from (−4, −4, −24) to (4, 4, −16); a voice's depth
  inside is its distance to the nearest face: (2, 0, −20) is 2 m in, (3.5, 0, −20) 0.5 m, (6, 0, −20) outside. Every
  block row of each voice is held to its value. The listener is the camera at the origin, outside the box.
- **"Seeking to 20 sampled times".** 20 flick times drawn by a seeded xorshift (seed 928) in [0, 5.75 s), each mixed
  for 0.25 s by a call of its own after a straight play of 6 s in the same scenario, each segment's `sha256` against
  the played samples' over the same range. The document has an Emitter with doppler, a Spawn with doppler whose two
  voices lie in a zone, two zones and a listener on a moving item; the test first asserts that a pitch other than 1
  and a send to `cave` are read, so doppler and zones are on.
- **Criterion 6's "audio-thread time a block".** Read from outside: each side a fresh `deep-show run` of 10 s (3,750
  blocks), 32 voices with doppler and four zones against the same document without them, a warm-up pair and five; the
  difference over 3,750 blocks judged by `judgeLimit` against 0.5 ms with each run's load and idle cores. A machine it
  can't judge reads `INCONCLUSIVE`, never a pass. The scheduled window's measurement at the merged commit against its
  merge base is the `budgets.json` task's.

### Planted twins

Each is one criterion's wrong program, reachable only through the scenario's `planted`, and changes nothing else.

| Name | Criterion | The wrong program |
|---|---|---|
| `doppler_from_frame_delta` | 1 | per block, the source's and the listener's velocities are their evaluated positions at the block's t minus those one frame earlier (1 ÷ `transport.frame_rate`), divided by the block's length: a frame's delta in place of a block's. At 30 and at 144 frames a second it reads other ratios |
| `doppler_read_restarts_at_seek` | 2 | at a seek, each voice's read position in its source is taken as if its pitch ratio had been 1 from its start to the seek's first sample, then moves on by its ratio; a straight play is unchanged |
| `listener_stays_camera` | 3 | the scene's listener is the camera whatever `scene.listener` names |
| `zone_tests_listener_position` | 4 | a zone tests the listener's position in place of each voice's source, so with the listener outside every box no voice sends |
| `doppler_and_zones_each_sample` | 6 | the per-block work of doppler and zones (both positions at t and one block earlier, the ratio, every zone's test and send) is done at every sample |

`twins.json` maps each criterion's ID to its names. Criterion 5 has no twin: it is `BLOCKED`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white
space collapsed. Each test's name starts with `AC<n> #928.<id>`. Every planted test first holds the real program to
the same judgement, which must pass.

| ID | File (tests) | What it asserts, and the wrong program it fails on |
|---|---|---|
| AC1 `#928.a4a894ab` | `ac1-flyby-doppler.test.ts` (2) | At 30 and 144 frames a second, emitter kart's block at 100 m closing reads 343 ÷ 313 (1.0958) within 0.5% and at 100 m leaving 343 ÷ 373 (0.9196) within 0.5%; every block's pitch is the same at both rates. `doppler_from_frame_delta`: fails at each rate, naming the block |
| AC2 `#928.95f1aa28` | `ac2-seek-equals-play.test.ts` (2) | Doppler and zones read on; each of 20 sampled seeks hashes as playing. `doppler_read_restarts_at_seek`: fails naming the seek |
| AC3 `#928.8dc440c5` | `ac3-listener-on-item.test.ts` (2) | With `listener: {item: hero}`, emitter chime's every block reads gain 0.5 within 0.0005 and pan −1, its right channel silent; with `listener: camera`, gain 0.158 within 0.0005. `listener_stays_camera`: fails naming emitter chime |
| AC4 `#928.c528987c` | `ac4-cave-zone.test.ts` (2) | Voice 0 sends −6.0 dB to `cave`, voice 1 −12.0 dB, each within 0.1 dB in every block, voice 2 nothing, and none sends to another bus. `zone_tests_listener_position`: fails naming the voice 2 m inside |
| AC5 `#928.a07af53a` | `ac5-web-player.test.ts` (1) | The app's readings are read (pitch other than 1); then `BLOCKED` naming the #172 core slice and the missing `probe()` key |
| AC6 `#928.d96feebb` | `ac6-budget.test.ts` (3, timed) | `budgets.json` holds a task naming the ID, valid against the merge base's; the added time is under 0.5 ms a block (`PASS` from `judgeLimit`); `doppler_and_zones_each_sample` reads `FAIL` |

Test count: 2 + 2 + 2 + 2 + 1 + 3 = 12.

## BLOCKED

Criterion 5: the issue and its comments say `probe()` "has no reading key" and name none, and the #172 core slice
has not landed. The question, once: which `probe()` key answers the web player's block readings (`pitch` and `sends`
per voice per block), and how is the document opened in the web player in headless Chrome for this suite? Until the
issue names it, `ac5-web-player.test.ts` reads `BLOCKED` (or fails earlier, while the app's readings are missing).
