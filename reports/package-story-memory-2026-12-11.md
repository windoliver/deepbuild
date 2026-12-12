# How the packages fit together and where evidence costs memory

The audit covers main through `4079e867ac` on 11 December 2026. A session, a checked change and a picture can all point to the same file. Follow its hash to see which process owns the bytes, which one decides what to keep and where a second copy costs memory.

## Follow one run

1. **A session starts.** The editor or terminal calls [deep-hook](../crates/deep-hook/src/main.rs). Its only two local dependencies are deep-contracts for the wire format and deep-local-socket for the hub connection. The hub's [server](../packages/hub/src/server.ts) receives the line. A [parser](../packages/hub/src/parser.ts) maps the agent's fields to events. The [core worker](../packages/hub/src/core-worker.ts) writes them. The CLI, the app and the two host integrations all use the hub without opening a second writer.
2. **A check runs.** The hub [assembles its providers](../packages/hub/src/hub-runtime.ts). The gate selects the work, a supervisor runs it, and the [kind table](../packages/hub/src/kinds.ts) ties supported checks to the routes that can request them. The check records its output. The [verdict engine](../packages/verdicts/src/index.ts) weighs the recorded runs against the definition. An agent's claim alone proves nothing.
3. **A reader asks for the result.** The [record](../packages/record/src/index.ts) links events to evidence by SHA-256. The [store](../packages/evidence/src/index.ts) owns the files, compressed transcripts and ordered parts. The archive adds links and the reading tools resolve handles. A caller needing all bytes pays for the result. A caller checking only integrity can finish the hash without retaining every chunk. A partial read cannot establish the hash.
4. **Time passes.** At startup and on maintenance the [hub](../packages/hub/src/retention.ts) finds citations and archived files. The store follows their part lists, protects installed layers' newest rows and applies each kind's retention period. Its per-hash queue serializes removal with a new put. Only the store knows the queue, on-disk forms and journal offsets. An extension cannot bound this work on behalf of all writers.

## Package inventory

The [package directory](package-map-2026-12-11.md) lists direct dependencies and callers by manifest. The 38 npm workspaces declare 130 production edges. The 77 Rust crates declare 312 distinct local edges across all targets and features. Both manifest graphs admit a topological order. The 22 installable extensions each have their own manifest. The extension host also has a [test fixture](../packages/extension-host/src/kit.ts) that tries to record a decision without permission.

A scan of literal workspace imports and re-exports in production sources found the same 130 edges. In built JavaScript, 89 appeared in a static import or re-export and 13 appeared only in dynamic imports. The other 28 disappear in the build. For example, the hub uses conformance types and loads its five check packages and config-eval dynamically. Computed module names and calls across a process boundary are outside this count.

One documented build dependency that reaches directly into another workspace is [pi's tool generator](../packages/pi/tools.mjs). It reads the built tool list from `../hub/dist/tools.js` and ships JSON. It has no production import of the hub. The dependency is declared for development and is [documented by pi](../packages/pi/README.md).

Names below omit `@deepbuild/` for npm workspaces and `deep-` for Rust crates. Rows explain ownership. A socket, a helper process and an installable extension are connections too.

| npm workspaces | What crosses the boundary |
| --- | --- |
| cli, hub, adapters, contracts | Commands and agent-specific input enter the same wire and event contracts. The hub supplies the implementations. |
| paseo, pi | Each runs in its own host. The paseo plug-in and the separately installed paseo channel have different entry points. |
| record, evidence, archive | The ledger stores references. The archive copies transcripts and CI logs into the evidence store. |
| asks, resolver-decisions, routing-replay | The router raises an ask, a resolver can reuse a decision, and the replay fixture exercises routing on history. |
| briefs, reading, wiki | A brief can cite checked findings. The reader resolves exact quotes, including claims from the wiki. |
| leases, supervisor, env-local, runner | The supervisor tracks processes and leases. The local environment supplies a stack. The runner drives agent jobs. |
| budget, buying | Budget records reservations and charges. Buying is a separate consumer with a supplied processor. |
| workspaces, github, otlp, readings | State sources describe work beyond a checkout. The forge adapter handles delivery, OTLP receives local telemetry, and readings summarize time and spend. |
| gate, verdicts, config-eval | The gate asks for checks, the verdict engine judges the runs, and configuration evaluations replay past tasks. |
| conformance, extension-host | The kits test implementations. The host installs and loads extensions and mediates their calls. |
| checks-command, checks-review, checks-numbers, checks-work, checks-host | The hub can dispatch a command, a review, a recount, work checks and host checks. The current table includes both machine and setting. |
| checks-exposure, checks-journey, proof | These provide checks outside that built-in table. The journey benchmark uses the journey library and its Rust driver. |

**What is reachable.** Eight workspaces have no incoming production dependency from another workspace. The CLI and two host integrations have external entry points. Routing replay has a dedicated acceptance workload. Buying, exposure, journey and proof have no incoming workspace edge either. Building a library or running its tests does not establish that the default hub uses it. Adding a payment route or a new gate decision would change product behavior, so the audit leaves those choices with the features that own them.

| Installable from | Connection through the [extension host](../packages/extension-host/src/index.ts) |
| --- | --- |
| [channels](../packages/channels) | chat, email, paseo and text transport notices and answers. The hub checks the answer. |
| [sources](../packages/sources) | gmail and linear turn a provider stream into work items. |
| [checks](../packages/checks) | catalog checks content and reachability, playtest drives seeded runs, and lipsync compares face tracks to speech. |
| [jobs](../packages/jobs) for assets | import and asset-tools bring in or transform data. meshgen produces geometry and art, unwrap lays out UVs, bake produces textures, and engine prepares assets for playback. |
| Jobs for a timeline | speech, face-track, score and foley produce audio or motion data. bakes records words, beats and activity. typeset produces outlines. encode makes the output file. |

Each of these 22 folders has its own `deepbuild.json`. The host computes a [digest of the files](../packages/extension-host/src/digest.ts) at install time. Installation, conformance, activation and provider access are separate steps.

| Rust crates | Role in the same run |
| --- | --- |
| hook, contracts, local-socket, supervisor, evidence | Native boundary for hook delivery, process control, scrubbing and resumable hashing. The TypeScript store owns the journal. |
| app, shell, shell-macros, panel-runtime, replica | The app reads the hub, the shell paints its window, the panel runtime hosts installed panels, and the replica drives a headless view for checks. |
| canvas, canvas-seams, threads, cpu-time, canvas-test-modules | Document rules and scheduling, backend interfaces, host thread limits, CPU readings and test modules. |
| canvas-record, canvas-graph, canvas-sheet, canvas-cells, canvas-popup, canvas-input | Record facts become visible items, layouts, sheets, terminal cells and popups. Input returns to the document. |
| canvas-marks, canvas-drawn, canvas-vector, canvas-motion, canvas-scene3d, canvas-effects | The document describes marks, styles, paths, animation, 3D scenes and effects. Renderers consume those descriptions. |
| text, fonts, math-layout, marks-vello, marks-raster | The shaper uses a supplied face reader. The fonts crate installs that reader for native binaries. Formula layout and CPU drawing also feed headless output. |
| pixels, images, hdr, codecs, canvas-media | Pixel buffers, image levels, environment maps, encoded media and mixing. Several manifests name the local pixels crate `image`. |
| gpu, gpu-layer, effects-source, effects-render, groups-render, scene3d-render | Operators lower to graphs, renderers draw passes, and the GPU proof binary exercises the handoff. |
| canvas-physics, physics-rapier, physics-vbd, snapshot-bytes | The canvas defines worlds, the backends step them, and the snapshot helper serves Rapier tests through its dev dependency. |
| canvas-sandbox, sandbox-wasmtime, logic, catalog, play, net, relay | Checked programs, tables, physics and recorded inputs feed playback. Peers share steps through the relay. |
| show, canvas-loop, canvas-export, lottie-reader, dieline-reader, pptx-reader | The native host runs checks and exports. Readers independently open exported artifacts. |
| player, player-sound | Browser playback and audio use the shared canvas, played form and codecs. |
| bake, shading-job, tangents, synth-job, typeset, lottie, urdf | Job tools evaluate materials, check shading, build tangents, synthesize sound, lay out math and import documents. |
| graph, input, motion, text-lines, text-render, marks-render, journey-cdp, js-list | Standalone tools exercise layouts, input, motion, text and rendering, drive browser journeys or enumerate tests. |

## What loading a package costs

The [memory columns](package-map-2026-12-11.md#npm-workspaces) cover all 35 public package roots and 16 subpaths on Node 26.14.0, macOS arm64. Each measurement started a fresh Node process with `--expose-gc`, recorded loaded workspace URLs with a module load hook and sampled `process.memoryUsage()` after GC before and after one import. The one-minute load average was 112.77. These are single observations with instrumentation. They include shared code and exclude work started later.

The hub entry added 3.78 MiB RSS. Its MCP entry added 4.94 MiB, and the lease entry added 12.30 MiB. A [lease](../packages/hub/src/heavy.ts) reaches [admission](../packages/hub/src/admission.ts) and [shared run keys](../packages/hub/src/shared-runs.ts), which import the gate. Importing an entry measures neither a running hub nor its workers.

The extension host had the largest import cost. Its [source client](../packages/extension-host/src/sources.ts) created an HTTP dispatcher at module load even for a caller computing a folder digest. With the dispatcher deferred to the first fetch, the same entry added **19.35 MiB RSS instead of 25.77 MiB**, and **6.93 MiB heap instead of 9.73 MiB** at load 161.69. Requests share the loading promise within one client. The first fetch bears the setup cost. The client still supplies its own checked lookup. No provider was contacted for these readings.

## Where the bytes went

Peak resident memory in MiB includes the whole Node process. Lower is better. The first change removed extra copies, streamed baseline verification and batched retention. Its compressed read still held a full decompressed buffer. The second change streamed decompression into the final output. Retention was unchanged in the second change, so its last reading comes from the first.

| Operation | Main | First change | Last measured | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Plain file | 242.0 | 145.9 | 146.2 | 39.6% |
| Compressed transcript | 340.3 | 244.3 | 165.0 | 51.5% |
| Joined transcript | 273.6 | 172.8 | 171.7 | 37.2% |
| Admit a plain baseline | 241.7 | 79.8 | 79.5 | 67.1% |
| Retain 30 days | 133.5 | 107.8 | 107.8 | 19.3% |

- **Read.** The [store](../packages/evidence/src/index.ts) can give the caller a view over an entire file buffer. If that buffer shares a larger allocation, the store copies just the requested bytes. Joined and indexed unsealed compressed reads fill one result, check the byte count and finish the hash before returning. Full reads still need room for the result.
- **Admit.** A decision needs the hash, so admission drains the verified stream. Truncated and sealed files are refused. The missing or corrupt refusal gives the hash without a filesystem path.
- **Retain.** Up to 32 expired hashes per pass are scheduled at once. Each removal rechecks age inside the per-hash queue. The candidate and result lists still scale with the number of expired hashes. A failed batch stops later batches.

The [read workload](../benchmarks/evidence-reads.mjs) uses one fresh process per operation, excluding the writer. Plain and compressed inputs are 96 MiB each of one repeated byte. The joined copy repeats one compressed 1 MiB part 96 times. Each full read yielded 100,663,296 bytes with the same SHA-256 across versions. These inputs measure copies and allocation, with little compressed I/O. The [retention workload](../benchmarks/evidence.mjs) supplied 18,000 synthetic journal records without payload files. Both versions removed 2,700.

Run after building the workspaces and the native evidence helper. On macOS the retention command reports maximum resident set size in bytes. The read workload uses Node’s maximum RSS in KiB divided by 1,024. The three profiles ran at one-minute loads of 84.63, 75.21 and 61.60. Memory readings are workload observations, with no release budget or whole-app claim.

```sh
scripts/lease node benchmarks/evidence-reads.mjs
scripts/lease /usr/bin/time -l node benchmarks/evidence.mjs retain-30d
```

The checked-in workload also records elapsed time. In a paired run at load 166.29, main and the changed version took 122 and 125 ms for plain reads, 644 and 899 ms for compressed reads, 3,541 and 825 ms for joined reads, and 196 and 280 ms for admission. Peak RSS in the same order fell from 242 to 146, 341 to 167, 270 to 173 and 242 to 89 MiB. This sample shows a possible latency cost for compressed reads and admission. A single run under contention cannot establish a speed change.
