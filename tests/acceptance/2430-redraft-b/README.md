# #2430's AC6, its clip half, drafted blind (redraft b)

Criterion `#2430.45a194d1` (AC6): "Budgets, on the reference Mac in the local preflight, compared with the merge base:
keying and registering a 145-frame clip of 720 px takes under 60 s off the UI thread (drafted), and a drawing job with
no `motion` gains no work". This redraft holds the clip half only. The other half (a drawing with no motion gains no
work) is not here. The merge base has no `motion`, so the 60 s limit is absolute, as the criterion states it.

Drafted at base `b12478e071`, by a job that saw no implementation of #2430.

## What was read

AGENTS.md (Proof); issue #2430 and its criteria; `node scripts/design-section.mjs --issue 2430` (Blocks for plug-ins
that do real work, Generation job, Image `image@1`: video frames, Check input: pixel kinds); the owner's surface brief
for this redraft. Base code and tests for surfaces only: `../125/jobs/helpers.ts` (`openWorld`, the loopback provider,
`file`, `stored`, `meshArgs`), `../125/jobs/gltf.ts`, `../125/jobs/judges.ts`, `../125-redraft-ac17a/`, `../2429/`
(its helpers' figure colours and `inconclusive`, its budget test), `../161/helpers.ts` (`encodePng`),
`../1923/helpers.ts` (`Mcp`, `outcomeOf`, `beginJob`), `../325/helpers.ts` (`childEnv`, `own`), `../2140/` (driving
deep-show's `encode-tool`), `scripts/benchmark.mjs`, `scripts/lanes.mjs` and `scripts/alone-lint.mjs` (lane files),
`packages/jobs/meshgen/` (the drawing kind's params, the hosted tool's polling), `packages/hub/src/mcp.ts` and
`packages/hub/src/codex-settings.ts` (`answerWaitMs`, `toolTimeoutS`), `crates/deep-codecs/src/lib.rs` and
`crates/deep-codecs/src/apple/encoder.rs` (the encode op: I420 in, BT.709 limited-range H.264 out).

## Criterion → test → twin

| Criterion | Test (`ac6-clip-budget.test.ts`) | Twin |
| --- | --- | --- |
| `#2430.45a194d1`, clip half | "a drawing with motion whose provider delivers a 145-frame 720 × 720 H.264 clip stores its flipbook under 60 s …": five runs after a warm-up, judged by `judgeLimit` | `clip-key-slow` (the hub's `DEEP_HUB_PLANT`, waits 0.5 s after keying each frame, so at least 72.5 s): "planted clip-key-slow … reads FAIL against the 60 s budget" |

A third test, "the suite's Codex-named deep mcp client … gets the reply of a deep_job call that runs past 55 s", proves
the world, not the work: at the base `deep mcp` answers any call it hasn't answered in 55 s as unreachable, for every
client but Codex, whose wait is the larger of 55 s and its `tool_timeout_sec` (`packages/hub/src/mcp.ts`,
`answerWaitMs`). The twin's runs take over 60 s, so the suite drives deep_job through a second `deep mcp` whose
initialize names a client `codex-acceptance-2430`, with `CODEX_HOME` set to the test HOME's `.codex`, whose
`config.toml` gives `[mcp_servers.deep] tool_timeout_sec = 900`. That test holds a mesh run 60 s at its provider
(Retry-After 60) and passes on the base; it also logs what the plain client got for the same call.

## The test

One world per test: a real hub with `deepbuild/meshgen` installed from a copy of `packages/jobs/meshgen` pointed at a
loopback provider, its secret given, and a standing rule for `gen-hosted@1.0.0` (125's `openWorld`), plus the
Codex-named client above. The still is a 740 × 640 RGBA PNG of a figure in #2429's colours (outline, grey coat, skin)
on transparent ground, so its key is magenta and it is placed at scale 0.8, offset [64, 40]. Each run:

- Before the run, the test draws 145 frames of 720 × 720 on (255, 0, 255): the still as placed, swaying side to side
  and hopping, its shift a multiple of 4 px, frame 0 unshifted; each take sways 4 px wider, so no two runs deliver the
  same clip. They are written as I420 (BT.709, limited range) and coded by `target/debug/deep-show encode-tool` into
  an H.264 MP4 at 24 fps (6 s), with no sound.
- The job is `deep_job {op: 'run', kind: 'drawing', tool: 'gen-hosted@1.0.0', params: {prompt, frames: 145,
  size: [740, 640], motion: {action, loop: false, duration: 6}}, inputs: [{name: 'reference', path}]}`, each take with
  its own prompt, so its own key.
- The provider answers only a POST /v1/draw with `motion` and size [720, 720], delivering one file `clip`; anything
  else it fails, naming what it got.
- A run counts only when it is done, the provider got one POST /v1/draw asking the motion, the clip was downloaded
  once, and outputs `frame.0` … `frame.144` are stored PNGs of 740 × 640 (no `frame.145`).
- Its reading is the time from the clip's last byte leaving the provider to deep_job's reply, in seconds: decoding,
  keying, registering, the clip's readings, the output checks and storing, every step after the provider's.

`judgeLimit` gets the five readings, this machine's `fingerprint()`, `idleSince` over each run and the one-minute load
at each run's start and end. FAIL fails; INCONCLUSIVE (off the reference Macs, on battery, Low Power Mode, a thermal
state not nominal, a run that left under one core idle) throws `INCONCLUSIVE:`, never passing. The twin's test fails
on PASS and throws `INCONCLUSIVE:` on anything but FAIL.

"Off the UI thread": the world has no app, so no UI thread runs; the time read is the hub's job, which runs in the
job's tool and the decode worker.

## Surfaces beyond the brief (mine)

- The Codex-named second client and its `config.toml`, above.
- The reading's start is the provider's last byte of `clip`, as 125-redraft-ac17a read storing; nothing in the brief
  names a finer mark of when keying starts.
- The params' `prompt` is required at the base; the test sends one with the motion.

## How to run

At the base, `npm ci` (or a copy of `node_modules`), `scripts/lease npm run build --workspaces`, and a built
`target/debug/deep-show`, then:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2430-redraft-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`BASE-FAILURE.txt` records the run at the base.
