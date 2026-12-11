# Acceptance tests for #1996: what a new tool version changed

Written first and blind, from issue #1996 as saved for this job, `AGENTS.md`, `docs/technical-design.md` ("How we know
version 0 works": Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests) and `docs/canvas-primitives.md`
("Asset job" and its Semantics paragraph that holds this issue's text, "Asset job as built", "Material: texture maps").
At the base `6ce58701fd`, which has no implementation of #1996, I read for surfaces and conventions only:
`scripts/preflight.mjs` and `scripts/lanes.mjs` (`releaseLanes`), `scripts/contract-diff.mjs` (its `--root` tree, its
reviewed break files, its `PASS`/`FAIL`/`BLOCKED` lines and exit 0, 1 or 3), `scripts/release-versions.mjs`,
`packages/extension-host/src/job-kinds.ts` and `jobs.ts` (a kind's qualification fixtures, `{base64}` inputs, a tool run
as `node <dir>/<entry>` with `{params, inputs}` on stdin answering `{outputs}`), `packages/jobs/engine/index.ts` (how a
plug-in registers kinds and tools), `crates/deep-codecs/src/maps.rs` (`TRANSCODER`), `lib.rs` (`run`, the `transcode`
job), `crates/deep-codecs/Cargo.toml`, `Cargo.lock`, `crates/deep-gpu-layer/src/textures.rs` (the kept maps), and the
suites `1832`, `1922`, `1414` and `423`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job.

## Run them

Node 24, from the checkout's root:

```sh
node --test 'tests/acceptance/1996/*.test.mjs'
```

- `delta.test.mjs`, `tangents.test.mjs`, `unmeasured.test.mjs` and the two lint tests in `transcoder.test.mjs` write
  scratch trees under the system temp folder, run `node scripts/tool-versions.mjs` on them and remove them. Each
  takes well under a second at the base; with the step, a few seconds each (the stub tools are tiny Node programs).
- The third test of `transcoder.test.mjs` runs
  `node scripts/throttle.mjs build -- cargo test --locked -p deep-codecs --test acceptance_1996_transcoder_key` in the
  checkout's default target. It builds deep-codecs and its dev-dependencies (rav1d, rav1e) once: minutes cold, seconds
  warm. Its bound is 15 minutes. The implementing change registers the Rust file in `crates/deep-codecs/Cargo.toml`, as
  #1414's are:

  ```toml
  [[test]]
  name = "acceptance_1996_transcoder_key"
  path = "../../tests/acceptance/1996/transcoder_key.rs"
  ```

  In a worktree under a checkout whose own `.cargo/config.toml` differs, `cargo --locked` stops with "cannot update the
  lock file" before it reads the target list; run the suite in a clone outside any other checkout.

Every tagged test is a top-level `node:test` test with no subtests; each process runs under a timeout, and nothing is
killed by name or port.

## The form these tests are written against

The base has no step for changed tool versions, no delta measure on a kind, no tool break file and no lint of a key's
versions. This is the form the tests read.

### The step

`node scripts/tool-versions.mjs check [--root <tree>] [--last <tree>]`

- `--root` is the candidate tree (default: the checkout holding the script). `--last` is the last release's tree; with
  none given, the step reads the last release's tree from its release tag, as the implementing change decides. The
  tests always give both.
- **Plug-ins.** In a tree, each folder `packages/jobs/<name>/` holding a `deepbuild.json` and an `index.ts` is a
  plug-in. The step reads its kinds and tools as the plug-in registers them: its `index.ts`'s default export called with
  a `deep` whose `registerJob(kind, job)` and `registerJobTool(kind, tool)` record what they are given (the plug-in's
  `deepbuild.json` `job_tools` list the same `kind` and `tool`). A tool is `name@version`.
- **A changed version.** A tool whose name is in both trees with another version is changed. It runs every
  qualification fixture of its kind (as the candidate tree registers it) under both versions: each version's files as
  its own tree holds them, `node <plug-in>/<run.dir>/<run.entry>` with `{params, inputs}` on stdin (each input's bytes in
  base64; a fixture input is UTF-8 text or `{base64}`), answering `{outputs}` (each output's bytes in base64) on stdout,
  as the host runs a job tool. Tools whose version didn't change are not run.
- **The delta measure.** A kind declares one measure per output it measures with the field `delta` of the object it
  hands `deep.registerJob`: `delta: { <output>: <measure> }`. The measures are `tangent_angle` (degrees), the largest
  angle between an old and a new tangent, read from a glTF binary's `TANGENT` (xyz of each VEC4) on each mesh
  primitive, compared corner by corner: a corner is one vertex of a triangle list with no indices, or one index of an
  indexed one; `sampled_distance` (the two-sided sampled distance, for a simplify); `texel_difference` (the largest
  texel difference, for a transcode); `changed_rows` (the count of rows that differ, a row being one line of the output
  read as text). The tests use `tangent_angle` and `changed_rows`, and a kind with no `delta`.
- **The report**, on stdout. For each changed tool, one line, then one line per fixture output:

  ```
  TOOL <tool> <old> -> <new> (kind <kind>): <c> of <n> changed
    <fixture> <output>: equal bytes
    <fixture> <output>: changed_rows <k> of <m> rows
    <fixture> <output>: tangent_angle <degrees> deg largest, at <k> corners
    <fixture> <output>: unmeasured: kind <kind> registers no delta measure
  ```

  `<tool>` is the name without its version; `<n>` counts the fixtures, `<c>` those with any output whose bytes differ.
  The text after `(kind <kind>)` and after `unmeasured` may say more; the tests read the parts shown.
- **Break files.** A reviewed break file is any `.txt` under `<root>/contracts/tool-breaks/` in the candidate tree,
  reviewed as every committed file is. It names the tool, both versions and a bound for each measure, one per line:

  ```
  tool: stub-tangents
  from: 1.0.0
  to: 2.0.0
  bound: tangent_angle 0.5
  ```

  A bound is in its measure's unit (degrees for `tangent_angle`). A file covers a changed tool when its `tool`, `from`
  and `to` match.
- **Verdicts**, one per changed tool, after its report:
  - `PASS tool versions: <tool> <old> -> <new>: ...` when every output is equal bytes, or every changed output is
    measured and within its bound in a break file that covers the tool.
  - `FAIL tool versions: <tool> <old> -> <new>: <fixture> <output> ...` for a measured changed output with no break
    file covering the tool (naming the fixture), or over its bound (naming the measure and the bound). One FAIL line per
    failing output.
  - `INCONCLUSIVE tool versions: <tool> <old> -> <new>: <fixture> <output> ... kind <kind> ...` for a changed output its
    kind measures nothing for, with or without a break file. Never PASS.
- **Exit:** 1 if any line is FAIL; otherwise 3 if any is INCONCLUSIVE (or BLOCKED); otherwise 0.
- **At the release preflight:** `releaseLanes` in `scripts/lanes.mjs` holds a lane whose command is
  `node scripts/tool-versions.mjs check` (more arguments allowed), so `DEEP_PREFLIGHT=release node scripts/preflight.mjs`
  runs it.

### The lint

`node scripts/tool-versions.mjs lint [--root <tree>]` reads `<root>/Cargo.lock`'s `basisu` version and the transcoder
version a texture map's key names in `<root>/crates/deep-codecs` (its sources and its build script, if any). It prints
`PASS key versions` and exits 0 when they agree and the key's version comes from the lock file or the tool's own report.
When the key names a version written by hand that differs from the lock's, it prints
`FAIL key versions: <path>: ... basisu <key's version> ... basisu <lock's version> ...` and exits 1; a `  Fix:` line may
follow. Where the lint runs among the checks is the implementing change's to decide.

### The transcode's key

`deep_codecs::run` on a `transcode` job (`{op: "transcode", path, role, bc, out}`) answers, beside what it answers at the
base, `key`: the string a made-ready map is kept under, which names the source's SHA-256 and the transcoder as
`basisu <version>`, the version the lock file pins (and may name the role, the cutoff and the format). Its `transcoder`
is that same `basisu <version>`. `crates/deep-gpu-layer` keeps the maps it made ready by that key, so a second load whose
key equals the first's transcodes nothing.

## The scratch trees

- **stub-rows** (kind `test.rows`, output `rows`, `delta: {rows: 'changed_rows'}`): three fixtures, `fx-alpha`,
  `fx-beta`, `fx-gamma`, each a few words; the tool writes `<i>,<WORD>` per line. Versions 1.0.0 and 2.0.0 are the same
  program. The plant: version 2.0.0 flips one bit of one byte of `fx-beta`'s output.
- **stub-tangents** (kind `test.tangents`, output `mesh`, `delta: {mesh: 'tangent_angle'}`): one fixture, `corners-mesh`,
  a glTF binary of 100 triangles with no indices (300 corners), each with normal +z and tangent (1, 0, 0, 1). Version
  1.0.0 writes the mesh back unchanged; version 2.0.0 turns the tangents of 129 corners (every second one of the first
  258) by 0.35° about +z. Break files: bound 0.5, bound 0.2, and none.
- **stub-plain** (kind `test.plain`, output `text`, no `delta`): two fixtures; version 2.0.0 writes other text. It sits
  beside an unchanged stub-rows, and runs once with no break file and once with one that names `stub-plain`, 1.0.0 and
  2.0.0 and no bound.
- **The planted lock**: a copy of this checkout's `crates/deep-codecs`, root `Cargo.toml` and `Cargo.lock`, the lock's
  `basisu` entry and the crate's `basisu` pin moved to the next minor version, and the crate's `TRANSCODER` line (or a
  line added to `maps.rs`) the base's hand-written `pub const TRANSCODER: &str = "basisu <the lock's real version>";`.

## Criteria and their tests

IDs as `scripts/proof-change.mjs` computes them (the checkbox text, trimmed, white space collapsed, SHA-256, 8 hex).

| ID | Criterion (short) | Tests | Wrong programs each is meant to fail |
|---|---|---|---|
| `#1996.20a73f17` | same bytes pass, 0 of 3 changed; a flipped byte fails naming tool, versions, fixture | `delta.test.mjs` (3): the release lane; same bytes; the flip | the base (no step, no lane); a step that never runs the old version or compares outputs against the fixtures' `expect` only; a step that passes a change with no break file; a report that counts changed fixtures wrong ("0 of 3" for the flip); a FAIL line that names no fixture |
| `#1996.1d5e5a4c` | 129 corners, 0.35°; bound 0.5 passes, 0.2 fails naming the measure; hashes alone fail | `tangents.test.mjs` (4): the angle; bound 0.5; bound 0.2; no break file | a report that compares hashes alone (no `tangent_angle` line: fails the line that asks for the largest angle); an angle in radians or per vertex of an indexed weld; a corner count of every corner or of the fixtures; a step that passes any break file whatever its bound; one that fails within the bound; a FAIL line that names no measure |
| `#1996.c4da52aa` | no delta measure: unmeasured, INCONCLUSIVE, never PASS, naming the kind | `unmeasured.test.mjs` (2): no break file; a break file naming the tool and both versions | a planted preflight that passes an unmeasured change (PASS, exit 0), with or without a break file; one that FAILs it (exit 1) or reads it as equal bytes; one that makes every tool INCONCLUSIVE (the unchanged measured tool beside it must PASS); a line that names no kind |
| `#1996.19035686` | key's transcoder = lock's; planted lock fails the lint naming both; second load transcodes nothing | `transcoder.test.mjs` (3): the lint on this checkout; the lint on the planted lock; `transcoder_key.rs` through cargo | the base (no lint; no `key`); a planted build whose lock pins another version while the key keeps the old string (the lint must FAIL naming both); a lint that names one version only; a key that holds no transcoder version, or one read from a string beside the lock; a key that changes between two loads of the same map (a time, a counter, a path) |

## What this suite does not prove

- **That deep-gpu's second load hits its cache on the new key.** Building deep-gpu is out of this suite's cost; the
  Rust test shows two loads of one written KTX2 map get the same key naming the lock's version and the source's hash.
  That deep-gpu keeps made-ready maps by that key and marks the second load untranscoded is #423 AC6's test
  (`tests/acceptance/423/ktx2.test.ts`), which reads it from the receipt.
- **The real tools.** The step runs stub tools in scratch trees; it does not run the engine's tools against the last
  release (the issue's Proof line, made by hand at release).
- **`sampled_distance` and `texel_difference`.** Stated above; no test reads them.
- **The step inside a full preflight run.** The tests read `releaseLanes` and run the step alone, never
  `scripts/preflight.mjs`.

## The base

`BASE-FAILURE.txt` holds the run at the base. Every test fails at an assertion of its own: the step and the lint are
missing (`Cannot find module scripts/tool-versions.mjs`, so no report line, no PASS line, exit 1 where 0, 3 or a line
was asked for), the release lanes name no such step, and cargo has no test target `acceptance_1996_transcoder_key`
(exit 101 where `test result: ok` was asked for). Run with that target registered at the base in a scratch copy,
`transcoder_key.rs` compiles and fails at its assertion on `key`, which the base's `transcode` reply lacks.
