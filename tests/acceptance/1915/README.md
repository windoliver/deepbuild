# Acceptance tests for #1915: impostors that keep the tree's coverage

Written first, blind, from issue #1915 (criterion `#1915.7accbb44` and its Proof line, "outputs by hash, and a rerun
showing cache hits"), the owner's two decisions on it, the design sections it links (Asset job fields and semantics,
the Extension API's `registerJob` and `registerJobTool`, the `deep_job` tool), `AGENTS.md` and base commit `152ff3a5e`,
by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test for the right impostor and one for its planted twin.

The test name starts `AC1 #1915.7accbb44`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read

- `node scripts/design-section.mjs --issue 1915`: Asset job (`impostor {views: u8, size: px, maps: [map]}`), the
  Extension API, the `deep_job` tool; `docs/canvas-primitives.md` Level of detail (`below_px`).
- At the base, for surfaces and conventions only: `packages/hub/src/jobs.ts` (a run's args, its key and cache, an
  output check's failure as `{status: failed, check, reason}`, a done reply's outputs by hash and its receipt),
  `packages/hub/src/tools.ts` (deep_job's schema, inputs by `sha256` or absolute `path`),
  `packages/extension-host/src/{job-kinds.ts,jobs.ts}` (a kind's and a tool's descriptor, `run {dir, entry}`, one
  JSON object on stdin and one on stdout with each output in base64), `packages/jobs/asset-tools` (the plug-in a kind
  joins). The suite `3569` (the hub world and its planted tool that runs the right one) was copied and adapted, never
  imported.

## Files

| File | What |
|---|---|
| `ac1-impostor.test.ts` | `#1915.7accbb44`: the right impostor matches coverage at below_px 512, outputs stored by hash, the rerun a cache hit; the planted `four-views@1.0.0` fails `impostor.coverage` naming a view | 2 tests |
| `helpers.ts` | the world (hub, deep mcp, cli socket), `deep_job`, process counting, the evidence store, the coverage judge, the plant's install |
| `tree.ts` | the tree fixture (exactly 2,000 triangles, written as a .glb) and the silhouette rasteriser the judge uses |
| `fixtures/planted/` | the plant: its plug-in (`index.ts.fixture`), its entry (`tool.mjs.fixture`) and the PNG and tile rewrite it uses (`atlas.mjs`), which the test's judge uses too |
| `lane.json`, `tsconfig.json` | the folder runs alone; its typecheck |
| `BASE-FAILURE.txt` | the suite run once at the base |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces --if-present  # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1915 --no-file-parallelism --testTimeout=600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/1915/tsconfig.json
```

The hub won't start without the debug `deep-hook` in this checkout's `target/debug` (if `$CARGO_TARGET_DIR/debug`
lacks it too, the suite builds it through `scripts/throttle.mjs build` and `scripts/lease`). The suite starts one hub
in a temp home under `/tmp/dh1915-*`, shared by both tests, and stops every process it started by its PID. It needs
Node built-ins and vitest: no network past the hub's socket, no model, no GPU, no app. Each run's replies and the
judge's per-view numbers go to `$TMPDIR/deep-1915-proof/ac1-right.json` and `ac1-planted.json`.

Nothing missing passes (invariant 2). If the hub doesn't start, the plug-in doesn't install or deep-hook isn't built,
the test fails with a line starting `BLOCKED:`.

## The surface under test

The issue names `impostor {views, size, maps}`, coverage at the band's start distance, and a failure that names the
view. The owner chose `below_px` and the capture ring. Nothing else is named: no input or output name, no layout, no
check name, no wording. **Every name marked *(chosen)* is this job's choice**, the least the criterion needs. The
implementer builds exactly these, or a dispute goes to a blind redraft. A failure's reason is matched by the view it
names, never by a sentence.

### The kind, its tool and its run

- Kind `impostor`, registered by `packages/jobs/asset-tools` through `deep.registerJob`, installed with
  `deep install packages/jobs/asset-tools`, listed by `deep_job {op: list}`.
- Its one tool *(chosen: a name matching `^impostor[a-z0-9_-]*@\d+\.\d+\.\d+$`)* is listed in that plug-in's
  `deepbuild.json` `job_tools` with `kind: "impostor"`, and registered through `deep.registerJobTool` as a tool that
  runs as its own files, `run: {dir, entry}`. The test reads the tool's name from the manifest.
- The run: `deep_job {op: "run", kind: "impostor", tool, params: '{"views":16,"size":2048,"maps":["base_color"]}',
  inputs: [{name: "mesh` *(chosen)*`", sha256: null, path: <absolute path of tree.glb>}]}`.
- Params: `views`, `size` and `maps` as the design names them. `below_px` *(owner's decision)* defaults to
  size ÷ ceil(√views), which is 2048 ÷ 4 = **512**. The test leaves it out, so the default is what it checks.
- The input `mesh` *(chosen)* is a glTF 2.0 binary (.glb): one mesh, one triangle primitive, `POSITION` as float32
  VEC3 and indices as uint16, one material.

### The output

- `atlas` *(chosen)*: an 8-bit RGBA PNG *(chosen)*, `size` × `size` (2,048 × 2,048), not interlaced.
- Tiles *(chosen)*: ceil(√views) = 4 to a side, each `size ÷ 4` = 512 px square, row-major from the top left. Tile `i`
  is at column `i mod 4`, row `floor(i / 4)`, and holds view `i`.
- Coverage is the tile's alpha: alpha ≥ 128 is covered, below 128 is empty.
- Other outputs are allowed. Every output the reply names must be held in the hub's evidence store under its SHA-256
  (`<evidence>/<2 hex>/<62 hex>`).

### The views *(owner's decision: a horizontal ring around +Y at eye level, evenly spaced)*

- View `i` is at azimuth θᵢ = i · 360° / views, so 22.5° apart for 16 views. *(chosen)* View 0 is the camera on +Z
  looking toward −Z. As i grows, the camera turns about +Y from +Z toward +X.
- Projection *(chosen)*: orthographic, no tilt. Screen right is the world vector (cos θ, 0, −sin θ). Screen down is
  world −Y. So view 0 has screen x = world +X and screen y = world −Y.
- Scale and placement *(chosen)*: the mesh's axis-aligned bounds, over all vertices, give its centre and its largest
  extent. That largest extent spans `below_px` pixels: world-to-pixel scale k = below_px / largest extent. The bounds'
  centre projects to the tile's centre (256, 256). A pixel (x, y) is covered when its centre (x + 0.5, y + 0.5) lies
  inside a projected triangle, edges included.
- So with below_px 512 and 512-pixel tiles, the silhouette's widest extent at any view is at most 512 px and fits the
  tile.

### The output check and its failure

- The kind's output check `impostor.coverage` *(chosen)*. It compares each tile's coverage with the mesh's own
  silhouette at below_px for that view.
- A right atlas: `{status: "done", outputs: {atlas: {sha256}, …}, receipt: {cache: "miss", …}}`. The same run again
  gives `status: "done"`, `receipt.cache: "hit"`, the same output hashes, and no `process.starting` event in the hub's
  record between the call and its reply.
- A wrong atlas: `{status: "failed", check: "impostor.coverage", reason}`, nothing kept. The reason must name at least
  one view the atlas got wrong, as `view <n>` *(chosen)* (e.g. `view 1`; a list such as `views 1, 2 and 3` counts) or as
  its azimuth `<deg>°` *(chosen)* (e.g. `22.5°`).

### The test's own judge

The test rasterises the tree's silhouette itself for each view, by the conventions above, and compares it with each
tile's alpha. A pixel mismatches when no pixel within one pixel of it (3 × 3) on the other side has its value; the count
runs both ways (silhouette against tile and tile against silhouette). A view is wrong when its mismatched pixels exceed
**2%** *(chosen tolerance)* of its silhouette's pixels. This ignores a one-pixel shift and anti-aliased edges. On the
fixture a reused capture is off by 63–156%.

### The tree

`tree.ts` builds it in code: a 21-sided trunk prism, six branch beams and eleven 12 × 8 spheres. Six spheres sit at the branch ends, at azimuths 10°, 75°, 140°, 200°, 255°
and 320°; five more sit around the crown (40°, 110°, 170° and 290°, and one on top). Together they make exactly 2,000
triangles,
with blobs at different heights and radii, so neighbouring views' silhouettes differ by far more than 2%.

### The planted impostor *(owner's decision: captured from 4 views)*

`four-views@1.0.0` *(chosen)* is installed from a temp plug-in whose descriptor is the right tool's own, with two
changes: its name, and its entry, `deep-1915-tool.mjs`, laid beside the right tool's files. That entry runs the right
entry on the same request. For the tree at `views: 16` (matched by the mesh's hash), it rewrites `outputs.atlas`:
tile `i` takes the capture of view 4 · floor(i / 4), the nearest of views 0, 4, 8 and 12 (0°, 90°, 180°, 270°) at or
below its angle. It then encodes the PNG again with node:zlib. Tiles 0, 4, 8 and 12 stay right; the other twelve are
wrong. On any other input it hands on the right tool's answer byte for byte.

The test also runs its own judge on the right atlas rewritten the same way, and it must find exactly views 1–3, 5–7,
9–11 and 13–15 wrong. The planted run must then fail `impostor.coverage` with a reason naming one of those views.
