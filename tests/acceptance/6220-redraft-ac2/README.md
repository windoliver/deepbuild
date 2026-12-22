# #6220, second criterion, redrafted blind: the last step at exactly the span

A blind redraft for one criterion of issue #6220, written at the base `19e3a414dd` by a job that saw only the
criterion, one sentence of the issue's context, `AGENTS.md`, the design and the code at the base. It read no other
suite for #6220, no branch, pull request or comment about it. Nothing here was run: the job was told to run no build,
test or browser, so there is no base run to show.

The criterion, `#6220.a4b484cb`:

> A piece whose logic or physics takes its last step at exactly its span still takes it: `probe()` names the same last
> step and step hash as before. A planted player that stops the steps one flick early too fails, naming the step.

The context sentence: "A piece that doesn't loop ends in the web player on the frame at exactly its span, one flick past
the last one its placements cover. A placement is active on the half-open [start, start + span)."

## Files

| File | What it is |
|---|---|
| `last-step.test.mjs` | the criterion's test, named `#6220.a4b484cb …`: the checkout's export, played in Chrome |
| `planted.test.mjs` | the planted twin, run by the suite itself through the same judge |
| `twins/element-frames-one-flick-early/lines.json` | the twin's wrong lines (design: Wrong programs) |
| `twins.json` | names that twin for `#6220.a4b484cb`, so the proof's before lane lays it over a change too |
| `helpers.mjs` | the piece, the builds, the export, the scratch copy, Chrome and the judge |
| `lane.json` | alone (`shared:` the GPU and a cargo target folder), both files slow |

## The piece

A 2D film of 2 s at 60 frames a second, 320 × 180, that doesn't loop: a camera, two rectangles, a driver, a slider
`move` and one logic item, `ticker` (`logic@1`, `step_rate: 60`, reads `move`, writes `count`, an i32). Its program is
written in the test as WebAssembly bytes: each step adds 1 to `count`, at the offset `deep_query`'s logic read gives for
it. The input track is empty. 2 s at 60 steps a second is 120 steps; the piece's step is 11,760,000 flicks and its span
1,411,200,000, so step 120 is taken at exactly the span and one flick earlier only 119 have run.

## What is asserted

`last-step.test.mjs` builds the checkout's `deep-show`, and in one `deep-show run` shows the piece, asks the app's
`logic` call for its 120 steps on the empty track and exports it with `video.codec: web`. It serves the bundle on
127.0.0.1, opens it in headless Chrome with WebGPU, waits for `ready`, then in the page sets `currentTime = 0`, calls
`play()`, waits for the element's `ended` event and reads `probe()`; then sets `currentTime = 0`, sets
`currentTime = duration` and reads `probe()` again. The judge, `lastStepFailures`, must return no failure:

- `ended` fired within 120 s of `play()`, else `the player fired no ended within 120 s of play()`;
- after `ended` and after the seek, `probe().step` is `120`, else
  `<when>: probe() names step <n>, not the piece's last step 120, which its logic takes at exactly its span of 2 s`;
- after `ended` and after the seek, `probe().step_hash.ticker` is the hash the app's `logic` call names for its row 119,
  the 120th step (`steps[119].hash.ticker`), else
  `<when>: probe() names the step hash <h> for the logic item ticker, not <app's>, the app's for step 120`.

`<when>` is `after playing to ended` or `after a seek to duration`. The step, 120, is the criterion's own value for this
piece; the hash comes from the app, never from the player under test (design: `probe()` reads the step hashes the app
reads). The fixture is held to two things first: the app's call replays 120 steps, and its hashes for steps 119 and 120
are two different strings, so a player one step short names another hash.

`planted.test.mjs` asserts that the planted player's bundle holds the wrong line in its element script, and that the
same judge returns exactly these four failures for it, in this order, with `<e>` the app's hash for step 119
(`steps[118].hash.ticker`):

1. `after playing to ended: probe() names step 119, not the piece's last step 120, which its logic takes at exactly its span of 2 s`
2. `after playing to ended: probe() names the step hash <e> for the logic item ticker, not <app's>, the app's for step 120`
3. `after a seek to duration: probe() names step 119, …`
4. `after a seek to duration: probe() names the step hash <e> …`

## The wrong program

`twins/element-frames-one-flick-early/lines.json` changes one line of `crates/deep-player/web/element.js`, the web
player's element, in `#draw()`:

```
-    this.#player.frame(this.#t);
+    this.#player.frame(Math.min(this.#t, this.#duration - 1 / 705600000));
```

The planted player never asks its core for a frame later than one flick before the span, so at `ended` and at
`duration` its core has run 119 steps: it stops the frames one flick early and the steps with them.

It is a real player, built and run, not a reading of the right player in another state. `planted.test.mjs` makes a
scratch copy of the checkout as it is on disk (every file `git ls-files --cached --others --exclude-standard` lists,
through a scratch repository at `<tmp>/deep-6220-redraft-ac2/tree` whose alternates name the checkout's objects, which
it only reads), lays the wrong line there, builds that tree's `deep-show` into `<tmp>/deep-6220-redraft-ac2/target`
(kept between runs), and exports and plays the piece with it. `deep-show` embeds `element.js` when it is built and the
export writes the element with its own integrity, so the bundle is whole and Chrome loads it as it loads any export.
Nothing is written in the checkout.

A find that no longer matches one place in the checkout's `element.js` stops the test `BLOCKED: the planted wrong
program … does not apply`; the twin's lines are then written again by a blind redraft.

Why the element and not a planted WebAssembly core: a planted core needs the three player sets rebuilt in release for
wasm32 (`scripts/player-wasm.mjs`, with wasm-bindgen and clang) and then `deep-show` rebuilt around them, in the same
scratch copy. That is feasible, and far heavier; the element is the smallest part of the web player whose change makes
a wrong player that truly runs in an exported bundle. What this twin does not reach: a core that itself drops the step
while its element still asks for the frame at the span. The judge reads only `probe()`, so it would name that player's
step the same way, but no such player is run here.

## Run it

Needs Node 22 or later, git, the pinned Rust toolchain, the checkout's `refs/player/*` (deep-show's build script lays
the player from them), and Google Chrome with WebGPU headless (`CHROME_BIN`, else its macOS path or
`/usr/bin/google-chrome`; on Linux the suite adds `--enable-features=Vulkan`). No `npm ci` is needed. Alone, one file
at a time, from the checkout's root, the same commands at the base, at a later main and at a fix:

```sh
git fetch origin '+refs/player/*:refs/player/*'
node scripts/throttle.mjs test --wait 240 -- node --test --test-concurrency=1 tests/acceptance/6220-redraft-ac2/last-step.test.mjs
node scripts/throttle.mjs test --wait 240 -- node --test --test-concurrency=1 tests/acceptance/6220-redraft-ac2/planted.test.mjs
```

`last-step.test.mjs` must pass at the base and at a fix. `planted.test.mjs` runs the wrong program: it passes when the
judge rejects the planted player with the four failures above. Laid over a checkout by the proof's before lane (through
`twins.json`), the same wrong line makes `last-step.test.mjs` itself fail at its assertion with those four failures.

Each file runs `cargo build --locked --bin deep-show` through `scripts/lease`: the checkout's into its own target
folder, the scratch copy's into `<tmp>/deep-6220-redraft-ac2/target`, a full cold build the first time (tens of GB).
No grant from the throttle is `INCONCLUSIVE:`; a build that fails, no Chrome, no DevTools port, or a page sent to the
fallback page for want of a WebGPU adapter is `BLOCKED:`; neither is a pass. Chrome runs in a process group of its own
and the server as a child process, both stopped by PID. Each test's limit is 3 h.

## Not covered

- **Physics.** The criterion says "logic or physics"; only a logic item is played. A world's last step is not read.
- **"As before", against the merge base's player.** The step is held to 120 and the hash to the app's, which the
  design says the player's is; the merge base's bundle is not exported and compared.
- **The player the checkout's source would build.** The export ships the player sets `sets.json` names. A change to
  the core that doesn't rebuild them leaves this suite reading the old core.
- **A planted WebAssembly core** (above), pieces that loop, a piece whose span is not a whole number of steps, and
  every frame or pixel: the issue's other criteria.
- **No run.** Neither file has been run, at the base or anywhere; the fixture's document follows #1041's piece and
  #172's program shape, which run at the base, but this piece itself is unproven until its first run.
