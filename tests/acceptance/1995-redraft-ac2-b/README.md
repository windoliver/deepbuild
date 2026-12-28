# #1995 AC2, second blind redraft

Written from the issue, its design sections and the base commit `dd5bb7de3a` alone.

| Criterion | Test | Planted twin |
| --- | --- | --- |
| `#1995.2ab6313b` A skinned fixture with 8 influences a vertex (`JOINTS_1` and `WEIGHTS_1`) is refused by the probe, naming the attribute and the count 8 | `eight-influences.test.mjs`: probes `eight-influences.glb` through `deep-gpu run --backend noop` with one `probe` call and requires a refusal code, an error, `JOINTS_1` or `WEIGHTS_1` and the number 8 in its path, `what` or errors | `twins/joints0-only`: the probe in `crates/deep-canvas-scene3d/src/gltf/probe.rs` passes over every weight set past `WEIGHTS_0` when it looks for influences it cannot hold, so it reads `JOINTS_0` alone, admits the file and the test fails on its first assertion |

## The fixture

`skinned.mjs` writes a binary glTF of one triangle with a skin of 8 joints under one root bone. Each vertex carries joints 0 to 3 in `JOINTS_0` and 4 to 7 in `JOINTS_1`, each at weight 0.125 in `WEIGHTS_0` and `WEIGHTS_1`, so the weights sum to 1 and no joint repeats. The Khronos glTF Validator 2.0.0-dev.3.10 reports 0 errors, 0 warnings, 0 infos and 0 hints for it.

## How it runs

`node --test tests/acceptance/1995-redraft-ac2-b/eight-influences.test.mjs` from the checkout root. It builds `deep-gpu` with `cargo build --locked --bin deep-gpu`, so it runs alone (`lane.json`) and is slow. A failed build is `BLOCKED`, a stopped build or run `INCONCLUSIVE`.
