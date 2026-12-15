# #1916 evidence: outside-tool jobs, asset.import, the kind list and the set's budgets

The jobs have no app or canvas screen of their own, so the pictures are of their replies: each line is what a real hub, the `deep` CLI or a `deep-show` build answered on this Mac (Mac17,10, M5 Max), laid out by `view.mjs` and shot per section with headless Chrome through the repo's playwright at a device scale of 2. Temp folders read as `…` and the home folder as `~`.

| Picture | What it shows |
|---|---|
| ![AC1](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1916/pictures/ac1.png?raw=true) | AC1: `deep_job {op: "list"}` names every kind of the set with its package and tools, the four outside kinds with none until a private runner joins one; a second simplify tool listed beside `meshoptimizer@1.3.0` and done on the chest's LOD fixture; a second registration of the kind simplify refused naming simplify and `deepbuild/engine`; a convert tool that runs on this Mac and a simplify tool that fails qualification both refused |
| ![AC2](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1916/pictures/ac2.png?raw=true) | AC2: with `deepbuild/asset-tools` off, `asset.import` is BLOCKED naming the plug-in; the canvas answers `module_missing` naming the kind and the plug-in; the planted `test-asset-import-in-canvas` build answers PASS in the core's place and the reading fails naming `asset.import`. The plug-in-on half is the two blind redrafts' suites (4 of 4) |
| ![Proof](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1916/pictures/chain.png?raw=true) | The issue's Proof line: the chest's jobs on one real hub, each output by hash, and each rerun a cache hit with 0 processes and the same hashes (`chain.json`). `retarget` answers `failed` as #1915 built it: its output checks are the loop module's and no package registers them yet. `convert`, `preview` and `bake.occlusion` answer BLOCKED with an unblock ask: no private runner is installed here |
| ![AC3](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1916/pictures/ac3.png?raw=true) | AC3: one reading of `benchmarks/asset-jobs.mjs` (`budgets.json`). Every local job's five runs are under 10 s, the slowest `texture.encode` at 6.1 s, and the whole set peaks at 471 MB resident, under 2 GB. The judge reads them INCONCLUSIVE, not PASS: the thermal state was "fair" and three runs left under one core idle (load 64 → 42). The runner kinds read BLOCKED |

`runner-cause-before.txt` is the BLOCKED cause before this PR's fix to `packages/hub/src/jobs.ts`, which said "nothing was sent" twice; `chain.json` holds it after.

To rerun: build the workspaces, run the blind suite `tests/acceptance/1916` once (it writes the AC1 and AC2 replies to the temp folder's `deep-1916-proof`), then

```
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1916 --testTimeout=1800000
node docs/evidence/1916/view.mjs "$PWD" <out>/view.html
```

then shoot `#ac1`, `#ac2`, `#chain` and `#ac3` of that page; for the budget reading run `/usr/bin/time -l node benchmarks/asset-jobs.mjs`, then its last line as `{current, base: null}` into `node benchmarks/asset-jobs.mjs judge`.
