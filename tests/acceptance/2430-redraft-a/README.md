# #2430's AC6, its clip half, drafted blind (redraft a)

Criterion `#2430.45a194d1` (AC6): "Budgets, on the reference Mac in the local preflight, compared with the merge base:
keying and registering a 145-frame clip of 720 px takes under 60 s off the UI thread (drafted), and a drawing job with
no `motion` gains no work". The ID is the first 8 hex digits of the SHA-256 of that text (trimmed, whitespace
collapsed, `- [ ] ` dropped), recomputed from the issue as it reads now.

This redraft holds the clip half: under 60 s to key and register a 145-frame 720 px clip. The other half (a drawing
with no motion gains no work) is not here. The merge base has no `motion`, so the 60 s is an absolute limit, as the
criterion states it.

Drafted at base `b12478e071`, by a job that saw no implementation of #2430.

## What was read

- The issue (`gh issue view 2430`) and `node scripts/design-section.mjs --issue 2430`: Blocks for plug-ins that do
  real work, Generation job (with its As built notes for #125, #2373, #2427 and #2429), Image `image@1`: video frames,
  and Check input: pixel kinds.
- `AGENTS.md` (Proof) and the coordinator's surface brief for this redraft.
- For surfaces only, at the base: `../125/jobs/helpers.ts` (`openWorld`, the loopback provider and `provider.script`,
  `job`, `stored`, `file`, `defaultScript`, `meshArgs`), `../1923/helpers.ts` (`Mcp`, `outcomeOf`), `../325/helpers.ts`
  (`childEnv`, `own`, `run`), `../161/helpers.ts` (`encodePng`), `../2429/` (a drawing suite on the same job and its
  AC5 budget), `../125-redraft-ac17a/` (a budget judged with `judgeLimit`), `../501/helpers.ts`, `scripts/benchmark.mjs`
  (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `packages/jobs/meshgen/` (the drawing kind's schema, which
  refuses any param it doesn't name, the tool's poll wait and its `timeout_s: 900`, `drawing.fringe` and
  `drawing.reference`), `packages/extension-host/src/jobs.ts` (a tool's run timeout), `packages/hub/src/mcp.ts`
  (`answerWaitMs`), `packages/hub/src/codex-settings.ts` (`toolTimeoutS`, `CODEX_HOME`), `packages/hub/src/reply-fit.ts`
  (deep_job replies are not sized), and `crates/deep-codecs` (the encode job deep-show's `encode-tool` runs).

## Criterion → test → twin

| AC | ID | Test (`ac6-clip-keying-budget.test.ts`) | Planted twin |
|---|---|---|---|
| AC6, clip half | `#2430.45a194d1` | `AC6 #2430.45a194d1 a drawing with motion keys and registers a 145-frame 720 × 720 clip into a 740 × 640 flipbook in under 60 s, from the clip's last byte at the provider to deep_job's reply, five runs after a warm-up` | `AC6 #2430.45a194d1 planted clip-key-slow, which waits 0.5 s after keying each frame, reads FAIL against the 60 s budget` |

The file's first test, `AC6 #2430.45a194d1 the timing world's client gets deep_job's reply past deep mcp's 55 s
wait: ...`, holds the world the other two need (below).

## What the tests hold

**Reading a reply past 55 s.** At the base, `deep mcp` answers a tools/call the hub hasn't answered within 55 s as
unavailable ("The DeepBuild hub is unreachable (it did not answer in time)"), for every client but one whose name holds
`codex`, whose wait is the larger of 55 s and `tool_timeout_sec` under `[mcp_servers.deep]` in `$CODEX_HOME/config.toml`
(`packages/hub/src/mcp.ts`, `answerWaitMs`). The planted program's runs take over 72 s, and a correct one may take
close to 60 s, so every timed run goes through a second `deep mcp` in the world's temp HOME, initialized as
`codex-mcp-client`, with `CODEX_HOME` set to `<home>/.codex` and `tool_timeout_sec = 1000` written there. The first
test shows it on the base: one mesh job whose provider answers `running` twice with `Retry-After: 35` (the tool waits
70 s) is asked through the plain client of 125's world and another through this client, at once; the plain one must
answer "did not answer in time" no sooner than 55 s, and this one `done` after more than 55 s.

**The clip.** The still is a 740 × 640 RGBA PNG: transparent, with a body of 200 × 460 px at (270, 100) in outline
`(100, 60, 30)`, a field of 160 × 420 px at (290, 120) in grey `(196, 196, 196)` and a face of 120 × 100 px at
(310, 140) in skin `(230, 190, 160)`; none leans to magenta, so the key stays `#ff00ff`. Placed at scale 0.8 and
offset [64, 40] on a 720 × 720 ground of `(255, 0, 255)`, every edge falls on a multiple of 8 px. Each clip is 145
frames at 24 fps (`duration` 6), made by `target/debug/deep-show encode-tool` (the platform's H.264 encoder, tagged
BT.709 limited range, which the I420 frames are written in): frame k is the placed still moved by
`dx = 8 · round(2 · sin(2πk / P))` px and `dy = −8` px where that sine is over 0.5, else 0, so frame 0 is the placed
still and the figure keeps its area and stays far from the border. Each run's clip has its own period P (20, 22, …,
30), so no two runs deliver the same bytes. A probe at the base decoded such a clip with deep-show's decode worker:
ground, outline, grey and skin came back within 3 of each channel, with sharp edges.

**A run.** `deep_job {op: run, kind: drawing, tool: gen-hosted@1.0.0, params: {prompt, frames: 145, size: [740, 640],
motion: {action, loop: false, duration: 6}}, inputs: [{name: reference, path: <the still>}]}`, each run with its own
prompt, so its own key. The provider answers that run's `POST /v1/draw` with one file, `clip`, and fails any other
call. A run must end `done`, with one `POST /v1/draw` of its own (no cache hit), one download of `clip`, outputs
`frame.0` … `frame.144` all in the evidence store, `frame.0` and `frame.144` PNGs of 740 × 640, and a `clip` output
whose hash is the delivered clip's. Its reading is the seconds from the provider's sending the clip's last byte to
deep_job's reply.

**The judgement.** One warm-up run, then five, with `idleMark()` before and `idleSince()` after each and the
1-minute load at each run's start and end, judged by `judgeLimit({limit: 60, runs, fingerprint, loads, idle})`. FAIL
fails; anything but PASS throws `INCONCLUSIVE: ...`, never a pass (off the reference Macs, on battery, Low Power Mode,
a thermal state not nominal, or a run that left under one core idle). The twin opens its world with
`DEEP_HUB_PLANT=clip-key-slow` and must read FAIL; PASS fails it, and anything else is INCONCLUSIVE.

**Off the UI thread.** The world has no app: the job runs in the hub, its sandboxed tool and its decode worker, so
nothing of it can run on a UI thread, and the reading is that work's wall time.

## Surfaces invented beyond the brief

- The reading's span: from the clip's last byte leaving the provider to deep_job's reply. deep_job shows no boundary
  between keying and registering and what follows them (the clip's readings, #125's output checks on 145 frames, the
  store), so the span holds all of it and bounds keying and registering from above.
- `frames: 145` in the params, the clip's frame count.
- A `clip` output whose hash is the delivered clip's (the brief names the output `clip`).
- Codex's client name `codex-mcp-client` and `tool_timeout_sec` are the base's own surfaces, used here to read replies
  past 55 s.

## Planted program the work must add

- `clip-key-slow` (the brief's): the hub's `DEEP_HUB_PLANT` reaches the tool, which waits 0.5 s after keying each frame
  of a clip, 72.5 s over 145 frames. The hub refuses to start on a name its plant list (`packages/hub/src/plant.ts`)
  doesn't hold, so it joins that list. The tool's `timeout_s` (900 s at the base) must outlast a planted run.

## How to run

At the base, `npm ci`, then `scripts/lease npm run build --workspaces`, with `target/debug/deep-show` built, then:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2430-redraft-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`BASE-FAILURE.txt` records the run at the base.
