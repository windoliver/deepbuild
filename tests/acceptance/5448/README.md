# Acceptance tests for #5448: one playback loop in `<deep-player>`

Written blind at base `eeaf0d91bf` from the issue, `docs/technical-design.md` (Export, the canvas core), and
`docs/canvas-primitives.md`'s "Export: web player". Also read: `AGENTS.md`, `docs/parallel-proof.md`, and, only to
find the surfaces, `crates/deep-player/README.md`, `crates/deep-player/web/element.js`, deep-show's web export
(`crates/deep-show/src/export/web.rs`, `index_html`), the #172 suite (its helpers export a piece and drive Chrome over
DevTools) and #541's twins. No other branch, worktree, PR or session was read. Every expected value comes from the issue
and the design. None comes from what the base does.

## The criteria

| ID | Test | What it asserts |
| --- | --- | --- |
| `#5448.a081f275` | `c1-one-loop` "two consecutive play() calls…" | One `play()`, then two consecutive `play()` calls: at most one `timeupdate`, one animation-frame request and one pad poll in each animation frame, and updates in at least half the frames. After two calls the piece plays to its end with exactly one `ended`, `currentTime` equal to `duration`, and `paused` true. |
| `#5448.a081f275` | `c1-one-loop` "a pause and resume within one frame…" | `pause(); play()` between two frames, and again inside a frame callback: one update, one frame request and one pad poll per frame. |
| `#5448.cf434541` | `c2-stop-and-remount` "a paused, ended or detached player…" | Over 30 frames, a paused player, an ended player and one detached while playing each make no `timeupdate`, no `requestAnimationFrame` call, no GPU queue submit and no pad poll. The paused clock holds. The same element reattached is `ready` and plays at one update per frame. |
| `#5448.cf434541` | `c2-stop-and-remount` "removing and reattaching the same element five times…" | After each of five removals, `document` and `window` hold no input listener: no pointer, mouse, key, touch, wheel, click, context-menu or gamepad listener (DevTools `DOMDebugger.getEventListeners`). Remounted, they hold the same input listeners as at the first mount, and each mount plays at one update per frame. |
| `#5448.cf434541` | `c2-stop-and-remount` "with a frame already queued…" | The issue's late-callback case. During steady playback, so one frame is already queued, it runs `pause()`, remove, reattach and `play()` in one task. The old callback then runs before the new one. For the three display frames after that, each frame has at most one `timeupdate`, one frame request and one pad poll. Each frame also has no more GPU submits than a frame of steady single playback, and an update arrives. The 30 frames after give one update per frame. |
| `#5448.a0535cd7` | `c3-time-and-stage` | At ready: `currentTime` 0, `paused`, stage `opening`, `duration` 16. `play()` from the start runs until the clock reads at least 1 s. The clock must have moved by the elapsed frame time, and the stage, the `stagechange` list and `paused` must be what the time read gives. `pause()` holds the clock for 90 frames. Setting `currentTime = 11.5` while paused reads 11.5 on stage `summit` with one `stagechange`, and it holds. `play()` then runs until the clock reads at least 12.25 s. It must resume from 11.5 by the elapsed frame time, never adding the paused span, with the stage and stage changes the time read gives (`descent`, once, unless the piece ended). |

These documented behaviours back the assertions:

- Members, events and `currentTime`: "setting it seeks".
- A paused or ended player "draws nothing until play, a seek or a resize".
- The player "requests no animation callback while none of those is pending".
- The element "can be mounted again and again with nothing left behind".
- While silent, the display clock advances by elapsed host time.

## How it measures

Each test exports #172's piece with stages (`stagesDoc`, read only: a 16 s 2D film with stage markers at 0, 4, 8 and
12 s) with `deep-show` (`exportOnce`), serves it, and opens it in #172's headless Chrome with WebGPU. Before the page
loads again, an init script (`Page.addScriptToEvaluateOnNewDocument`, then a reload) installs four things:

- It keeps its own frame loop on the original `requestAnimationFrame`. That loop numbers the display frames.
- It wraps `requestAnimationFrame`, `navigator.getGamepads` and `GPUQueue.prototype.submit` to count calls. It records each call against the timestamp of the animation frame it happened in.
- Once the player is ready, it listens on the element itself for `timeupdate`, `ended` and `stagechange`, so a detached element is still heard.
- It records each event against the same frame timestamp.

Counts are taken only over frame windows that hold no seek and no load. The tests act between two frames, in a message
task after a frame's callbacks, or inside a frame, after the counting loop's callback. They read the element only
through its public members. To add the init script and query listeners, the helper reaches the DevTools session of
#172's `Tab`.

## Twins

The base should fail every `#5448.a081f275` and `#5448.cf434541` test at an assertion: there, each `play()` asks for a
frame and each tick asks for another, and a detached element keeps ticking and keeps its `document` listeners. The
`#5448.a0535cd7` test should pass on the base. Its twins in `twins.json` (line form, laid on the change's
`crates/deep-player/web/element.js`) each fail it:

- `seek-floors-time`: a seek floors the time, so `currentTime = 11.5` reads 11.
- `stage-before-its-time`: a stage starts only after its time, so the stage at 0 s is null.
- `resume-counts-paused-time`: `play()` doesn't restart the frame clock, so the first tick counts all the time since
  the last one (or since load).

Each twin edits one line the base holds once: in `#seek`, in `#draw` and in `play()`. If the change rewrites that line,
the twin goes stale and the lane says so.

## Run

Needs a Rust toolchain, `npm ci`, the player sets laid from `refs/player/*` (`git fetch origin '+refs/player/*:refs/player/*'`
in a fresh clone), Google Chrome at its default path or `CHROME_BIN`, and a Chrome that gives a WebGPU adapter headless.
Without that adapter the run is `BLOCKED:`, never a pass. Each file builds `deep-show` once in `beforeAll` with
`cargo build --locked --bin deep-show --no-default-features --features full` (through #169's helpers, honouring
`CARGO_TARGET_DIR`). The run needs no other package.

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5448 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5448/tsconfig.json
node scripts/comment-ratchet.mjs && node scripts/wait-ratchet.mjs && node scripts/twins-lint.mjs
rm -rf tests/acceptance/5448/node_modules
```

The suite runs alone (`lane.json`, shared: the GPU). It measures frame counts, not durations. No assertion compares
a wall-clock time. The time-advance checks compare the player's clock with the timestamps of the animation frames it
ran on, within 0.05 s plus 10 %. No expectation depends on the frame rate. A wait for a time or an end is bounded by frames (6000), not seconds. A window that reaches `ended` counts updates only up to that frame. Every play in a window starts at 1 s of the 16 s piece. The stage expected after a play is the stage of the time read, and the stage changes expected are the stage starts crossed.

Each test opens its page through `withPage`, which closes Chrome and the server in a `finally` inside the test. No hook closes pages, so setup and teardown stay within Vitest's default hook timeout. The proof lanes run with `vitest run --no-file-parallelism <file>` and no config.

**Safety.** The bundles, Chrome's profile and the binaries go in temporary folders, which are removed after the file.
Chrome and the file server are children of the test, stopped by their PIDs. The only network is loopback.
