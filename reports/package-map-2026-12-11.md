# Local package dependencies on 11 December 2026

Follow a run from the [hook to evidence retention](package-story-memory-2026-12-11.md), trace [CPU work across a session](package-story-cpu-2026-12-11.md), follow [a frame from the GPU to the encoder](package-story-gpu-2026-12-11.md) or see [how long it takes to find a message](package-story-latency-2026-12-11.md).

This directory lists the direct edges declared at `654f38c25e`, dependencies first. Select a name to open its manifest. A dash means no edge of that kind. Cross-process calls and installed extensions have separate entry points. Development dependencies are excluded. The memory readings remain those taken at `4079e867ac`.

## npm workspaces

Names omit `@deepbuild/`. In the dependencies column, † means only dynamic imports appeared in emitted JavaScript. A ‡ marks a source dependency absent from the emitted imports, such as a type. Unmarked dependencies occur in at least one static import or re-export somewhere in the package. Each command can load a smaller set. The pi package ships a generated tool list, so its build dependency on the hub stays out of this table.

The last two columns give MiB added by importing the public entry in a fresh process. Each row includes its dependencies, so adding rows counts shared modules repeatedly. Heap is the change in JavaScript heap used after garbage collection. RSS is the change in resident memory. The CLI, paseo and pi have no public package export. See the [measurement method](package-story-memory-2026-12-11.md#what-loading-a-package-costs).

| Package | Direct dependencies | Used by | Heap | RSS |
| --- | --- | --- | ---: | ---: |
| [briefs](../packages/briefs/package.json) | — | checks-exposure, hub | 0.09 | 0.56 |
| [contracts](../packages/contracts/package.json) | — | adapters, asks, budget, buying, cli, conformance, extension-host, gate, hub, leases, reading, record, runner, supervisor, verdicts, workspaces | 1.45 | 4.64 |
| [evidence](../packages/evidence/package.json) | — | archive, checks-command, checks-journey, cli, extension-host, hub, reading, record, routing-replay, runner | 0.97 | 4.61 |
| [paseo](../packages/paseo/package.json) | — | — | — | — |
| [pi](../packages/pi/package.json) | — | — | — | — |
| [readings](../packages/readings/package.json) | — | hub | 1.00 | 3.41 |
| [adapters](../packages/adapters/package.json) | contracts | archive, asks, checks-review, conformance, extension-host, hub, otlp, reading, runner | 1.41 | 4.78 |
| [record](../packages/record/package.json) | contracts, evidence | archive, asks, budget, buying, config-eval, extension-host, hub, leases, otlp, reading, resolver-decisions, routing-replay, runner, supervisor, verdicts, wiki | 2.84 | 8.86 |
| [asks](../packages/asks/package.json) | adapters, contracts, record | archive, budget, buying, extension-host, hub, resolver-decisions, routing-replay, runner, supervisor | 3.52 | 11.45 |
| [leases](../packages/leases/package.json) | contracts, record | extension-host, gate, hub, supervisor | 3.00 | 9.42 |
| [otlp](../packages/otlp/package.json) | adapters, record‡ | cli, hub | 4.03 | 11.11 |
| [verdicts](../packages/verdicts/package.json) | contracts, record | checks-journey, checks-numbers, checks-review, gate, hub | 2.95 | 9.13 |
| [wiki](../packages/wiki/package.json) | record | hub, reading | 3.43 | 8.88 |
| [budget](../packages/budget/package.json) | asks‡, contracts, record | buying, hub, resolver-decisions, runner | 2.90 | 9.08 |
| [routing-replay](../packages/routing-replay/package.json) | asks, evidence‡, record | — | 3.53 | 11.08 |
| [supervisor](../packages/supervisor/package.json) | asks‡, contracts‡, leases‡, record | checks-command, checks-journey, config-eval, conformance, env-local, extension-host, gate, hub, runner | 3.25 | 9.50 |
| [buying](../packages/buying/package.json) | asks‡, budget‡, contracts, record | — | 2.87 | 8.86 |
| [conformance](../packages/conformance/package.json) | adapters, contracts, supervisor† | checks-command, checks-exposure, checks-host, checks-journey, checks-numbers, checks-review, checks-work, cli, env-local, extension-host, gate, hub, proof, workspaces | 2.89 | 8.66 |
| [resolver-decisions](../packages/resolver-decisions/package.json) | asks‡, budget, record | hub | 2.94 | 9.38 |
| [runner](../packages/runner/package.json) | adapters, asks‡, budget‡, contracts, evidence, record, supervisor | checks-review, extension-host, hub, reading | 3.62 | 11.94 |
| [checks-exposure](../packages/checks-exposure/package.json) | briefs‡, conformance | — | 3.49 | 9.69 |
| [checks-host](../packages/checks-host/package.json) | conformance | hub | 1.01 | 3.59 |
| [checks-numbers](../packages/checks-numbers/package.json) | conformance, verdicts‡ | hub | 1.23 | 4.47 |
| [checks-review](../packages/checks-review/package.json) | adapters, conformance, runner‡, verdicts‡ | hub | 1.79 | 6.31 |
| [checks-work](../packages/checks-work/package.json) | conformance | hub | 1.27 | 4.63 |
| [env-local](../packages/env-local/package.json) | conformance‡, supervisor | checks-journey, hub | 3.42 | 10.83 |
| [extension-host](../packages/extension-host/package.json) | adapters, asks, conformance†, contracts, evidence, leases‡, record, runner‡, supervisor | hub | 6.93 | 19.35 |
| [gate](../packages/gate/package.json) | conformance‡, contracts, leases, supervisor‡, verdicts | checks-command, checks-journey, config-eval, github, hub | 3.53 | 11.36 |
| [proof](../packages/proof/package.json) | conformance | — | 1.25 | 4.06 |
| [reading](../packages/reading/package.json) | adapters, contracts, evidence, record, runner‡, wiki | cli, hub | 3.26 | 10.58 |
| [workspaces](../packages/workspaces/package.json) | conformance‡, contracts | hub | 1.84 | 6.50 |
| [checks-command](../packages/checks-command/package.json) | conformance‡, evidence, gate, supervisor | checks-journey, hub | 4.00 | 11.64 |
| [config-eval](../packages/config-eval/package.json) | gate, record, supervisor | hub | 5.89 | 16.86 |
| [github](../packages/github/package.json) | gate | archive, hub | 3.68 | 11.86 |
| [archive](../packages/archive/package.json) | adapters‡, asks‡, evidence, github, record | hub | 3.75 | 12.19 |
| [checks-journey](../packages/checks-journey/package.json) | checks-command, conformance‡, env-local, evidence, gate, supervisor, verdicts‡ | — | 5.09 | 15.41 |
| [hub](../packages/hub/package.json) | adapters, archive, asks, briefs, budget, checks-command†, checks-host†, checks-numbers†, checks-review†, checks-work†, config-eval†, conformance‡, contracts, env-local, evidence, extension-host, gate, github, leases, otlp, reading, readings, record, resolver-decisions, runner, supervisor, verdicts, wiki, workspaces | cli | 1.18 | 3.78 |
| [cli](../packages/cli/package.json) | conformance†, contracts†, evidence†, hub, otlp†, reading† | — | — | — |

### Other public entries

| Subpath | Heap | RSS |
| --- | ---: | ---: |
| `adapters/unchecked` | 0.42 | 2.00 |
| `asks/duration` | 0.04 | 0.42 |
| `conformance/findings` | 0.80 | 2.91 |
| `contracts/json` | 0.07 | 0.63 |
| `contracts/runtime` | 1.21 | 4.13 |
| `evidence/scrubbing` | 0.48 | 2.41 |
| `hub/hub` | 1.64 | 6.05 |
| `hub/lease` | 4.10 | 12.30 |
| `hub/mcp` | 1.54 | 4.94 |
| `hub/mcp-exec` | 1.26 | 4.33 |
| `hub/nearest` | 0.06 | 0.55 |
| `hub/paths` | 0.76 | 2.97 |
| `reading/lookup` | 2.87 | 8.34 |
| `reading/slices` | 3.08 | 10.53 |
| `record/ids` | 0.48 | 1.83 |
| `record/meta` | 0.58 | 2.73 |

## Installable extensions

The host reads each manifest separately. Its [decision kinds fixture](../packages/extension-host/src/kit.ts) is a separate test package and is excluded here. Counts are declarations, including checks on job output. A channel registers from its entry file. A dash means that field is absent.

| Folder | ID | Jobs | Job tools | Checks | Sources |
| --- | --- | ---: | ---: | ---: | ---: |
| [channels/chat](../packages/channels/chat/deepbuild.json) | deepbuild/channel-chat | — | — | — | — |
| [channels/email](../packages/channels/email/deepbuild.json) | deepbuild/channel-email | — | — | — | — |
| [channels/paseo](../packages/channels/paseo/deepbuild.json) | deepbuild/channel-paseo | — | — | — | — |
| [channels/text](../packages/channels/text/deepbuild.json) | deepbuild/channel-text | — | — | — | — |
| [checks/catalog](../packages/checks/catalog/deepbuild.json) | deepbuild/catalog | — | — | 7 | — |
| [checks/lipsync](../packages/checks/lipsync/deepbuild.json) | deepbuild/lipsync | — | — | 1 | — |
| [checks/playtest](../packages/checks/playtest/deepbuild.json) | deepbuild/playtest | — | — | 8 | 1 |
| [jobs/asset-tools](../packages/jobs/asset-tools/deepbuild.json) | deepbuild/asset-tools | 22 | 15 | 27 | — |
| [jobs/bake](../packages/jobs/bake/deepbuild.json) | deepbuild/bake | 1 | 1 | 3 | — |
| [jobs/bakes](../packages/jobs/bakes/deepbuild.json) | deepbuild/bakes | 3 | 3 | 3 | — |
| [jobs/encode](../packages/jobs/encode/deepbuild.json) | deepbuild/encode | 1 | 2 | — | — |
| [jobs/engine](../packages/jobs/engine/deepbuild.json) | deepbuild/engine | 5 | 6 | 9 | — |
| [jobs/face-track](../packages/jobs/face-track/deepbuild.json) | deepbuild/face-track | 1 | — | 1 | — |
| [jobs/foley](../packages/jobs/foley/deepbuild.json) | deepbuild/foley-render | 1 | 1 | 1 | — |
| [jobs/import](../packages/jobs/import/deepbuild.json) | deepbuild/import | 1 | 10 | 9 | — |
| [jobs/meshgen](../packages/jobs/meshgen/deepbuild.json) | deepbuild/meshgen | 5 | 5 | 14 | — |
| [jobs/score](../packages/jobs/score/deepbuild.json) | deepbuild/score | 1 | 1 | 1 | — |
| [jobs/soundgen](../packages/jobs/soundgen/deepbuild.json) | deepbuild/soundgen | 2 | — | 3 | — |
| [jobs/speech](../packages/jobs/speech/deepbuild.json) | deepbuild/speech | 2 | 5 | 2 | — |
| [jobs/typeset](../packages/jobs/typeset/deepbuild.json) | deepbuild/typeset | 1 | 1 | 3 | — |
| [jobs/unwrap](../packages/jobs/unwrap/deepbuild.json) | deepbuild/unwrap | 1 | 2 | 2 | — |
| [sources/gmail](../packages/sources/gmail/deepbuild.json) | deepbuild/gmail | — | — | — | 1 |
| [sources/linear](../packages/sources/linear/deepbuild.json) | deepbuild/linear | — | — | — | 1 |

## Rust crates

Names omit `deep-`. These are direct paths across all target and feature tables, including optional edges. For example, the player can link the GPU crates and pixels can link shell. A given build may omit those dependencies. The root workspace lists 76 crates. The other two are [fonts](../crates/deep-fonts/README.md), excluded from the workspace, and [typeset](../crates/deep-typeset/Cargo.toml), with its own workspace.

| Package | Direct dependencies | Used by |
| --- | --- | --- |
| [canvas](../crates/deep-canvas/Cargo.toml) | — | app, canvas-cells, canvas-drawn, canvas-effects, canvas-export, canvas-graph, canvas-input, canvas-loop, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-popup, canvas-record, canvas-sandbox, canvas-scene3d, canvas-seams, canvas-sheet, canvas-test-modules, canvas-vector, codecs, effects-render, gpu, gpu-layer, groups-render, hdr, images, logic, lottie, marks-render, marks-vello, motion, net, physics-rapier, play, player, replica, scene3d-render, shading-job, shell, show, text, threads, urdf |
| [catalog](../crates/deep-catalog/Cargo.toml) | — | codecs, logic |
| [contracts](../crates/deep-contracts/Cargo.toml) | — | hook |
| [cpu-time](../crates/deep-cpu-time/Cargo.toml) | — | logic, physics-rapier, show |
| [dieline-reader](../crates/deep-dieline-reader/Cargo.toml) | — | show |
| [evidence](../crates/deep-evidence/Cargo.toml) | — | — |
| [journey-cdp](../crates/deep-journey-cdp/Cargo.toml) | — | — |
| [js-list](../crates/deep-js-list/Cargo.toml) | — | — |
| [local-socket](../crates/deep-local-socket/Cargo.toml) | — | app, hook, show |
| [lottie-reader](../crates/deep-lottie-reader/Cargo.toml) | — | show |
| [math-layout](../crates/deep-math-layout/Cargo.toml) | — | canvas-vector, typeset |
| [physics-vbd](../crates/deep-physics-vbd/Cargo.toml) | — | physics-rapier |
| [pptx-reader](../crates/deep-pptx-reader/Cargo.toml) | — | show |
| [shell-macros](../crates/deep-shell-macros/Cargo.toml) | — | shell |
| [snapshot-bytes](../crates/deep-snapshot-bytes/Cargo.toml) | — | — |
| [supervisor](../crates/deep-supervisor/Cargo.toml) | — | — |
| [tangents](../crates/deep-tangents/Cargo.toml) | — | — |
| [canvas-cells](../crates/deep-canvas-cells/Cargo.toml) | canvas | app, codecs, play, player, replica, show |
| [canvas-drawn](../crates/deep-canvas-drawn/Cargo.toml) | canvas | canvas-marks, canvas-scene3d, effects-render, gpu-layer, groups-render |
| [canvas-graph](../crates/deep-canvas-graph/Cargo.toml) | canvas | gpu-layer, graph, marks-render, player, show |
| [canvas-media](../crates/deep-canvas-media/Cargo.toml) | canvas | gpu-layer, marks-render, play, player, player-sound, show, synth-job |
| [canvas-physics](../crates/deep-canvas-physics/Cargo.toml) | canvas | gpu-layer, logic, physics-rapier, play, player, replica, show, urdf |
| [canvas-popup](../crates/deep-canvas-popup/Cargo.toml) | canvas | show |
| [canvas-record](../crates/deep-canvas-record/Cargo.toml) | canvas | gpu-layer, player, show |
| [canvas-sandbox](../crates/deep-canvas-sandbox/Cargo.toml) | canvas | canvas-test-modules, logic, player, sandbox-wasmtime, show |
| [canvas-seams](../crates/deep-canvas-seams/Cargo.toml) | canvas | gpu, gpu-layer, marks-render, player, relay, show, text |
| [hdr](../crates/deep-hdr/Cargo.toml) | canvas | canvas-scene3d, codecs, scene3d-render |
| [hook](../crates/deep-hook/Cargo.toml) | contracts, local-socket | — |
| [threads](../crates/deep-threads/Cargo.toml) | canvas | app, show |
| [typeset](../crates/deep-typeset/Cargo.toml) | math-layout | — |
| [canvas-test-modules](../crates/deep-canvas-test-modules/Cargo.toml) | canvas, canvas-sandbox | gpu-layer, show |
| [gpu](../crates/deep-gpu/Cargo.toml) | canvas, canvas-seams | app, effects-render, gpu-layer, groups-render, marks-render, oracle, player, replica, scene3d-render, shell, show |
| [graph](../crates/deep-graph/Cargo.toml) | canvas-graph | — |
| [relay](../crates/deep-relay/Cargo.toml) | canvas-seams | net, player, show |
| [sandbox-wasmtime](../crates/deep-sandbox-wasmtime/Cargo.toml) | canvas-sandbox | logic, show |
| [synth-job](../crates/deep-synth-job/Cargo.toml) | canvas-media | — |
| [text](../crates/deep-text/Cargo.toml) | canvas, canvas-seams | app, canvas-export, canvas-marks, canvas-scene3d, fonts, gpu-layer, lottie, marks-raster, marks-render, motion, play, player, replica, shell, show, text-lines, text-render |
| [fonts](../crates/deep-fonts/Cargo.toml) | text | app, canvas-marks, canvas-sheet, gpu-layer, input, marks-render, marks-vello, motion, physics-rapier, replica, scene3d-render, shell, show, text-lines, text-render |
| [logic](../crates/deep-logic/Cargo.toml) | canvas, canvas-physics, canvas-sandbox, catalog, cpu-time, sandbox-wasmtime | gpu-layer, play, player, replica, show |
| [net](../crates/deep-net/Cargo.toml) | canvas, relay | play, player, show |
| [canvas-marks](../crates/deep-canvas-marks/Cargo.toml) | canvas, canvas-drawn, fonts, text | app, canvas-export, canvas-motion, canvas-scene3d, canvas-sheet, canvas-vector, effects-render, gpu-layer, groups-render, lottie, marks-raster, marks-render, marks-vello, motion, panel-runtime, play, player, replica, scene3d-render, shell, show, urdf |
| [text-lines](../crates/deep-text-lines/Cargo.toml) | fonts, text | — |
| [canvas-motion](../crates/deep-canvas-motion/Cargo.toml) | canvas, canvas-marks | app, canvas-export, canvas-input, canvas-loop, canvas-scene3d, effects-render, gpu-layer, lottie, marks-raster, marks-render, motion, physics-rapier, play, player, replica, show |
| [canvas-sheet](../crates/deep-canvas-sheet/Cargo.toml) | canvas, canvas-marks, fonts | gpu-layer, player, show |
| [canvas-vector](../crates/deep-canvas-vector/Cargo.toml) | canvas, canvas-marks, math-layout | gpu-layer, marks-render, play, player, show |
| [marks-vello](../crates/deep-marks-vello/Cargo.toml) | canvas, canvas-marks, fonts | marks-raster, marks-render, replica, show |
| [panel-runtime](../crates/deep-panel-runtime/Cargo.toml) | canvas-marks | app |
| [shell](../crates/deep-shell/Cargo.toml) | canvas, canvas-marks, fonts, gpu, shell-macros, text | app, gpu-layer, marks-render, pixels, replica, show, text-render |
| [urdf](../crates/deep-urdf/Cargo.toml) | canvas, canvas-marks, canvas-physics | — |
| [canvas-export](../crates/deep-canvas-export/Cargo.toml) | canvas, canvas-marks, canvas-motion, text | show |
| [canvas-input](../crates/deep-canvas-input/Cargo.toml) | canvas, canvas-motion | gpu-layer, input, player, replica, show |
| [canvas-scene3d](../crates/deep-canvas-scene3d/Cargo.toml) | canvas, canvas-drawn, canvas-marks, canvas-motion, hdr, text | app, canvas-effects, canvas-loop, effects-render, gpu-layer, groups-render, physics-rapier, play, player, replica, scene3d-render, shading-job, show |
| [lottie](../crates/deep-lottie/Cargo.toml) | canvas, canvas-marks, canvas-motion, text | — |
| [motion](../crates/deep-motion/Cargo.toml) | canvas, canvas-marks, canvas-motion, fonts, text | — |
| [pixels](../crates/deep-pixels/Cargo.toml) | shell | app, codecs, effects-render, gpu-layer, groups-render, images, marks-render, oracle, replica, show |
| [canvas-effects](../crates/deep-canvas-effects/Cargo.toml) | canvas, canvas-scene3d | app, bake, effects-render, effects-source, gpu-layer, groups-render, player, scene3d-render, show |
| [canvas-loop](../crates/deep-canvas-loop/Cargo.toml) | canvas, canvas-motion, canvas-scene3d | player, shading-job, show |
| [codecs](../crates/deep-codecs/Cargo.toml) | canvas, canvas-cells, catalog, hdr, pixels | gpu-layer, marks-render, player, player-sound, show |
| [images](../crates/deep-images/Cargo.toml) | canvas, pixels | app, marks-raster, marks-render, player, show |
| [input](../crates/deep-input/Cargo.toml) | canvas-input, fonts | — |
| [physics-rapier](../crates/deep-physics-rapier/Cargo.toml) | canvas, canvas-motion, canvas-physics, canvas-scene3d, cpu-time, fonts, physics-vbd | gpu-layer, play, player, replica, show |
| [bake](../crates/deep-bake/Cargo.toml) | canvas-effects | — |
| [effects-source](../crates/deep-effects-source/Cargo.toml) | canvas-effects | effects-render, gpu-layer, show |
| [marks-raster](../crates/deep-marks-raster/Cargo.toml) | canvas-marks, canvas-motion, images, marks-vello, text | play, player, replica, show |
| [oracle](../crates/deep-oracle/Cargo.toml) | gpu, pixels | gpu-layer |
| [player-sound](../crates/deep-player-sound/Cargo.toml) | canvas-media, codecs | — |
| [scene3d-render](../crates/deep-scene3d-render/Cargo.toml) | canvas, canvas-effects, canvas-marks, canvas-scene3d, fonts, gpu, hdr | app, effects-render, gpu-layer, groups-render, player, show |
| [shading-job](../crates/deep-shading-job/Cargo.toml) | canvas, canvas-loop, canvas-scene3d | — |
| [effects-render](../crates/deep-effects-render/Cargo.toml) | canvas, canvas-drawn, canvas-effects, canvas-marks, canvas-motion, canvas-scene3d, effects-source, gpu, pixels, scene3d-render | app, gpu-layer, groups-render, player, show |
| [play](../crates/deep-play/Cargo.toml) | canvas, canvas-cells, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-scene3d, canvas-vector, logic, marks-raster, net, physics-rapier, text | app, player, show |
| [app](../crates/deep-app/Cargo.toml) | canvas, canvas-cells, canvas-effects, canvas-marks, canvas-motion, canvas-scene3d, effects-render, fonts, gpu, images, local-socket, panel-runtime, pixels, play, scene3d-render, shell, text, threads | gpu-layer, replica |
| [player](../crates/deep-player/Cargo.toml) | canvas, canvas-cells, canvas-effects, canvas-graph, canvas-input, canvas-loop, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-record, canvas-sandbox, canvas-scene3d, canvas-seams, canvas-sheet, canvas-vector, codecs, effects-render, gpu, images, logic, marks-raster, net, physics-rapier, play, relay, scene3d-render, text | — |
| [replica](../crates/deep-replica/Cargo.toml) | app, canvas, canvas-cells, canvas-input, canvas-marks, canvas-motion, canvas-physics, canvas-scene3d, fonts, gpu, logic, marks-raster, marks-vello, physics-rapier, pixels, shell, text | marks-render, show, text-render |
| [marks-render](../crates/deep-marks-render/Cargo.toml) | canvas, canvas-graph, canvas-marks, canvas-media, canvas-motion, canvas-seams, canvas-vector, codecs, fonts, gpu, images, marks-vello, pixels, replica, shell, text | gpu-layer, groups-render |
| [text-render](../crates/deep-text-render/Cargo.toml) | fonts, replica, shell, text | — |
| [groups-render](../crates/deep-groups-render/Cargo.toml) | canvas, canvas-drawn, canvas-effects, canvas-marks, canvas-scene3d, effects-render, gpu, marks-render, pixels, scene3d-render | gpu-layer, show |
| [gpu-layer](../crates/deep-gpu-layer/Cargo.toml) | app, canvas, canvas-drawn, canvas-effects, canvas-graph, canvas-input, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-record, canvas-scene3d, canvas-seams, canvas-sheet, canvas-test-modules, canvas-vector, codecs, effects-render, effects-source, fonts, gpu, groups-render, logic, marks-render, oracle, physics-rapier, pixels, scene3d-render, shell, text | — |
| [show](../crates/deep-show/Cargo.toml) | canvas, canvas-cells, canvas-effects, canvas-export, canvas-graph, canvas-input, canvas-loop, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-popup, canvas-record, canvas-sandbox, canvas-scene3d, canvas-seams, canvas-sheet, canvas-test-modules, canvas-vector, codecs, cpu-time, dieline-reader, effects-render, effects-source, fonts, gpu, groups-render, images, local-socket, logic, lottie-reader, marks-raster, marks-vello, net, physics-rapier, pixels, play, pptx-reader, relay, replica, sandbox-wasmtime, scene3d-render, shell, text, threads | — |
