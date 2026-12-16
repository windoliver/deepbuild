# Blind redraft: acceptance tests for #172, criteria 1 and 7 (`#172.36bfe3c1`, `#172.4780d9da`)

Written blind from issue #172's text, the design and the base commit `f98921218` ("Merge pull request #2636"), by a job
that never saw an implementation, a diff, a dispute or another draft of these tests. The implementing agent doesn't edit
these files (AGENTS.md, Proof).

**Not run.** No cargo, npm, vitest or Chrome was run (the brief forbids heavy runs on this Mac); no type check was run
either, since the base export has no `node_modules`. The base lines below are read from the base's code.

## What was read

- The brief, and `inputs/issue-172.md` (title and body).
- `AGENTS.md`; `docs/technical-design.md`: How we know version 0 works (Criteria to tests, both ways; Wrong programs;
  Dogfooding; Criteria with IDs and a trace), and in Verdicts "Fail before, pass after", "Failing on an assertion",
  and in the drafting job "Proven on the base".
- `docs/canvas-primitives.md`: Export (fields, receipt, semantics), Export: web player, Seam and backend, Logic
  `logic@1`, Logic: checkpoints and bake.
- `crates/deep-show` at the base, for surfaces only: `Cargo.toml`; `src/main.rs` (`answer`, `read_line`, `scenario`,
  the call list, `planted_named`); `src/export.rs` (`planted`, `Job::parse`, `Job::target`, `export_run`,
  `export_inner`); `src/planted.rs`; `src/physics.rs` (`physics_bake`) and `src/physics/derive.rs` (`parse`);
  `src/picks.rs` (the `logic` call).
- `scripts/benchmark.mjs` (`fingerprint`, the reference list); `tsconfig.json`, `package.json`, `vitest.config.ts`,
  the head of `tests/vitest-setup.ts`.
- Other suites as patterns only, nothing imported: `169/` (README, helpers: the DevTools driver, `deep-show run`),
  `190/` README, `533/` README, `522/` (README, helpers, `ac2-without-logic.test.ts`), `1918/`, `2009/` and `2010/`
  helpers (worlds, scenes, scenarios), `540/` (fixtures, programs, helpers heads), `544/` (the press control and its
  entries), `501/` helpers (`putEvidence`, `referenceMacProblem`).

One slip to disclose: a single `grep -l` ran in this session's own working directory instead of the base and listed
file names (no content) of that checkout's `tests/acceptance/*/fixtures.ts` and `helpers.ts`, among them names of `172`,
`172-oracle` and `1040` folders there. Nothing in them was opened or read.

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/172-redraft-5843b play.test.ts --testTimeout=3600000
node node_modules/vitest/vitest.mjs run --root tests/acceptance/172-redraft-5843b probe.test.ts --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/172-redraft-5843b/tsconfig.json
```

Each file builds `deep-show` once (`cargo build --locked -p deep-show --bin deep-show`, honoring `CARGO_TARGET_DIR`,
with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set) and runs `target/debug/deep-show` in place, so a
web export that finds its player beside the build works. Every `it` passes its own 3,600,000 ms timeout. Google Chrome
is `CHROME_BIN` or `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, run `--headless=new` with a
temporary profile in its own process group, stopped by that PID. The bundle is served by an HTTP server in the test
process on `127.0.0.1` (the index page `no-cache`, every other file a year's max-age, as the design's static host).
`lane.json` marks the folder `alone`.

Never a pass: off macOS arm64 a browser test is `BLOCKED` (the app's readings are compared on the reference Mac);
without Chrome, without a DevTools port within 60 s, or without a WebGPU adapter in headless Chrome, `BLOCKED`.
Each test calls the web export first, so at the base it fails on its assertion before any gate.

## The surface under test

`deep-show run` (#393's scenario: one JSON line in, `{"ok": true, "replies": [...]}` out), its scenario's `planted`
key, the export's bundle folder and receipt, and the page in headless Chrome over its DevTools protocol. **Every name
marked *(chosen)* is this job's**, the smallest the criteria need; the issue and design leave them open.

- **The web export**: `{"call": "export", "doc", "out", "video": {"codec": "web"}, "track": [Entry]}`. `out` is the
  bundle's folder, written whole or not at all; `track` *(chosen: Export's own `track` field)* is the recorded input
  track the bundle carries. Reply `{"outcome": "exported", "receipt"}`.
- **The receipt** adds *(chosen)* `files: [{path, sha256}]`, every file of the bundle by its `/`-separated path under
  `out` (`index.html` among them) and its SHA-256, and `player.files: [path]`, the paths of the player's own files (its
  WebAssembly module and whatever runs it), beside the design's `player: {core version, module-set digest, hash}`.
- **The page**: `index.html` holds one `<deep-player>` element *(chosen)* whose members are the design's: `ready`,
  `play()`, `pause()`, `currentTime`, events `timeupdate` and `ended`, and `probe()`. Setting `currentTime` seeks; the
  next `timeupdate` *(chosen)* fires once `probe()` reads the sought state. `ended` fires at the end of the 10 s span.
- **`probe()`** returns plain JSON *(shape chosen within the design's `{step, step_hash, checkpoint_hashes, backend,
  adapter, values by stable ID}`)*:
  - `step`: how many steps have run (the state after `step` steps);
  - `step_hash`: `{"physics": {<world ID>: hex}, "logic": {<logic ID>: hex}}`, the step hashes of the step that ended
    in this state;
  - `checkpoint_hashes`: `{"physics": {<world ID>: {"<step>": hex}}, "logic": {<logic ID>: {"<step>": hex}}}`, the
    full-state hash of every checkpoint at or before `step` (keys past `step` are never compared);
  - `backend`: a string naming WebGPU (`/webgpu/i`); `adapter`: the adapter, any JSON;
  - `values`: evaluated data by stable ID, at least each logic array `<logic ID>.<name>` and each data value
    `data/<name>`.
  Hashes are lower-case hex (16 to 64 digits); only equality is compared.
- **The app's own readings** *(chosen)*: a new `deep-show run` call `{"call": "probe", "doc", "steps": n, "track"}` →
  `{"ok": true, "probes": [Probe]}`, `n + 1` probes in `probe()`'s shape, `probes[s]` the app's state after `s` steps
  of the document played natively on the track, so `probes[s].step` is `s`.
- **The planted export** (settled since the base): scenario `planted: "web_probe_test_variant"`, an export that writes
  a test variant of the player that alone has `probe()`; at the base every new name answers `bad_input`.

## The lab (fixture, made at test time)

A 3D scene, 10 s at 60 fps: the world `lab` (rapier3d `=0.36.1`, 60 Hz, a 0.11 m ball on a floor, a checkpoint every
60 steps) whose input `kick` launches the ball at (2, 3, 0) m/s on each entry of the press control `kick`; the logic
item `score` (60 Hz, a checkpoint every 60 steps) reading `kick` and writing `points: f64`, the number of kick entries
it has read; the readout, a `text@1` counter of `data/points`, which a driver fills from `score.points`. Its program is
hand-encoded WebAssembly in `helpers.ts` (`scoreProgram`): memory of 2 pages, `init`, `step`, `reads_at` 1024,
`writes_at` 65,536; each step adds the read region's u32 count of `kick` entries to the f64 at `writes_at`. The
recorded track: 10 kicks at steps 15, 75, …, 555 (`{t, seq: 0, control: "kick", value: 1, writer: "you", player: 1}`),
600 steps in all. 20 sampled times: steps 0, 30, …, 570, each 15 steps from any kick, so the score there needs no
reading of which step an entry lands on.

## Tests

| Test | Criterion | What it asserts | Wrong programs it fails on |
|---|---|---|---|
| `play.test.ts` › playing the track gives the app's … at 20 sampled times | `#172.36bfe3c1` | the web export is exported; the app's run holds physics `lab` and logic `score` checkpoints at 60 … 540 and scores the kicks (`score.points` and `data/points` = kicks so far at each sampled step); in headless Chrome on WebGPU (`backend` /webgpu/i) the page plays the track to its end, recording `probe()` each frame; at the end every checkpoint's full-state hash, the step hashes and values equal the app's at that step; at each of the 20 sampled steps (first probe in [s, s + 29]) step hashes, values and checkpoint hashes equal the app's | the base (no web export: `unknown_target`); a player whose physics, logic or data part from the app's |
| `play.test.ts` › seeking equals playing | `#172.36bfe3c1` | a straight play to the end equals the app; in fresh pages, seeking to 2.25, 5.25 and 8.75 s gives the app's step hashes, values and checkpoint hashes there and the straight play's; playing on past the next checkpoint gives that checkpoint's full-state hash equal to the app's and the straight play's; a seek forward then back to 1.25 s equals the app and the straight play | the base; a seek that restores or steps differently from playing |
| `probe.test.ts` › the 600-step check reads … through probe() | `#172.4780d9da` | the bundle's every file matches the receipt's SHA-256 and nothing else is in it; in headless Chrome, 600 seeks (to (k + 0.5)/60 s) each followed by `probe()` read 600 distinct steps, each step hash and value equal to the app's; a second page plays to the end with no `probe()` call and reads it once: both runs hold every checkpoint 60 … 540 for both modules and their full-state hashes are equal, and equal to the app's; every file the page loaded is one the receipt lists with its bytes, every listed file was loaded, and nothing was asked of another origin | the base; a `probe()` that changes state; a player loading other bytes than the receipt names |
| `probe.test.ts` › a planted export … fails the bundle-hash comparison, naming the player file | `#172.4780d9da` | the shipped export's bundle matches its receipt; the export under `web_probe_test_variant` fails the comparison (each file against its own receipt, and the player's files against the shipped bundle's paths and hashes), and a failure names a path in the shipped receipt's `player.files` | the base; `web_probe_test_variant` |

## At the base (BASE-FAILURE, read from the code, not run)

```
#172.36bfe3c1 play.test.ts › playing the track …        FAIL helpers.ts:207 expect(outcome).toBe('exported'): got 'refused', {"code":"unknown_target","target":"web","codec":"web"} (export.rs export_inner: no export.target@1 entry "web")
#172.36bfe3c1 play.test.ts › seeking equals playing      FAIL helpers.ts:207 the same assertion, the same reply
#172.4780d9da probe.test.ts › the 600-step check …       FAIL helpers.ts:207 the same assertion, the same reply
#172.4780d9da probe.test.ts › a planted export …         FAIL helpers.ts:207 the same assertion, on the shipped export, before the planted one runs
```

The `deep-show` build and the first scenario (`deep_show` of the lab, then the export) run at the base; the export call
parses (`Job::parse` needs `doc` and `out`), and `Job::target` gives `web`, which the sealed `export.target@1`
registry doesn't hold. Were the lab itself refused at the base, the export would answer `no_revision` instead, failing
the same assertion. The app's `probe` call (an unknown call, `bad_input` at the base) is in a later scenario and isn't
reached.

## Decisions where the issue leaves a choice

- **The app's readings come from a new `probe` call of `deep-show run`**, in `probe()`'s shape, so the player and the
  app are compared field for field and step for step. The app is the native canvas core; the player is the same core
  built for wasm32 on WebGPU, so equal hashes say the web backends and the engine change nothing.
- **"On the reference Mac"** is this host as macOS arm64 (as #190's suite reads it), with the app and Chrome on the
  same machine; the base's list of reference models isn't checked, so a newer reference Mac isn't refused.
- **"Driven by a recorded input track"** is the export's `track`, the same entries the app's `probe` call plays.
- **"At 20 sampled times"** while playing: the first frame's probe at or after each sampled step, within 30 steps.
- **"Seeking equals playing"**: seeks in fresh pages, then playing on past the next checkpoint, compared by
  full-state hashes with the app and with the player's own straight play (the design: a seek across a checkpoint
  followed by play equals a straight run in full).
- **"Every step hash"** is read by 600 seeks, one a step, since real-time play can't promise a frame at every step;
  "a run without the calls" plays the whole track with no `probe()` call and reads `probe()` once, at its end.
- **"The bundle-hash comparison"** checks each file against its own receipt and the player's files against the shipped
  export's (one player build, so the planted export's player must be the shipped one's bytes at the shipped paths);
  "naming the player file" is a failure holding a path the shipped receipt lists in `player.files`.
- **The receipt's `files` and `player.files`** are this job's: the design says every file but the index page is
  stored under a name made from its SHA-256 but gives the receipt no file list.
- **The readout's value** is read as `data/points` in `values`; the drawn text isn't compared.
- **Fallback pages** are #1040's and left out: the export asks for `video.codec: web` with no `web` options.

## Not tested here

The other eight criteria; WebGPU's spec-default-limit adapter; link fragments; refusals; reproducible bundles across
machines; budgets; images; the taste call.
