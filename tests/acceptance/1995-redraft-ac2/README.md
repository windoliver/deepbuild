# Blind redraft of #1995 AC2: the probe refuses 8 influences a vertex

Written from issue #1995, its design sections and the base commit `dd5bb7de3afe57abfe7a5653620ec0b7c379f230`, read for
surfaces only (`crates/deep-gpu-layer/src/mesh_probe.rs`: the `probe` call of `deep-gpu run` and its entry shape).

| Criterion | Test | Planted twin |
| --- | --- | --- |
| `#1995.2ab6313b` A skinned fixture with 8 influences a vertex (`JOINTS_1` and `WEIGHTS_1`) is refused by the probe, naming the attribute and the count 8 | `influences.test.mjs`: the probe refuses a skinned file with 8 influences … | `joints0-only` in `twins.json`, and in-test: the refusal judge fails a JOINTS_0-only reader that admits the 8-influence file |

## Surface

`cargo build --locked --bin deep-gpu`, then one `deep-gpu run --backend noop` with
`{"out": <tmp>, "calls": [{"call": "probe", "files": {<sha256>: <path>}}]}` on stdin. The entry for the file's sha256 must
carry a `code` and a non-empty `errors`; its `path`, `what` or `errors` must name `JOINTS_1` or `WEIGHTS_1`, and `what`
or `errors` must name the count 8. A build that fails is `BLOCKED`.

## Fixture

`fixture.mjs` writes one GLB: a triangle whose three vertices each carry joints 0-3 in `JOINTS_0` and 4-7 in
`JOINTS_1`, weight 0.125 on all eight across `WEIGHTS_0` and `WEIGHTS_1` (sum 1), a skin of 8 joints under one root
node with 8 identity inverse bind matrices. The Khronos glTF Validator reports 0 errors, 0 warnings, 0 infos and
0 hints for it, and `maxInfluences: 8`.

## Twin

A reader that reads `JOINTS_0` alone sees 4 influences and admits the file: an entry with no `code`, empty `errors`
and a `probe.mesh`. The judge must fail that answer as an admission and pass a refusal naming `WEIGHTS_1` and 8.

`twins/joints0-only/lines.json` plants that reader in the program: right where the probe splits the file, it drops
every `JOINTS_n` and `WEIGHTS_n` but `_0` from each primitive's attributes, so the probe sees 4 influences and admits
the file. The real test must fail under it. The plant was written without a build and has not been compiled.
