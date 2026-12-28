# #1446's AC9, the budget, drafted blind (part B)

Written first, blind, at base `fe5c2e690bedc82f8401154dbf9e04985882cbdb`, by a job that saw only the issue, the design
and the base; no implementation of #1446 exists there. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1446's body: Scope, Fields, the nine criteria, Proof. Its one comment, an outside suggestion, is no requirement.
- `node scripts/design-section.mjs --issue 1446`: Generation job (`docs/canvas-primitives.md`); Blocks for extensions
  that do real work (Source and reading, Secret, Runner); Blocks for work on your other machines (GPUs on hosts).
- The owner's surface brief for #1446's blind parts (the `images@1` row, the route, its tools on `drawing`, made_by,
  the answer checks, the planted programs).
- AGENTS.md (Proof); `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `references`);
  `scripts/lanes-lists.mjs` (what a `lane.json` holds); `scripts/proof-change.mjs` (`criterionId`);
  `packages/hub/src/server.ts` (the event loop reads each line, a parser worker parses it, and a method the hub doesn't
  serve is refused on the event loop itself, with no call to the core); `packages/jobs/meshgen` (the `drawing` kind's
  params and outputs).
- For harness only, imported read only: `../../125-redraft-ac17a/` (the timed test this one follows),
  `../../125/jobs/helpers.ts` (`openWorld`: a real hub in a temp home with `deepbuild/meshgen` installed, `deep mcp`
  for `deep_job`, `deep install`, `stored`), `../../325/helpers.ts` (`childEnv`, `own`, `sleep`),
  `../../1944/README.md`, `../../1944/helpers.ts` and `../../1944/fixtures/served.ts.fixture` (a package whose code calls
  `deep.registerModel(name, endpoint)` for each model its `probe.json` lists, read here as the package's `index.ts`),
  `../../1923/helpers.ts` (`outcomeOf`).

## Criteria

| AC | ID | File | Test | What it holds | Wrong program it fails on |
|---|---|---|---|---|---|
| 9 | `#1446.314aed33` | `ac9-budget.test.ts` | `AC9 #1446.314aed33 decoding and storing a 4 MB answer holds the hub's event loop under 20 ms: …` | five `drawing` runs on an `images@1` model, each with a 4 MB answer, each `done` with `frame.0` kept by hash as the fixture's PNG byte for byte, and the longest a line on the hub's socket waited for its answer over each, judged by `judgeLimit` against 20 ms | none is planted: the criterion names none (`twins.json`). A hub that decodes the answer, checks its pixels or hashes it on its event loop reads over 20 ms on each run and fails |

The ID is `#1446.` and the first 8 hex of the SHA-256 of the checkbox's text, trimmed and its whitespace collapsed,
as `criterionId` computes it.

## The test

`ac9-budget.test.ts`, one file, run alone (`lane.json`: timing). One world: `openWorld()` of #125's harness (a real
hub, `deepbuild/meshgen` installed, `deep mcp`), then:

- **The fixture** (`fixtures/images-server.mjs`, its own process on `127.0.0.1`): answers `POST
  <endpoint>/images/generations` with 200 and `{created, data: [{b64_json}]}`, the PNG an opaque RGB picture of noise
  of the size asked, drawn from the prompt, the seed and the size, so each prompt and seed has its own picture, and
  stored without compression so its bytes can't shrink. At 1024 × 1024 the PNG is 3,147,295 bytes and the answer
  4,196,443. It logs each call: the prompt, size, seed, steps, status, the answer's and the PNG's bytes, the PNG's
  SHA-256, and the clock when its answer began to leave and when its last byte had.
- **The model**: a package `acceptance/noise-pictures@1.0.0` with one `models` row, `{name: "noise", provider:
  "images@1", model: "noise-1024", license: "LicenseRef-acceptance-noise", sizes: [[1024, 1024]], timeout: 120,
  max_bytes: 16777216, concurrent: 1}`, no secret and no `usd` (a served model), `requires.preview:
  ["deep.registerModel"]`, its code calling `deep.registerModel("noise", "http://127.0.0.1:<port>/v1")`, installed
  with `deep install`. The world is open only once `deep_job`'s list names `noise@1.0.0` among `drawing`'s tools.
- **The probe** (`fixtures/loop-probe.mjs`, its own process): a cli connection on the hub's socket (`hello` with the
  hub's `control.token`) that sends one line at a time, a method the hub doesn't serve (`loop.probe`), the next as
  soon as the last is answered, and reports each line's send and answer times as it is answered. The hub refuses it
  on its event loop, so a line waits for its answer while the event loop is held. No timer paces it or its reports
  (the wait ratchet, `scripts/wait-ratchet.mjs`).
- **A run**: one `deep_job` `run` of `drawing` on `noise@1.0.0` with `{prompt, frames: 1, size: [1024, 1024], alpha:
  false}`, its own prompt each run, so its own key and its own picture. It must be `done`; the fixture must have had
  exactly one call for that prompt (no cache hit, no join), at 1024x1024 with an answer of at least 4 MiB; `frame.0`'s
  hash must be the fixture's PNG's, and the evidence store must hold it by that hash. Once the probe has had a line
  answered that it sent after `deep_job`'s reply, the run's reading is the longest round trip of the probe's lines in
  flight between the fixture's answer beginning to leave and that reply, in ms.
- **Judged**: one warm-up run, then five, with `idleMark()` before and `idleSince()` after each and the one-minute load
  at each start and end, through `judgeLimit({limit: 20, runs, fingerprint: fingerprint(), loads, idle})`. FAIL fails;
  anything but PASS (off the reference Macs, on battery, Low Power Mode, a thermal state not nominal, a run that left
  under one core idle, or five runs neither all within nor all over) throws `INCONCLUSIVE:`, never passing.

"Compared with the merge base": the merge base has no `images@1` provider, so no run there decodes an answer and there
is nothing to subtract; the 20 ms limit is absolute, as the criterion states it, as `../../125-redraft-ac17a/` reads
its own.

## Surfaces beyond the brief (mine)

- The reading of "holds the hub's event loop": the longest a line on the hub's socket waits for its answer, measured
  from outside by the probe above, with a method the hub doesn't serve (`loop.probe`), which the event loop refuses
  without the core. The window is from the fixture's answer beginning to leave to `deep_job`'s reply, so it holds the
  answer's receipt, its decoding and checks, and the storing of the outputs.
- "A 4 MB answer" is read as the answer's body, the JSON the fixture sends, at least 4 MiB (4,194,304 bytes), which
  is also at least 4,000,000.
- The package's id, the model's name, its provider-side `model`, its `license`, its `timeout` of 120 s, its
  `max_bytes` of 16 MiB, `concurrent: 1`, and the drawing params `alpha: false` and `frames: 1` are this job's choices.
- `deep_job`'s `op: "run"` and `op: "list"` are the base's (#125's harness calls it so).
- The fixture and the probe each run in a process of their own, so neither the test's nor each other's event loop is
  in the readings; both read the clock as `performance.timeOrigin + performance.now()`.

## How to run

`npm ci --ignore-scripts`, then `scripts/lease npm run build --workspaces`, then `scripts/lease cargo build --locked -p
deep-hook` (the hub's core doesn't start without it under the tree's own `target/`), then:

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1446/budget --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`BASE-FAILURE.txt` records the run at the base: BLOCKED, since that run had no deep-hook built, before the images@1
model's install.
