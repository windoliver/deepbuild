# Acceptance tests for #5942: unwrap.charts reads a chart as what is continuous in uv1

Written blind from the issue, the design and the base commit `e85beb58f4` only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5942: its table (a 1 m crate of 1,080 triangles at 323.9 px/m, 1,024 px and 4 px of padding; one uv0 seam across each side fails 6 pairs "0.00 px apart"), the recommended way out, Scope, its three criteria and its Proof line. `node scripts/design-section.mjs --issue 5942` prints that the issue links no section; the Asset jobs design is `docs/canvas-primitives.md`.
- `AGENTS.md`, and `docs/technical-design.md` Proof and Dogfooding.
- At the base, for surfaces only: `packages/jobs/unwrap` (`index.ts` registers `xatlas@1.0.0` with `run: {dir: 'xatlas', entry: 'unwrap.mjs'}` and the qualification fixture `unit-plane`; `check/charts.mjs` names a padding fault as "chart A (item X) and chart B (item X) lie G px apart at R px, under the padding of P px"; `xatlas/glb.mjs` `writePlaced` and `xatlas/mesh.mjs` `readMesh`), `packages/hub/src/jobs.ts` (a failed output check's reply holds `check` and a `reason` whose findings are joined by `; `), and the suites `tests/acceptance/1911/` and `tests/acceptance/1911-redraft-4615/`.

## Criteria and files

| AC | ID | File | Test |
|---|---|---|---|
| AC1 | `#5942.9d0aaabf` | `ac1-crate-seams.test.ts` | `xatlas@1.0.0` on the crate (six sides of 9 × 10 quads, each side's middle vertex row split in two copies with their own uv0) at 323.9 px/m, 1,024 px, 4 px: the run is done, so `unwrap.charts` passed it; the stored output's charts, read as faces joined across an edge whose two ends have the same position and the same uv1, are six of 180 faces; the receipt lists six charts; 60 uv1 corners carry one position with two uv0 (the seams are in the output, not cut); uv1 lies within 0 and 1,024 px |
| AC2 | `#5942.91ca9379` | `ac2-apart-faces.test.ts` | a planted tool lays two 1 m squares that share no edge on the mesh edge to edge in uv1 (0 px apart): the run fails `unwrap.charts` with a padding finding naming chart 0 and chart 1 |
| AC3 | `#5942.0ca7e2ed` | `ac3-meeting-faces.test.ts` | a planted tool lays two 1 m squares that share an edge (and its two vertices) on the mesh edge to edge with their uv1 1 px apart along that edge: the run fails `unwrap.charts` with a padding finding naming chart 0 and chart 1 |

| File | Holds |
|---|---|
| `helpers.ts` | the criteria, the params, a planted tool's install, the padding findings of a reason, the uv1-continuous charts of an output, the proof; the world, job runs and stored outputs are imported from `../1911-redraft-4615/helpers.ts` |
| `fixtures.ts` | the crate, the two apart squares and the two meeting squares, and the planted layouts in px |
| `plant/plant.mjs.fixture` | the planted tool's entry, laid in a copy of `xatlas/`: on the planted mesh it writes the layout its plan names through the tool's own `writePlaced`; on any other mesh (the qualification fixture) it runs the real `unwrap.mjs` |
| `twins.json`, `twins/` | the wrong checks AC2's and AC3's tests fail on |

## Twins

AC2 and AC3 pass at the base: its check keeps two parts apart by vertex number, so both layouts fail there as they must. Each has a planted wrong `unwrap.charts`, a `lines.json` that adds lines after `  const padding = params.padding;` in `packages/jobs/unwrap/check/charts.mjs`, rejoining the check's `chart` numbers before the padding pairs are read:

- `touching-joined` (AC2): any two faces whose uv1 triangles touch are one chart. The apart squares become one chart and the run is done.
- `position-joined` (AC3): any two faces sharing an edge by the positions of its ends are one chart, whatever their uv1. The meeting squares become one chart and the run is done.

Both were laid on the base's check in a probe: each passes its own layout and still fails the other's. The anchor line and the names `chart`, `tri`, `faces`, `out` and `triangleDistance` are the base's; if the change renames them, the twin is stale and goes to a blind redraft.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5942 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5942/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that installs the unwrap plug-in and runs job tools through the supervisor in the platform sandbox.
- **Safety:** hub folders are `/tmp/dh1911r-*` from the imported helpers and removed after each file; the hub, `deep install` and `deep mcp` run with `HOME` in that folder and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process is stopped by its PID; nothing leaves 127.0.0.1.
- **The proof** is written to `$TMPDIR/deep-5942-proof/`: the crate's outputs and charts, and each planted run's reason.

## Choices where the issue left room

- **The crate's shape.** 1,080 triangles over six 1 m sides is 180 a side, so each side is a 9 × 10 grid of quads with its own vertices and normal, the seams on the crate's edges; the uv0 seam across a side splits its middle row of 10 vertices. At the base this fixture fails exactly as the issue's table says: six pairs, each "0.00 px apart at 1024 px, under the padding of 4 px".
- **Six charts** is read from the stored output, never only from the receipt: a chart is faces joined across an edge whose ends have the same position bytes and the same uv1 bytes, as the issue's recommended reading. If the tool cut a chart at the seam instead (the issue's other way out), the halves lie apart and this reads twelve.
- **The base's failure** is AC1's second sentence: the same test fails there, its message holding the base's reason.
- **Naming both**: a finding of the reason (split at `; `) that mentions the padding and names chart 0 and chart 1, numbers with no digit or decimal point beside them. The check numbers charts by their first face, and the planted receipt numbers them the same way.
- **Params** are given in full (`uv1`, 323.9, 1,024, padding 4, `rotate_charts: true`, `by_material: false`) for every run.
