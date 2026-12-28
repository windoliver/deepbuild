# Acceptance tests for #517, part M: molecules and the taste call

Written first, blind, by a job that saw only issue #517, the design and the base commit `850a2d2bf1`, never an
implementation of #517, a diff of one, a pull request, or another worktree, branch or stash. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. Part S (scenes, AC1 and
AC4 to AC8) is `tests/acceptance/517/scene/`.

## What was read

- Issue #517 (`gh issue view 517 --repo windoliver/deepbuild`): Scope, the nine criteria, Proof.
- `node scripts/design-section.mjs --issue 517`: Asset job (with its as-built paragraphs) and Asset: tables; the
  section `#### Asset job: imports` in `docs/canvas-primitives.md` (its Molecules and Scenes sentences); the fields of
  `instance@1` there and its column forms in `crates/deep-canvas-scene3d/src/spec.rs`.
- The oracle page for #517: no upstream test for criteria 2, 3 and 9.
- The surface brief the job was handed: the job, the tool `molecule-import@1.0.0` and its outputs, `scene-import@1.0.0`,
  the output check `import.molecule`, the refusals and the planted importers through `DEEP_517_PLANT`.
- For the harness only: `tests/acceptance/2388/` and `tests/acceptance/515/` (a real hub in a temp home,
  `deep install packages/jobs/import`, `deep_job` over MCP from a `deep mcp` child, outputs read by SHA-256 from the
  evidence store), `tests/acceptance/1216/` (screenshots from `deep-show run`'s `view`, the taste record) and
  `tests/acceptance/169/helpers.ts`, whose `runShow`, `scenarioOf`, `present`, `presented`, `inconclusive` and JSON
  readers `helpers.ts` imports.

Every expected value comes from the issue's numbers, the design's rules and this folder's fixtures, never from a
receipt.

## Criteria, files and tests

Every test name starts with its criterion's ID.

| AC | ID | File | Tests |
| --- | --- | --- | --- |
| AC2 | `#517.4759caac` | `ac2-water-benzene.test.ts` | `AC2 #517.4759caac the XYZ water imports as 3 atoms and the 2 O-H bonds marked from radii, with no H-H bond at 1.514 Å`; `AC2 #517.4759caac the Kekulé benzene SDF imports its ring's six bonds first, orders 2, 1, 2, 1, 2, 1, marked from file`; twins: `AC2 #517.4759caac planted one-cutoff-1.6: the water's hydrogens bond and the import fails import.molecule, naming the pair 1 and 2`; `AC2 #517.4759caac planted radii-for-bond-block: benzene gets six single radii bonds and the import fails import.molecule, naming the first double bond 0-1` |
| AC3 | `#517.ca8ee481` | `ac3-alanine-limits.test.ts` | `AC3 #517.ca8ee481 the PDB alanine imports CA as carbon from columns 77 to 78, lists MODEL 2 in the report, and its fragment puts each ball at its atom × 0.1 m and each stick between its atoms' centers within 1e-9 m`; `AC3 #517.ca8ee481 an XYZ file of 100,001 atoms is refused naming 100001 atoms, and the 33 × 33 × 33 carbon grid 1.5 Å apart is refused naming 104544 bonds, keeping nothing`; twin: `AC3 #517.ca8ee481 planted element-from-name: CA becomes calcium and the import fails import.molecule, naming the atom CA at row 1` |
| AC9 | `#517.092ecc8d` | `ac9-taste.test.ts` | `AC9 #517.092ecc8d the check run takes the three screenshots from the renderer's own output of the imports, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE` |

`twins.json` maps each criterion to its planted names. A twin test starts its own hub with `DEEP_517_PLANT=<name>` in
the hub's environment (and nowhere else), installs `packages/jobs/import`, runs the same fixture, and asserts the
right outcome for a wrong importer: status `failed`, `check: "import.molecule"`, the reason naming what the criterion
says.

## Run them

```sh
npm ci --ignore-scripts
nice -n 10 sh scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-hook --bin deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/517/molecule --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/517/molecule/tsconfig.json
```

The hub needs the debug `deep-hook` and `deep-evidence` in `target/debug`; a missing one, a hub that doesn't start or
an install that fails is `BLOCKED:`, never a pass. `ac9-taste.test.ts` builds `deep-show` itself once its imports are
done (`cargo build --locked --bin deep-show --no-default-features --features full`, honouring `CARGO_TARGET_DIR`) and
needs a GPU for the views; with none it fails `BLOCKED:`. Each file starts its hubs in temp homes under `/tmp/dm517-*`,
deletes them after, and stops every process it started by its PID. No network, no model. `lane.json` runs the folder
alone.

## Fixtures

All written by `fixtures.ts` at test time, the same bytes on every run.

| File | What |
| --- | --- |
| `water.xyz` | O at the origin, H at (0.9572, 0, 0) and (−0.239987, 0.926627, 0): O-H 0.9572 Å, 104.52°, H-H 1.5139 Å |
| `benzene.sdf` | V2000, 6 C on a 1.397 Å ring and 6 H 1.09 Å out; the bond block lists the ring first, 1-2 double, 2-3 single, …, 6-1 single, then the six C-H singles |
| `alanine.pdb` | `MODEL 1` and `MODEL 2` (the same six heavy atoms 5 Å along x), atoms N, CA, C, O, CB, OXT, residue ALA, chain A, each element in columns 77 to 78; CA's name is written `CA  ` from column 13, so a name read gives calcium |
| `carbon-line-100001.xyz` | 100,001 carbon atoms 3 Å apart on the x axis, so no bond |
| `carbon-grid-33.xyz` | 35,937 carbon atoms on a 33 × 33 × 33 grid 1.5 Å apart: 104,544 axis neighbours at 1.5 ≤ 1.97 Å, diagonals at 2.12 Å past it |
| `chairs.usda` | AC9's scene: centimetres, Z up, `/World/Chair_1..3` instanceable references to the class prim `/ChairProto` at x = −70, 0 and 70 cm, each prototype holding meshes `Legs`, `Seat` and `Back` and a UsdPreviewSurface wood bound on the prototype |

Expected bonds (Cordero radii H 0.31, C 0.76, N 0.71, O 0.66, plus 0.45 Å): water O-H twice; alanine by radii
N-CA, CA-C, CA-CB, C-O, C-OXT, rows (0, 1), (1, 2), (1, 4), (2, 3), (2, 5); benzene all from its records, none by
radii.

## Surfaces chosen here (mine, beyond the brief)

- Every fixture above, and the CA name written from column 13 so that the name rule and the element field disagree.
- "Naming the pair" and "naming the first double bond": the reason holds both 0-based atom rows, the lower first, at
  most 24 non-digit characters apart (`1 … 2` for the water's hydrogens, `0 … 1` for benzene's first double bond).
  "Naming the atom": the reason holds `CA` as a word and its row `1`.
- The benzene test checks the first six rows of `bonds`; the alanine test checks the whole `bonds` table so that the
  stick check has bonds to check.
- The atoms table's numbers are compared to the file's as numbers; `name` is compared trimmed (`CA`).
- The report's `models` is `[{model: 2, atoms: 6}]`.
- The fragment's items `atoms` and `bonds` are found by their key, `id` or `name`; a stick's prototype by
  `of[proto]` (`proto` absent reads 0). Columns are read in the forms `instance@1` takes: `pos` and `rot` one row per
  element (`rot` absent is the identity); `scale` a vec3 column, one vec3, one number or an f32 column. A ball's
  center is the instance item's `at.pos` (absent: the origin) plus its element's `pos`; a stick's ends are
  `pos + rot · (scale ⊙ (0, y, 0))` at the lowest and highest `y` of its prototype's `outline`, matched to its bond
  row's two atom centers in either order, all within 1e-9 m.
- A refusal is status `refused`, no outputs, and the hub's evidence store holding the same files after; its reason
  holds `100001` or `104544`.
- The hub is started as #2388's is, with `DEEP_HUB_TEST_CONFIRM` pointing at a stub file.
- AC9: the chairs document (`camera@1`, `sky@1`, `light.sun@1` and one `mesh.asset@1` of the `mesh` output's hash
  with `node: {scene: 0}`); each molecule's `fragment` presented as it is with its `id` set to the scenario's
  document ID; the views taken as #1216's are, `deep-show run` with `deep show` of the document and `view` of a
  1512 × 982 main panel, over the hub's own evidence store, so the fragment's look and the .glb resolve there.

## The taste call

`ac9-taste.test.ts` judges no picture, and no other test reads one. It imports the chairs, the water and benzene,
takes the three views, writes them to `docs/evidence/517/chairs.png`, `water.png` and `benzene.png` (ignored by git;
`scripts/evidence-media.mjs push 517 …` puts them on `refs/evidence/517`), and reads
`tests/acceptance/517/molecule/TASTE.json`, written in #1216's form by whoever records the call:
`{issue: 517, criterion: "#517.092ecc8d", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<file>:
<sha256>}, note}`. No record, or a record on other pictures than this run's, is INCONCLUSIVE; `looks_wrong` fails;
`looks_right` on exactly this run's three pictures passes.

## At the base

`BASE-FAILURE.txt` holds the one try at the base: no test grant came within its 60 minutes, so the suite was not run
(INCONCLUSIVE, no test passed). Read from the base's files, every test would fail because `packages/jobs/import` lists
no `molecule-import@1.0.0` (nor `scene-import@1.0.0`).
