# #210's budgets, second blind redraft for #4688

One criterion, `#210.91594eec`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a
port delivers a step's entries within 2 ms of the step (p99), an each reading of 16 values adds under 0.05 ms a step,
and a piece with no port and only latest readings gains no work per frame".

## What was read

- Issue #210's body and issue #4688's body (the idle-unread rule: a timing run counts only on the cores it left idle).
- The design: `node scripts/design-section.mjs --issue 4688` (How we know version 0 works). #210 is closed, so the
  script prints no section for it; its Fields and criteria were read from the issue.
- At the base commit `a636fdc71`: `AGENTS.md`, `GLOSSARY.md`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`), `crates/deep-show/src/ports.rs` and the calls it parses, `crates/deep-show/src/main.rs`,
  `gate.rs`, `ring.rs`, `input.rs`, `track_call.rs` and `audio.rs` for the `run` scenario and its calls,
  `crates/deep-logic/src/lib.rs`, `track.rs` and `world/world_impl.rs` for `bake` and a reading's entries, the
  `COUNTER` program of `crates/deep-show/tests/logic_canvas.rs`, and, for conventions only, `tests/acceptance/1832/`,
  `533/` and `4236-redraft-ac6b/`. Nothing under any other `tests/acceptance/210*` folder was opened. The helpers are
  written here.

## What each test reads

- **The port's handoff.** `deep-show run` presents a piece whose port `synth` lists its `notes` control, installs the
  plug-in `test.synth` registering that port, loads 600 `notes` entries (one a step for 10 s), plays the piece from
  your press (gesture serial 1), Connects with that serial and reads `port`. Each of the 600 messages the plug-in
  received carries `delay_ns`, the hub's time from its step's run to the handoff. The reading is the p99 of the 600, in
  ms; five runs are judged by `judgeLimit` against 2 ms.
- **The each reading.** `deep-logic` bakes one piece over 1,200 steps on one track of 16 `reading:feed` values a step,
  once with `feed` delivered `each` (max_per_step 16) and once `latest`. The item counts the values it read, so the
  each side must read 19,200 and the latest side 1,200 before any time counts. The reading is the each bake's wall
  time less the latest bake's, a step, in ms; five runs are judged against 0.05 ms.
- **No port, latest only.** `deep-show run` plays a piece with no port and one `latest` reading for 10 s and reads
  `transport`: its frames, steps and `port_work`. `port_work` must be 0, and the three counts must equal those of the
  merge base's deep-show on the same scenario. The port fixture's `port_work` is read first and must be above 0, so the
  count is known to read. The merge base is `git merge-base HEAD origin/main`; when the checkout's `crates`, `vendor`,
  `Cargo.toml`, `Cargo.lock` and `.cargo` equal it, this checkout's deep-show is the merge base's, else it is built in
  its own worktree.

A timed run reads `INCONCLUSIVE` off the reference Macs, off mains power or Low Power Mode or a nominal thermal state,
or when any run left under one core idle (#4609's rule), and the test then throws `INCONCLUSIVE`, never passes.

## Planted twins

In `twins/`, in the line form of `tests/acceptance/1832/README.md`:

- `port_handoff_waits_3_ms`: the port's send waits 3 ms after its handoff timer starts, so every `delay_ns` is over
  2 ms and the first test fails.
- `each_reading_waits_200_us_a_step`: an each reading's step waits 200 µs, so the each bake is about 0.2 ms a step
  slower and the second test fails.
- `play_without_port_counts_port_work`: a play with no port counts port work every step, so the third test fails on
  `port_work`.

## How to run

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/210-redraft-4688-b
```

It must run alone (`lane.json`): it builds the release deep-show and deep-logic with `scripts/lease cargo build
--locked --release` and times them.
