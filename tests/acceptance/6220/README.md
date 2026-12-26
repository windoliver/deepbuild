# Acceptance tests for #6220: the web player holds the frame of a piece's last flick

Written first, blind, from issue #6220, the docs and the base commit `19e3a414dd`, by a job that never saw an
implementation. No other branch, pull request, worktree or stash was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #6220 (`gh issue view 6220`). It links no design section. Criteria, with IDs by `scripts/proof-change.mjs`'s
  rule:
  - `#6220.4236b23d` In the web player, a 1 s piece whose 1 s clip slides a box, played to `ended`, holds the picture
    of its last flick, and so does a seek to `duration`. A planted player that stops at the span shows the box back at
    its own place and fails.
  - `#6220.a4b484cb` A piece whose logic or physics takes its last step at exactly its span still takes it: `probe()`
    names the same last step and step hash as before. A planted player that stops the steps one flick early too fails,
    naming the step.
- `docs/canvas-primitives.md`: Clip, Placement (active on `[start, start + span)`), Export: web player.
- At the base, for names and shapes only: `crates/deep-player/web/element.js` (the clock, `ended`, seeks, `probe()`),
  `crates/deep-player/src/play.rs` (`frame`, `probe`), `crates/deep-player/src/page.rs`, and the suites `172/`,
  `5392/`, `5739-redraft-b/` and `6006-redraft-a/`.

## The surface

`deep-show` (`--no-default-features --features full`, #169's build) presents each document and exports it with
`video.codec: web` (#172's `exportOnce`); the bundle is served and played in headless Chrome with WebGPU (#172's `play`).

- `held-picture.test.ts` (`#6220.4236b23d`): a 2D film, 320 × 180, 1 s at 60 steps a second, whose box (`rect@1`,
  20 px, its own x 20 px) a 1 s clip placed at 0 s slides from x 100 px to x 280 px. The player's canvas is read with
  `toDataURL` in the task that draws it, as #5392's suite reads it: in the `ended` listener after `play()` from 0, and
  right after a seek to `duration` and to the last flick (`1 − 1/705,600,000` s). The box is found as the pixels that
  differ from the corner's colour. Played to ended and sought to duration, it must stand where the last flick shows it,
  at the clip's last key (280 px). Its planted twin is the picture a player that stops at the span shows: the same piece
  without its clip, played to ended, where the box stands at its own place; the same judge must fail it, naming the own
  place. If the canvas reads back with no pixel set, the test answers BLOCKED.
- `last-step.test.ts` (`#6220.a4b484cb`): a 3D scene of 1 s with a physics world (a ball falling onto a floor) at 60
  steps a second, so it takes its 60th step at exactly the span. The criterion says logic or physics; physics alone
  keeps the suite to one binary (a logic program would need #533's `deep-logic` build for its layout). One
  `deep-show run` presents it, asks the app's `physics_bake` (61 hashes, steps 0 to 60), and exports it. Played to
  ended and sought to `duration`, `probe()` must name step 60 and the world's hash at step 60, as the app names it and
  the base player names it. Its planted twin is the probe of a player one flick early (a seek to the last flick): it
  must fail, naming step 59.

## Run it

Needs Node 24, `npm ci`, the player sets laid (`git fetch origin 'refs/player/*:refs/player/*'` and
`node scripts/player-sets.mjs`), and Google Chrome with WebGPU. On the Spark, set
`CHROME_BIN=/usr/bin/google-chrome DISPLAY=:10 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus`.

```sh
scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --no-file-parallelism --root tests/acceptance/6220 --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6220/tsconfig.json
```

Each file builds `deep-show` again in its `beforeAll` (#169's `useShow`), which finds it built when the build above
used the same `CARGO_INCREMENTAL` and `CARGO_PROFILE_DEV_DEBUG`. The folder runs alone (`lane.json`).
`BASE-FAILURE.txt` has the run at the base.
