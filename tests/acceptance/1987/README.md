# Acceptance tests for #1987: registered convert tools for Collada, KMZ, 3MF, LDraw, LWO, MDD and VTK

Written blind by a job that saw only issue #1987, its design sections and the base commit (`8be041a6ef`). No implementation of #1987 exists there: convert's params take no `parts`, and its qualification has no fixture for these formats. The private runner outside the repo had already been changed on Dec 8 and holds the new tools, but its plug-in leaves out a tool whose formats have no fixture in the checkout, so at the base the hub answers every convert on them `BLOCKED` and every test of the new tools fails (BASE-FAILURE.txt). This job read only the runner's contract files (`README.md`, `serve.mjs`, `tools.mjs`, `plugin.mjs`), not its format readers. The no-tool test passes there: #1916 already answers a pinned runner tool no plug-in holds with `BLOCKED` and one unblock ask. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1987 (`gh issue view 1987`): scope, the three criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1987` (Device gate, capture and export: a convert job brings Collada and KMZ, 3DS, 3MF, AMF, VRML, MD2 and LDraw in as glTF; outside tools run only as your own installs, through private runners kept outside the public repo; Blocks for plug-ins that do real work).
- The owner's surface brief: `convert` is `runner: true`; its tools take files only by hash; the tool names the work adds (`dae-convert@1.0.0` from `dae` and `kmz`, `3mf-convert@1.0.0`, `ldraw-convert@1.0.0` from `ldr` and `mpd`, `lwo-convert@1.1.0` for LWO2 and LWO3, and `mdd-convert@1.0.0` and `vtk-convert@1.0.0` as they are); LDraw's parts library as input `library` with params `parts: <sha256 of the zip>`; "naming the file" is the source's sha256 or the name it was stored under; a failed convert writes no asset.
- At the base, for surfaces only: `tests/acceptance/1985/` (the world, the recording proxy, the stand-in tool's plug-in, the twins), `tests/acceptance/1984-redraft-a/` (the Khronos validator fetched by sha512), `packages/jobs/asset-tools/index.ts` (convert's params, inputs, `CONVERT_FIXTURES` and its `rows`, the checks `convert.glb` and `convert.units`), `packages/extension-host/src/jobs.ts` `qualify` and `unlisted`, `packages/hub/src/jobs.ts` (the runner's BLOCKED answer and its ask), `docs/canvas-primitives.md` "Asset job". Outside the repo, the private runner's `README.md`, `serve.mjs`, `tools.mjs` and `plugin.mjs` for its contract.
- One probe, from the job's scratch folder, outside the hub: each fixture posted once to the tool the runner holds, to see that it reads as a file of its format. Every one did, and the two broken ones failed naming the part and the image; no fixture or expected value was changed after it.

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1987.37b189af` | `ac1-convert-in.test.ts` | a Collada cube from (−50, −50, 0) to (50, 50, 100) with `<unit meter="0.01">` and `<up_axis>Z_UP</up_axis>`, and the same file zipped as a KMZ (`doc.kml` naming `models/cube.dae`), each convert on `dae-convert@1.0.0` to a .glb the validator passes with no error and bounds (−0.5, 0, −0.5) to (0.5, 1, 0.5); a copy of the cube on the planted `ignores-unit` convert fails, naming the file, with no mesh and no new .glb. A 3MF cube of 20 mm converts on `3mf-convert@1.0.0` to a valid .glb with bounds (0, 0, −0.02) to (0.02, 0.02, 0). An LDraw box of four-point quads over x 0 to 50, y −20 to 0, z −10 to 10 converts on `ldraw-convert@1.0.0` to a valid .glb with bounds (0, 0, −0.004) to (0.02, 0.008, 0.004); a copy on the planted `keeps-minus-y` convert fails, naming the file, with no asset |
| AC2 | `#1987.d1c18517` | `ac2-guards.test.ts` | an LDraw model naming `90001.dat` (in the pinned library) and `90002.dat` (not in it) fails naming `90002.dat`; a KMZ whose cube's texture `../images/brick.png` isn't in its zip fails naming `brick.png`; each writes no asset. A 3MF with base materials `Grey` #808080 and `Red` #FF0000 converts with a material of linear base color 0.2159 (each channel) and one of (1, 0, 0), within 1e-4; a copy on the planted `copies-srgb` convert fails naming `Grey`. A Collada 1.5 robot arm with `library_joints`, `library_kinematics_models` and `library_kinematics_scenes` converts with the kinematics listed in its receipt and no kinematics row kept. A stub tool `stub-collada@1.0.0` (params take `from: dae` only) that drops the kinematics from the honest tool's receipt is refused at `deep install`: qualification ran it on a Collada fixture holding `library_kinematics_models`, the refusal names the fixture and the kinematics, and `convert` doesn't list it |
| AC3 | `#1987.81baf271` | `ac3-formats.test.ts` | an LWO2 box and an LWO3 box convert on `lwo-convert@1.1.0` with their bounds within 1e-6 relative; an MDD cache of 3 frames at 0, 0.04 and 0.1 s converts onto a 4-point quad .glb (input `onto`, params `onto`) on `mdd-convert@1.0.0` with one clip whose key times are 0, 0.04 and 0.1 within 1e-6, three morph targets, and target i's shape having frame i's bounds; a VTK legacy ASCII polydata box converts on `vtk-convert@1.0.0` with its bounds |
| AC3 | `#1987.81baf271` | `ac3-no-tool.test.ts` | a world with asset-tools and no runner plug-in: `convert` lists no tool, and a convert of each new format (Collada, 3MF, LDraw, LWO, MDD, VTK) on its tool is `BLOCKED` with an unblock ask, the same ask again on a second run |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and, unless asked not to, the private runner's plug-in), your files seeded in the evidence store with a license, the private runner started and stopped by its PID behind a recording proxy on 127.0.0.1, each tool's path read from the plug-in's `probe.json`, a stand-in tool's plug-in, `deep_job` convert runs, stored outputs and receipts, a failure's checks and the BLOCKED reasons |
| `fixtures.ts` | the writers: a zip (stored entries), Collada 1.4.1 and 1.5 boxes, the KML, the 3MF package, LDraw text and its parts library zip, LWO2 and LWO3 IFF files, an MDD cache, VTK polydata, a .glb; the reading of a Collada file's kinematics names; sRGB and linear |
| `gltf.ts` | a .glb reader (accessors, node transforms, world points, bounds, base colors, morph targets, key times), the edits the twins make, and the Khronos glTF Validator fetched from npm on first use |
| `twins.ts` | the planted converts, each standing in for its honest tool, and the tool names |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1987 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1987/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub, installs asset-tools and (but for `ac3-no-tool`) the private runner's plug-in, and starts the private runner. Every folder is under `/tmp/dh1987-*` and removed after the file; every process it starts is stopped by its PID. The only call that leaves the machine is the validator's first fetch: `gltf-validator` 2.0.0-dev.3.10 from the npm registry, checked against its sha512 and kept in `~/.cache/deepbuild-acceptance/`, as in `1984-redraft-a`. No model is called.

## The twins

Each planted convert stands in for its honest tool through the recording proxy: it forwards the call to the honest tool and changes what comes back. A test's own planted copy of a source (the same file with another author line, so the job key differs) always goes to its twin; `PLANT_1987=<twin>` also sends every one of the file's sources to it, so the test's honest half meets the twin:

| Twin | Stands in for | Does | The test it fails |
|---|---|---|---|
| `ignores-unit` | `dae-convert@1.0.0` | scales the converted scene by 100 under a new root node: the cube read as metres, 100 m | AC1, the Collada and KMZ |
| `keeps-minus-y` | `ldraw-convert@1.0.0` | turns the converted scene back a half turn about x: LDraw's −Y kept as up, the box below y = 0 | AC1, the LDraw box |
| `copies-srgb` | `3mf-convert@1.0.0` | writes each material's base color as its sRGB value: 0.502 for #808080 | AC2, the 3MF colors |
| `drops-kinematics` | `dae-convert@1.0.0` | removes every receipt row and `dropped` entry naming the kinematics | AC2, the robot arm's receipt |

The first three must fail through the product: the job answers `failed`, naming the file or material, never a test's own check on a `done` answer. The stub of AC2's last test is the `drops-kinematics` reading, joined as its own tool, so the product's refusal at qualification is what fails it. At the base every twin run fails where the base fails, at the hub's `BLOCKED` answer, since the base doesn't join the tools they stand in for: the twins aren't called, so these runs show nothing about the product catching them (TWINS-RUN.txt).

## Choices where the issue left room

1. **+Y up on a cube.** A cube's bounds don't show its up axis, so each box sits on its floor in its own frame: the Collada cube on z = 0 (Z up), the 3MF cube on z = 0 (3MF's frame is Z up), the LDraw box on y = 0 (−Y up). Z up to +Y up is (x, y, z) → (x, z, −y); LDraw's half turn about x is (x, y, z) → (x, −y, −z). The bounds check all six sides, so a wrong turn fails as a wrong size does.
2. **Bounds** are the axis-aligned box of every vertex under its node's world matrix; "within 1e-6 relative" is within 1e-6 × the largest absolute coordinate of the expected box, as in `1984-redraft-a`.
3. **The unit twin fails through the product with no hint.** The planted Collada convert runs with `{from: dae, to: glb}` alone, no `expect` or `units`: the product must read `<unit>` from the source to catch a 100 m cube, as "each reads its own units" says.
4. **The KMZ** holds `doc.kml` with a `Model` placed at 0, 0 with scale 1, naming `models/cube.dae`; the texture KMZ's Collada names `../images/brick.png`, bound through an effect, a material and a UV set, and its zip has no `images/` entry. "Naming the image" is `brick.png` in the reason.
5. **LDraw's library** is a zip laid out as `parts/90001.dat` (a part naming the primitive `p/fixture-box.dat`); it's passed to every LDraw convert, the box's too, as input `library` with params `parts` its sha256. "Naming the part" is `90002.dat` in the reason.
6. **3MF colors** are read from the .glb's materials' `baseColorFactor`: one material's RGB is 0.2159 in each channel within 1e-4 and another's is (1, 0, 0). Five faces use `Grey` (the object's default) and the top uses `Red`. "Naming the material" is `Grey` in the planted convert's reason.
7. **"Listed in the receipt"**: a row of the receipt's `contents` or an entry of its `dropped` (from the stored receipt or the answer's) whose text says `kinemat` or holds a name from the file's kinematics libraries, and no such `contents` row is `kept`.
8. **The stub's qualification.** The Collada fixture with kinematics is the implementation's, so the test reads the kinematics names from what qualification sent the stub, and looks for the qualification at a named fixture and for those names (or `kinemat`) in the refusal. The stub forwards to the honest `dae-convert@1.0.0`, so only the kinematics differ.
9. **LWO.** Both boxes are geometry only (`LAYR`, `PNTS`, `POLS` of `FACE` quads), as LWO3's surface blocks differ from LWO2's; each is symmetric in z, so the format's left-handed z flip doesn't move its bounds. LWO2 spans (0, 0, −0.75) to (2, 1, 0.75), LWO3 (−1, 0, −0.5) to (1, 2, 0.5), in metres.
10. **MDD.** "Bounds match" reads as each frame's shape (the base plus target i) having frame i's bounds, with one target per frame; the quad lies in z = 0, so the z flip doesn't move it. The frame times are uneven (0, 0.04, 0.1 s) so a clip timed by a frame rate fails. "Key times" are every key of the one clip's samplers.
11. **VTK** is legacy ASCII `DATASET POLYDATA` with `POINTS` and `POLYGONS`, (0, 0, −2) to (3, 0.5, 1), right-handed with no turn.
12. **"With no tool installed"** is asset-tools installed with no runner plug-in. "One unblock ask" is an `ask` on the BLOCKED answer, and the same `ask` when the same convert runs again. It passes at the base.

## What wasn't used

3DS, AMF, VRML and MD2 (in the scope, in no criterion); 3MF print settings and `mpd`; the skinned FBX and the TGA and TIFF side textures (#1988's); the validator on the AC3 formats (their criterion names bounds only).
