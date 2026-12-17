# Acceptance tests for #517, part S: scene imports

Written first, blind, by a job that saw only the issue, the design and base commit `850a2d2bf` (`850a2d2bf1267211780180b489cc7612e5368b2b`),
never an implementation of #517, a diff of one, a pull request, or another worktree, branch or stash. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. Part M (`../molecule/`) holds criteria 2, 3 and 9.

## What was read

- Issue #517's body: Scope, the nine acceptance criteria, Proof, Depends on.
- `node scripts/design-section.mjs --issue 517` and `docs/canvas-primitives.md`'s `#### Asset job: imports` (its Scenes sentences and the
  `import.from: scene` field).
- The oracle page `doneright/oracles/issues/517.md` (ideas only; this folder ports no upstream test and names no upstream project).
- The owner's surface brief for this job: the job call, the outputs `mesh` and `report`, the output check `import.scene`, the plants.
- At the base, for the harness only: `tests/acceptance/2388/` and `tests/acceptance/515/` (README, helpers: a real hub in a temp home,
  `deep install packages/jobs/import`, `deep_job` over MCP from a `deep mcp` child, outputs read by SHA-256 from the hub's evidence store);
  `packages/hub/src/jobs.ts` (a failed output check answers `{status: "failed", check, reason}`); `packages/jobs/meshgen/check/validate.mjs`
  (how asset.validate calls the glTF validator); `scripts/lanes-lists.mjs` (how `lane.json` is read); `scripts/proof-change.mjs`
  (`criterionId`). No file of `packages/jobs/import/` was read.

## Criteria

| AC | ID | File | Tests (each title starts with `AC<n> #517.<id>`) | Planted (`twins.json`) |
|---|---|---|---|---|
| 1 | `#517.4d63eb8b` | `ac1-chairs.test.ts` | chairs.usda imports to a .glb the glTF validator passes, each seat at the file's position in metres +Y up, the 3 seats one mesh; clearcoat listed in `dropped`; the plant | `copies-mesh-per-instance`, refusal names `3` |
| 4 | `#517.87680799` | `ac4-bindings.test.ts` | inherited binding (Top imports Red, the row names Red from /World/Table); `strongerThanDescendants` (Board imports Red over its own Blue, the row names Red from /World/Shelf); the plant | `nearest-binding`, refusal names `Board`, `Red`, `Blue` |
| 5 | `#517.4a92f27a` | `ac5-clip.test.ts` | one clip Bounce, keys −0.5, 0, 0.25, 1.5 s in the report and in the .glb's sampler times + `extras.start`; color3f read linear; the plant | `assumes-30`, refusal names `Bounce` |
| 6 | `#517.3009e595` | `ac6-variants.test.ts` | red by the file's selection, the row `color` used red, left green and blue; blue by `variants: {color: blue}` within 1/255; the plant | `ignores-variant-param`, refusal names `color` |
| 7 | `#517.7b2dab30` | `ac7-skin.test.ts` | a skin of 2 joints (root, tip) and one clip Lever 1 s long; the tip vertex at 0.5 s within 1e-4 m of the file's own linear blend skinning; the plant | `drops-animation`, refusal names `Lever` |
| 8 | `#517.7598b17e` | `ac8-missing-layer.test.ts` | stool.usdz refused naming `./parts/seat.usda`, no output, nothing kept; the plant | `missing-layer-empty`, fails `import.scene` naming `parts/seat.usda` |

Every expected value comes from the fixtures' own numbers and the issue's and the brief's formulas, never from a receipt: positions as
(x, y, z) → (x, z, −y) × `metersPerUnit`, keys as time code ÷ 24, the tip as UsdSkel's linear blend skinning of the file's joints, bind
transforms and weights at time code 12 (`fileTipAt` in `ac7-skin.test.ts`).

## Files

| File | What |
|---|---|
| `ac*-*.test.ts` | the tests above, 17 in all |
| `helpers.ts` | the world (a hub in a temp home, optionally started with `DEEP_517_PLANT`, `deep install packages/jobs/import`, a `deep mcp` child), the import call, outputs by hash, `sceneDone`, `sceneRefused`, `plantFails`; imports `../../2388/helpers.ts` read only |
| `gltf.ts` | the .glb reader: chunks, accessors, nodes by `extras.path`, world matrices, animation sampling, glTF skinning of the highest vertex, materials, the glTF validator in `node_modules/gltf-validator` |
| `fixtures.ts` | every fixture as text or bytes from code; `node tests/acceptance/517/scene/fixtures.ts <folder>` writes them and prints size and SHA-256 |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its plant; the folder runs alone; the typecheck |
| `BASE-FAILURE.txt` | the base run: not run, as no build grant came within the hour (INCONCLUSIVE), and what was checked instead |

## Run them

```sh
npm ci --ignore-scripts
nice -n 10 sh scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/517/scene --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/517/scene/tsconfig.json
```

The hub needs the debug `deep-hook` and `deep-evidence` in `target/debug`; without them every test fails `BLOCKED:`. Each file starts one hub
in `beforeAll` and its plant test a second, each in a temp home under `/tmp/dh517s-*`, deleted after; every process started is stopped by its
PID. Node built-ins, vitest and the glTF validator already in `node_modules`; no network, no model, no GPU, no app.

## Fixtures

Written by `fixtures.ts` at test time into each hub's temp folder, the same bytes every run. Each `.usda` was composed and flattened once while
writing with the Mac's own USD tools in `/usr/bin` (the chairs as three instances of one prototype, the variant selection red, the `.usdz`
reading `parts/leg.usda` and missing `parts/seat.usda`); no test calls them.

| File | Bytes | SHA-256 | What |
|---|---|---|---|
| `chairs.usda` | 1,785 | `5bce836483e298d78966c2534e1b3ef4591ca1c772b0713e7bb3439abb91d944` | `metersPerUnit` 0.01, `upAxis` Z; `/World/Chair_1..3` instanceable, each referencing `</ChairAsset>` (a class holding Mesh `Seat`, a box from (−20, −10, 0) to (20, 30, 45) cm), at (100, 200, 0), (−150, 50, 0), (40, −300, 0) cm; `/World` binds `/World/Looks/Lacquer`, a preview surface with `clearcoat` 0.5 |
| `binding-inherited.usda` | 1,443 | `4c4c0ea0e540be0a0b679b90b47a8a8f13c2796197525aa129895a7385d21e62` | `/World/Table` binds `/World/Looks/Red`; its Mesh `Top` binds nothing |
| `binding-stronger.usda` | 1,635 | `6e3900efec4f2a61e2e4f1f2d3948bd7818558f52fc5011106b94a199f5d68f3` | `/World/Shelf` binds Red `strongerThanDescendants`; its Mesh `Board` binds `/World/Looks/Blue` |
| `clip.usda` | 1,394 | `0e570bfeecdb16c4ec3e42f5ce2dddea58816c536820b3626bed2beeb3f53ca6` | default prim `Bounce`, 24 time codes a second; `/Bounce/Ball` translate samples at −12, 0, 6, 36; Clay `diffuseColor` (0.5, 0.25, 0.125) |
| `variants.usda` | 1,960 | `fef5662976f30a31d6ecd175e2b371e99add76dfb999c3662af56a3ac8ea176e` | `/Chair`, variant set `color`: red (0.9, 0.1, 0.1), green (0.1, 0.9, 0.1), blue (0.1, 0.2, 0.9), in that order, red selected |
| `skin.usda` | 3,780 | `18ddd58118d4222eb9d7fc6bb7af67397aa17da82c0fd3e0353f3451ba2972ba` | SkelRoot `Lever`, joints `root`, `root/tip` (tip bound at (0, 1, 0)), SkelAnimation samples at time codes 0..24 turning tip 0°..90° about x; Mesh `Bar` from y 0 to an apex at (0, 2, 0) weighted wholly to tip |
| `stool.usdz` | 1,107 | `b6b1387ec8fa05528fd6ac335e91dbd62597e455fa591aabe2077bc9d2ac2f44` | a stored zip, 64-byte aligned: `root.usda` first, referencing `@./parts/leg.usda@` (held) and `@./parts/seat.usda@` (not held), and `parts/leg.usda` |

## The planted importers

As the brief: a hub started with `DEEP_517_PLANT=<name>` runs the planted scene tool on every job; `deep install packages/jobs/import` still
qualifies there. A planted run must answer `status: "failed"`, `check: "import.scene"`, its `reason` holding the names in the table above,
no output, and the evidence store unchanged.

## Surfaces this job chose beyond the brief

These are this job's own readings; the implementer builds to them or disputes them by a blind redraft.

- **Where a chair stands**: each `/World/Chair_<i>/Seat` node's mesh vertices, through the node's world matrix, bound the file's seat box moved
  by the chair's translate and turned to metres +Y up, within 1e-5 m. "One mesh" is one `mesh` index on the three Seat nodes.
- **asset.validate**: the glTF validator in `node_modules/gltf-validator` finds no error (severity 0) in the `mesh` output, as
  `packages/jobs/meshgen/check/validate.mjs` calls it.
- **`dropped`**: a row `{prim: "/World/Looks/Lacquer", what: "inputs:clearcoat"}`; `why` is free.
- **`bindings` strength**: the default (unauthored `bindMaterialAs`) is written `weakerThanDescendants`, USD's token; the row is matched on
  exactly `{prim, material, from, strength}`. A mesh's material is read from every primitive of its node's mesh, within 1e-6.
- **`variants` row**: `prim` is the prim that holds the set (`/Chair`); the row list is exactly one row.
- **The clip in the .glb**: `animations[0].name` is the default prim's name; one `translation` channel on the node of `/Bounce/Ball`, LINEAR,
  its sampler outputs the file's translations within 1e-6.
- **The skin**: the skinned mesh is the one node with both `skin` and `mesh`; its tip vertex is the vertex of greatest y among its
  primitives that carry `JOINTS_0` and `WEIGHTS_0`; it is skinned by glTF's formula with `animations[0]` sampled at 0.5 s − `extras.start`.
  "One clip 1 s long" is one report clip with `end − start` = 1 and one .glb animation whose sampler times span 1 s. The report's `skins`
  rows are not read.
- **What a planted reason names**: the word `3` (AC1); `Board`, `Red` and `Blue` (AC4); `Bounce` (AC5); `color` (AC6); `Lever` (AC7);
  `parts/seat.usda` (AC8); each a substring of `reason`, the `3` a whole word.
- **The refusal (AC8)**: `status: "refused"`, `reason` holding `./parts/seat.usda` as the root layer writes it, no `outputs`, and the
  evidence store's files the same before and after.
