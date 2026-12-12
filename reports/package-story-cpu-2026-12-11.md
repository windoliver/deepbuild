# What happens when you run `deep numbers`

On main, folding 9,000 events in one session used over twelve times the CPU of folding 18,000 events in 600 sessions. Repeated scans of the same session accounted for much of the difference. Follow one stop from the agent to the number you see.

1. [deep-hook](../crates/deep-hook) carries the stop to the [hub](../packages/hub/src/server.ts). The [gate runner](../packages/hub/src/gate-runner.ts) records the reply time, total hold and reasons in `stop.held`. A second stop can belong to the same turn. The time the agent spent working between the two stays out of the hold.
2. [The record](../packages/record) assigns log positions. [Numbers](../packages/hub/src/numbers.ts) uses those positions to catch up, associates runs with claims and sessions, and sends new events to [readings](../packages/readings). An event can arrive late. Within the session, events sort by timestamp, with log order breaking ties.
3. A hold belongs to the last model prompt at or before the **start** of the hold. For example, a prompt at 10 s, a hold from 12 to 20 s, and a second prompt at 15 s give the first turn 8 s. Looking only at the reply would charge the second turn. The reading's date is still 20 s.
4. [The hub](../packages/hub/src/hub-control.ts) serves the rows on `numbers.read`. The [CLI](../packages/hub/src/status.ts) formats them. [Search](../packages/hub/src/mcp-operations.ts) filters the event history by session before computing readings. A scoped search cannot safely reuse the full history's rows.

## Where the CPU goes

### Folding the record

The [workload](../benchmarks/readings-cpu.mjs) uses a prompt, a hold and usage for each turn. Each row below is one paired observation, main at `7fe43323b4` and the final change in separate Node 26.14.0 processes on macOS arm64. One-minute loads ranged from 64.4 to 65.1. The measurement sums user and system CPU around the fold and collection of the rows. It excludes input construction, preparing the previous state and hashing the result.

| Work | Main CPU ms | Final CPU ms | Reduction | Rows | Matching SHA-256 prefix |
| --- | ---: | ---: | ---: | ---: | --- |
| 600 sessions of 10 turns | 110.6 | 66.7 | 39.7% | 22,800 | `35feb4abb4a3` |
| One session of 3,000 turns | 1,394.2 | 30.4 | 97.8% | 9,008 | `6731a2ce7735` |
| Add turn 3,000 to that session | 1,220.7 | 9.2 | 99.2% | 9,008 | `6731a2ce7735` |

The full hashes of the ordered rows matched. A separate comparison of 500 generated histories covered tied timestamps, late events, repeated stop IDs, missing sessions and updates. Held time, full readings and updated readings all matched main.

1. The first change uses binary search for the prompt at the start of each hold, indexes the last reply by stop and turn, and advances one cursor through the history for review wait. In CPU profiles, the long fold went from 1,167 to 26 ms. Short sessions went from 101 to 104 ms.
2. The second change shares one ordered session across the five calculations of held time, budget cost, stale runs, loop holds and queue waits. In the same profile workload the short sessions took 66 ms and the long fold took 20 ms. Profile loads were 171–178, 33 and 52 respectively. The table uses the separate paired comparison without a profiler.
3. [Long sessions](../packages/readings/test/long-session.test.ts) and [long queues](../packages/readings/test/long-waits.test.ts) could also exhaust the call stack by passing every timestamp or row as an argument. Both regressions failed at 131,072 entries. Iterating over entries keeps the argument count fixed.

Run the same file against each built version with `scripts/lease node benchmarks/readings-cpu.mjs`. The last case still recomputes the touched session. The workload has no stale runs or expensive slow-lane failures and gives no bound on their cost. The results measure these inputs under load, with no release budget verdict.

### Opening Numbers again

A socket request used to build an index of every typed prompt before looking for labels. It then repeated that work for the decision summary. [Numbers](../packages/hub/src/numbers.ts) now looks for a usable label file first. Each request builds at most one index and uses the same results for the rows and the decision. The next request reads the files again. Missing labels still leave the classifier unchecked.

I seeded a temporary record with 120 sessions of 50 typed prompts each and no labels, started the built hub through the CLI and opened its control socket. After one initial read, **20 calls to `numbers.read` used 318.4 ms of hub CPU on main and 50.9 ms after the hub change**, down 84%. The one-minute loads were 32.0 and 31.8. A temporary Node preload sampled process user and system time over IPC, excluding the client and including the hub's workers and background work. This comparison isolates the label change with the original readings package on both sides.

All 242 rows and the decision summary matched after removing elapsed ages and normalizing the generated ID of the startup collection reading. The hub's launch ID stayed constant within each run. The record position advanced from 6,246 to 6,247 on both. Early attempts that compared the launch ID or required a constant record position could not establish equivalence. This sample measures repeated reads without labels. It gives no estimate of idle CPU or time spent checking labelled transcripts.

## The 38 workspaces

The [dependency directory](package-map-2026-12-11.md) gives every direct caller and dependency. I checked the lists both ways against the manifests at `7fe43323b4`. All 130 npm production edges also occur in source. In the emitted JavaScript, 89 have a static import or re-export, 13 appear only in dynamic imports and 28 disappear. The scan excludes test modules, including tests emitted into `dist`. Neither package graph has a cycle.

The CPU column measures the first import of the public root in a fresh Node process, in milliseconds of user plus system CPU. Each includes its dependencies. Adding the rows would count shared work many times. A dash marks a command or host entry without a public root. Names omit `@deepbuild/`.

| Package | Where the work goes | CPU ms |
| --- | --- | ---: |
| [cli](../packages/cli) | Dispatches `deep numbers` to the hub's command entry. The CLI's dependency tree spans 31 workspaces including itself. | — |
| [paseo](../packages/paseo) | The paseo daemon launches MCP and relays hooks. The installable paseo channel below is a separate delivery path. | — |
| [pi](../packages/pi) | The pi host exposes native tools over the hub socket. Its [build](../packages/pi/tools.mjs) takes the tool list from the built hub. | — |
| [hub](../packages/hub) | Owns the socket and composes [providers](../packages/hub/src/hub-runtime.ts). Its root defers loading commands. | 10.2 |
| [adapters](../packages/adapters) | Maps each agent's hooks and transcripts into forms the hub can read. | 18.9 |
| [contracts](../packages/contracts) | Defines the shapes accepted by writers and consumers. | 19.4 |
| [otlp](../packages/otlp) | Maps optional local telemetry to events using adapter facts. | 43.8 |
| [record](../packages/record) | Owns the SQLite log and rebuildable projections. Its metadata entry lets a reader check the writer generation. | 38.3 |
| [evidence](../packages/evidence) | Stores bytes by hash. The native helper scrubs text and continues hashes. | 17.3 |
| [archive](../packages/archive) | Captures transcripts and CI logs, linking stored bytes to the record. | 73.7 |
| [reading](../packages/reading) | Resolves handles, text slices and exact quotations for the CLI and hub. | 54.9 |
| [readings](../packages/readings) | Computes time, usage and spend. A transcript slice and an aggregate reading use different packages. | 11.4 |
| [wiki](../packages/wiki) | Turns sourced claims into pages and provides the index used for search. | 45.2 |
| [briefs](../packages/briefs) | Reads the brief that ties a request to work and its requirements. | 2.0 |
| [workspaces](../packages/workspaces) | Describes work outside a code repository and supplies state to the hub. | 35.9 |
| [asks](../packages/asks) | Records a question and routes its answer. | 78.1 |
| [resolver-decisions](../packages/resolver-decisions) | Reuses recorded decisions where the resolver has evidence. | 53.9 |
| [routing-replay](../packages/routing-replay) | Feeds historical failures through asks on a virtual clock in the [replay suite](../tests/acceptance/1980). | 63.1 |
| [budget](../packages/budget) | Reserves spending and records charges for jobs. | 49.5 |
| [buying](../packages/buying) | Uses a supplied payment processor and budget. [Purchase](../tests/acceptance/69) and [cursor](../tests/acceptance/2316/buying.test.ts) tests open it directly. | 53.0 |
| [leases](../packages/leases) | Allocates shared resources to supervised work. | 51.6 |
| [supervisor](../packages/supervisor) | Starts and tracks processes with the native helper. | 49.0 |
| [env-local](../packages/env-local) | Brings up the local stack used by checks and tears it down. | 59.0 |
| [runner](../packages/runner) | Runs agent jobs with budgets, supervision and recorded outcomes. | 60.9 |
| [gate](../packages/gate) | Selects work for a claim and requests the checks. | 64.4 |
| [checks-command](../packages/checks-command) | Runs commands and reads test reports. [Listing](../packages/checks-command/src/listing.ts) uses deep-js-list. | 89.6 |
| [checks-review](../packages/checks-review) | Runs independent review and records findings against rules. | 29.6 |
| [checks-numbers](../packages/checks-numbers) | Recounts claims about numbers. It does not calculate the Numbers panel. | 15.4 |
| [checks-work](../packages/checks-work) | Checks work outside code, including service responses. | 18.3 |
| [checks-host](../packages/checks-host) | Checks a machine or a setting on a named host. | 12.9 |
| [checks-exposure](../packages/checks-exposure) | Evaluates public exposure through its [own suite](../tests/acceptance/1528). | 34.0 |
| [checks-journey](../packages/checks-journey) | Drives the browser through deep-journey-cdp in the [journey benchmark](../benchmarks/journeys.mjs). | 134.8 |
| [proof](../packages/proof) | Registers a Lean or Kani proof check in the [proof suite](../tests/acceptance/685). | 17.0 |
| [verdicts](../packages/verdicts) | Judges runs against requirements. Missing proof cannot produce a pass. | 44.7 |
| [github](../packages/github) | Reads forge data and supplies the landed commit readings. | 66.3 |
| [config-eval](../packages/config-eval) | Replays tasks to assess configuration changes when requested. | 110.0 |
| [conformance](../packages/conformance) | Exercises adapters, check kinds and other implementations against their contracts. | 52.2 |
| [extension-host](../packages/extension-host) | Verifies and loads installed extensions and mediates access to their capabilities. | 126.5 |

The CLI's manifest tree leaves seven workspaces outside it. Two run in their agents, pi and paseo. Routing replay and buying have direct test callers. Exposure, journey and proof have their own checks, with no route in the hub's [built-in table](../packages/hub/src/kinds.ts). This audit leaves payment authority and check selection unchanged.

### Public subpaths

| Entry | CPU ms |
| --- | ---: |
| `adapters/unchecked` | 5.8 |
| `asks/duration` | 2.8 |
| `conformance/findings` | 10.6 |
| `contracts/runtime` | 15.4 |
| `contracts/json` | 3.2 |
| `evidence/scrubbing` | 8.0 |
| `hub/hub` | 25.3 |
| `hub/lease` | 97.8 |
| `hub/nearest` | 1.6 |
| `hub/paths` | 6.7 |
| `hub/mcp` | 16.0 |
| `hub/mcp-exec` | 12.1 |
| `reading/lookup` | 56.6 |
| `reading/slices` | 52.2 |
| `record/ids` | 4.1 |
| `record/meta` | 11.2 |

Those 51 measurements used `process.cpuUsage()` around `await import(specifier)` on Node 26.14.0, macOS arm64, at one-minute loads of 154–205. They include module evaluation and exclude Node startup and later commands. For example, the hub root costs 10.2 ms, while [the lease entry](../packages/hub/src/heavy.ts) reaches admission and the gate and costs 97.8 ms. The readings package takes 11.4 ms to import. Processing a long history costs far more.

## Across process boundaries

### The 77 Rust packages

The [Rust directory](package-map-2026-12-11.md#rust-crates) matches all 312 direct local dependencies across targets and features. Starting at five consumers and following those dependencies reaches 57 packages, including the consumers themselves. The groups below show **which consumers can reach each package**. Optional and platform-specific paths count, so a browser build need not include a desktop shell. Names omit `deep-`.

| Consumers | Packages in reach |
| --- | --- |
| app, replica, show, gpu-layer and player | canvas, canvas-cells, canvas-drawn, canvas-effects, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-sandbox, canvas-scene3d, canvas-seams, canvas-vector, catalog, cpu-time, effects-render, effects-source, fonts, gpu, hdr, images, logic, marks-raster, marks-vello, math-layout, net, physics-rapier, physics-vbd, pixels, play, relay, sandbox-wasmtime, scene3d-render, shell, shell-macros, text |
| app, replica, show and gpu-layer | app, local-socket, panel-runtime, threads |
| replica, show and gpu-layer | replica |
| replica, show, gpu-layer and player | canvas-input |
| show, gpu-layer and player | canvas-graph, canvas-record, canvas-sheet, codecs |
| show and player | canvas-loop |
| show and gpu-layer | canvas-test-modules, groups-render, marks-render |
| show alone | show, canvas-export, canvas-popup, dieline-reader, lottie-reader, pptx-reader |
| gpu-layer alone | gpu-layer |
| player alone | player |

The [hub](../packages/hub/src/canvas.ts) runs deep-show. [Panels](../packages/hub/src/panels.ts) and [interactive checks](../packages/hub/src/drive.ts) reach the replica through different binaries. [Doctor](../packages/hub/src/canvas-doctor.ts) probes deep-gpu and deep-canvas-render. A crate can supply a library to another crate and a separate executable to the hub.

The other 20 have these entry points.

| Packages | How they connect |
| --- | --- |
| hook, contracts | The hook uses the contract and the local socket to send events. The app uses that same socket library. |
| evidence, supervisor | The TypeScript [store](../packages/evidence/src/helper.ts) and [supervisor](../packages/supervisor/src) find native helpers. |
| journey-cdp, js-list | The [journey driver](../packages/checks-journey/src/run.ts) and command check start separate tools. |
| graph, input, motion, text-lines, text-render | Standalone programs exercise layout, input, motion, line breaking and text drawing. |
| bake, tangents, shading-job | [Bake](../scripts/bake-wasm.mjs) and [tangents](../scripts/tangents-wasm.mjs) build job tools. The [shading build](../scripts/shading-wasm.mjs) supplies checks for engine, asset-tools and unwrap. |
| lottie, urdf, typeset, synth-job | Import loads the [Lottie](../scripts/lottie-wasm.mjs) and [robot](../scripts/urdf-wasm.mjs) readers. [Typeset](../scripts/typeset-wasm.mjs) produces outlines. Score and foley share a [synthesizer](../scripts/synth-wasm.mjs). |
| player-sound, snapshot-bytes | [Browser sound](../scripts/player-sound-wasm.mjs) builds separately. Rapier uses snapshot-bytes as a development dependency. |

### The 22 installable extensions

[All 22 manifests](package-map-2026-12-11.md#installable-extensions) matched the host's [folder digest](../packages/extension-host/src/digest.ts). They declare 45 jobs, 52 job tools, 90 checks and 3 sources. Counts are declarations across manifests. A matching digest establishes which files the host would load. It says nothing about activation, access to a provider or the result of running a job.

- Chat, email, paseo and text carry notices and answers. Gmail and Linear provide work items. The hub owns the answer and the record.
- Import and asset-tools prepare data. Meshgen, unwrap, bake and engine turn geometry and textures into assets for playback.
- Speech, face-track, score and foley supply sound and movement. Bakes records timing information, typeset makes outlines and encode writes output.
- Catalog, playtest and lipsync check the resulting work. [The kind table](../packages/hub/src/kinds.ts) also routes `asset.import` to asset-tools. A missing plug-in leaves the requested check blocked.

## A boundary still open

The manifest graphs are acyclic. An independent scan of 585 emitted non-test JavaScript files also found no cycle through literal imports. That result does not prove that the core depends only on contracts. From `core.ts`, five helpers reach GitHub, doctor-tasks reaches OTLP, shared-runs loads checks-command and rules loads checks-review. [Follow-up #5493](https://github.com/windoliver/deepbuild/issues/5493) records the paths and the work to move them behind providers.

The [historical source review](../tests/acceptance/1687/ac3-redraft/README.md) also flags changed loader inputs, two packages without reviewed roles and two additional type dependencies. Its directory-wide MCP self-import occurs in the planted `mcp-loads-hub` program. The review remains open. This audit changed no check, loader policy or approved role.
