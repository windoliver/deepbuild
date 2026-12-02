# Acceptance tests for #205: operator authoring for packs — graphs of every kind, step functions and a WGSL subset the core lowers to its own steps

Written first, blind, from issue #205 (its Scope, Fields, seventeen acceptance criteria, Proof and Oracle lines), the
design sections it links and those they lean on, its Oracle page and the upstream files that page pins, and base commit
`6f374693a` ("Merge pull request #4108 …", main), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). One test per criterion, plus one per planted twin a criterion names, plus a split of criterion 9 into its
untimed and timed halves.

## What was read

- Issue #205 (`gh issue view 205`), no comments. Criterion IDs are `scripts/proof-change.mjs`'s `criterionId` of each
  criterion's text.
- `node scripts/design-section.mjs --issue 205`: technical design, GPU operator; canvas primitives, GPU operators, as
  data (the operator, its steps, inputs, outputs, place in the frame; Compile, validate and cache, with the WGSL subset
  and pass fusion; Operator cost and limits; Determinism class; Shipped operators and composed graphs, with pack graphs
  and step functions; Every public step; Operator budgets by class); Pack.
- The Oracle page `doneright/oracles/issues/205.md` (DeepBuildAI/deepbuild, branch `doneright`), and from the upstream
  projects at the commits it pins: the conformance suite's `shader/validation/expression/precedence.spec.ts`
  (`binary_requires_parentheses`), and naga's `naga/tests/naga/wgsl_errors.rs` (`recursive_function`,
  `cyclic_function`, the line:column snapshots).
- At the base, for surfaces and conventions only: AGENTS.md; `tests/acceptance/429/`, `431/`, `161/`, `3799/`,
  `1397/`, `4082/`, `1041/` (scenario and `deep_query` shapes) and `380/` (its WGSL-subset fixture `source-loop`);
  `crates/deep-effects-render/src/compile.rs` (`front_end`), `crates/deep-canvas-effects/src/graph/read.rs`; `packs/fx-1.0.0/pack.json` (fx.levels@1's graph),
  `packs/chrome-fx-1.0.0/pack.json` (a pack's `functions`); `crates/deep-canvas/src/steps.rs` (the op table, version 1);
  `crates/deep-canvas-effects/src/{graph,check,module,fx}.rs` and `check/inner.rs` (use@1's inlining, USE_DEPTH, the
  estimate, the pack check of `operators` and `functions`); `crates/deep-gpu-layer/src/{calls,main,effects}.rs`,
  `effects/check_operator.rs`, `view3d.rs`, `view3d/parse.rs`, `live.rs` (pass rows), `compile.rs`;
  `crates/deep-show/src/{main,packs,query}.rs`, `kinds/replies.rs`, `canvas_side.rs`;
  `crates/deep-canvas/src/document/packs/module_fields.rs`; `scripts/{lanes,lanes-lists,benchmark,comment-ratchet}.mjs`.
- Not seen: any other worktree, branch, pull request, stash or issue comment.

What the base already does and these tests don't credit: a pack's `functions` (`{about, ports: {in, out}, steps}`)
and `use@1 {name, <port>: arg}` inlined at most 4 deep, with a call holding an implicit derivative refused under
divergent flow (#431); a call past 4 deep or a cycle is `operator_unknown_op`; the pack check puts each of a pack's
`operators` through the operator check with its functions inlined and refuses a shipped operator's name, each refusal
`out_of_range` at `operators/<name>` with the operator issue's JSON in its message; `check_operator` answers `class`,
`estimate_ns` and `timing`; `install_pack` answers `check_ms`. #380's front end (`crates/deep-effects-render/src/
compile.rs`, `front_end`) reads `source: {"wgsl": "<asset ID>"}` through `assets`, parses it with naga behind a prelude
of its own `struct In` (the declared value inputs) and `struct Out` (`color`), refuses `loop` and `while` at their line,
column and construct, and refuses every other source as a whole ("lowers no WGSL-subset source to steps yet"); a
source's `outputs` name only their type. There is no lowering, no GLSL dialect, no canonical hash or pipeline key in
any reply, no item that names a pack graph, no `operator_pipelines`,
no `notices` or `packs` rows on `view3d`, no `op_table` hook, no `deep_query` of operators and none of the planted
names below.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/205 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/205/tsconfig.json   # type-check
```

Each file builds what it uses once, in `beforeAll` (`cargo build --locked --bin deep-gpu`, and `cargo build --locked
--bin deep-show --no-default-features --features full` for `ac05`, `ac09-*` and `ac15`), copies the binary out of
`target/debug`, and fails every test that uses it with cargo's error when the build failed. Each test writes into its
own temporary folders and deletes them. Node built-ins and vitest only; no network.

`lane.json` runs the folder alone (`binary`: a sibling's cargo build rewrites the binaries mid-run) and names
`ac09-timed.test.ts` as timed; `scripts/lanes-lists.mjs` needs no edit.

Where a test can't judge: everything the GPU layer draws runs on Metal, so off macOS a test fails `INCONCLUSIVE:`,
never passing. `ac09-timed.test.ts` fails `INCONCLUSIVE:` off a reference Mac or under load (the perf lane's own
`judgeLimit`, read before anything is timed and with each run's load); a FAIL there is a FAIL. `ac17-taste.test.ts`
keeps its two screenshots in `DEEPBUILD_EVIDENCE_DIR` (else `$TMPDIR/deep-205-evidence`), prints their paths for the PR
and the session, and reads the taste call from the file `DEEPBUILD_TASTE_205` names: `{"criterion": "#205.59cbf1c2",
"by": "you", "screenshots": [sha256 × 2], "call": "looks_right" | "looks_wrong"}`; with no record, or one on other
files, it fails `INCONCLUSIVE:`; `looks_wrong` fails it. No other test reads a picture to judge it.

## The surface under test

**No new binary.** `deep-gpu run [--planted <name>]` (#377: one scenario `{"out", "calls"}` per line, one `{"ok": true,
"replies"}` line back, files under `out` named by SHA-256) and `deep-show run [--planted <name>]` (one scenario
`{"evidence", "packs", "calls", …}`), with fields added to existing calls, one `deep_query` view and ten planted
programs. Everything not listed is the base's, used as it is.

### An operator written in a source

An operator (or a step function) may carry `source: {"wgsl": "<asset ID>"}` or `source: {"glsl": "<asset ID>"}` in
place of `steps`. The asset ID these tests use is the SHA-256 of the source file's UTF-8 bytes; `check_operator`, `view3d` and `live`
resolve it through the call's `assets: {sha256 → path}`, as they resolve a texture by hash; a document's `assets` map
`{name → {sha256, license}}` and the evidence store resolve it in `deep-show`. Its `outputs` name only their type, as at the
base: `{"color": {"type": "vec4"}, "blend": "replace"}` for a pass, `{"base_color": {"type": "vec3"}}` for a material;
a compute operator's storage outputs are declared as today.

The WGSL subset, as these tests write it, on #380's convention: the core writes the prelude, the source only its
functions.

- Entry `fn material(i: In) -> Out`, `fn pass(i: In) -> Out` or `fn compute(i: In)`; the source declares no `In` or
  `Out` (the base already writes them, and a second is a redefinition).
- The core's `In` holds each declared value input by name (`i.in_black`), as at the base, and beside them each public
  step with no arguments the kind may use, by the step's name and type (`screen_uv`, `uv0`, `pixel: vec2<u32>`,
  `element`, `seed`): `i.screen_uv` reads that step. The core's `Out` holds each declared output (`color`, `base_color`).
- The core also declares, before the source, each texture input `src` as `var src: texture_2d<f32>;` with `var
  src_sampler: sampler;` and each storage output `out` as `var<storage, read_write> out: array<T>;` (atomic for an
  atomic's target). The source names them; any declaration of its own at module scope (`@group(3) @binding(0) var…`)
  is refused.
- `textureSample`, `textureSampleLevel`, `textureSampleGrad`, `dpdx`, `dpdy`, `clamp`, `mix`, `max`, `sin`, `atomicAdd`,
  `atomicMax`, `bitcast` and the arithmetic, bit and compare operators lower to their public steps; `if`/`else` to
  `select`; `for` with a constant count to `repeat`, `if (c) { break; }` in its body to the repeat's `stop_if`.

The GLSL subset: `void mainImage(out vec4 color, in vec2 coord)`; `coord` is the `pixel` step as `vec2`; each
`uniform` names a declared input of the operator (`uniform float time;` for an input `{"type": "f32", "from": {"time":
"t"}}`, which lowers to `t`; `uniform vec2 resolution;` for an input `{"type": "vec2", "from": {"view": "screen_size"}}`,
which lowers to `screen_size`; `uniform sampler2D src;` for a texture input); `texture(name, uv)` samples a declared texture
input. The resolution input's form `"from": {"view": "screen_size"}` is this job's choice (the design lists no input of the view
size).

### `check_operator` (#380, #429, #431): fields added

```json
{"call": "check_operator", "operator": {…, "source": {"wgsl": "<sha256>"}}, "assets": {"<sha256>": "<path>"}, "packs": [{"id", "dir"}],
 "reference": {"size": [w, h]}, "as_written": true}
→ {"outcome", "issues", "reached", "class", "estimate_ns", "timing": {…, "lower_ms", "lower_thread"},
   "canonical": {"hash", "steps": [Step], "outputs": {name → "@k"}}, "key", "wgsl", "reference": {…}, "as_written": {"size", "gpu"}}
```

- `canonical` (whenever the operator lowered, refused later or not): the operator's steps in canonical order, the
  order and form its key hashes, independent of step IDs. Each `Step` is `{"op": "name@major", "args": {port →
  "@<k>" | "@<k>.<port>" | input name | literal}, "when"?, "line"?, "column"?}`, `@<k>` naming the k-th step of the
  list; a `repeat@1`'s body nests its own steps in `args.body` the same way. `line` and `column` are the source's,
  1-based, on every step a source lowered to (absent for a graph written as steps). `hash` is at least 32 hex digits
  over the steps and args alone (no line), so a source and a hand-written graph that lower alike hash alike. `outputs`
  maps each output to its step. `ac02` and `ac09-timed` turn `canonical.steps` back into a graph, step `@k` as `s<k>`.
- `key`: the operator's pipeline key, 32 hex digits (Compile, validate and cache: `key`).
- `wgsl`: the SHA-256 of the WGSL module the pipeline cache holds for that key, written under `out` as `<sha>.wgsl`.
- `as_written: true` (test code only, the design's "a WGSL-subset source also runs as written through naga on the
  same GPU"): the source itself, as written, run through naga on the same GPU by the same harness and size as
  `reference`, answered as `as_written: {"size", "gpu": sha256}`, an `.f32` RGBA file.
- `timing.lower_ms`: the source's parse and lowering, wall time; `timing.lower_thread`: the thread it ran on.
- Issues: `operator_source {line, column, construct}` (`construct` a string naming what was refused: `loop`, the
  binding, `atomicAdd`, `while`, the uniform's name, `extension`, the function's name, `dFdx`, or both operators of
  an unparenthesized mix, e.g. `& and +`); `operator_unbounded {line}`; `operator_kind_rule {step, line?}` (`step`
  the call's ID for a call); `not_exact {line?, function?, step?}`; `operator_cycle` naming every function in the
  cycle; `operator_limit`; `cost_understated`. A step function may carry a declared `exact: true`, which the check
  compares and never takes.
- `packs` keep the base's meaning: the folders' step functions, loaded without a pack check.

### Documents name pack graphs; `view3d` and `live` (fields added)

- An item `{"kind": "gpu.<kind>@1", "params": {"op": "<pack>.<name>@<major>", …}}` uses that pack graph by name, as a
  group's pass uses fx@1's; its other params place it (`chain`, `order`, `resolution`). A `material@1`'s `params.op`
  names that item, as today. The document names the pack in `packs: ["<owner>/<name>@<version>"]`; the call installs
  it with `packs: [{"id", "dir"}]`. An item may also be a whole operator with a `source` (#429's `asItem`).
- `view3d` reply: `operator_pipelines: [key]`, the distinct operator pipelines the call's session holds once its frames
  drew; each frame's `operators: [{"item", "operator", "drew": "operator" | "fallback" | "off"}]` (as `live`'s rows);
  `packs: [{"id", "version", "op_table", "graphs": {name → {"estimate_ns", "declared_ns"}}}]`, each pack version's
  check record; `notices: [{"code", "severity": "notice", "graph", "versions": [checked, now], "estimate_ns"}]`.
- `view3d` and `live` take `assets`, and `view3d` takes the test hook `op_table: {"version", "ns_per_unit", "weights":
  {op → weight}}`: for that call the op table is the build's with that version, each listed op's weight replaced and
  every weight costed at `ns_per_unit` (`fbm@1`'s and `noise@1`'s per octave). A process keeps each pack version's
  check (by ID, version and folder) and never checks it again; a later call reads its record.

### `install_pack` (deep-show)

Its refusals of a pack graph carry the operator check's own code (`operator_kind_rule`, …) and name the graph
(`path` or text) and the step. A pack's graph whose name doesn't carry its pack (`fx.levels@1` in toon@1) or is a
shipped operator's (`blur@1`) is refused, naming it.

### `deep_query` (deep-show, #411's form)

`{"call": "deep_query", "session", "doc", "what": "operators", "items": [id]}` → `{"operators": {id: {"source":
{"glsl" | "wgsl": sha256}, "lowered": {"steps": [Step], "outputs"}}}}`, each `Step` as `canonical.steps`, with its line.

### The fixtures

All in `fixtures.ts` and `packs.ts`, written from the issue's values: the levels source (fx.levels@1 with `clamp` and
`mix`, line 7 its clamp), `secret_ramp`, the four refusals of criterion 3 (loop at line 7 column 3), the f32 multiply
at line 12 and its all-integer twin, the parallax loop (textureSample or textureSampleGrad at line 9), the if/else at
line 4, the as-written source (its clamp at line 5), the precedence source (line 7), the 20 GLSL/WGSL twins (four each
of plasma, rings, value noise, a distance-field scene and a checker), the GLSL mod source (line 6, `mod(-1.0, 3.0)` at
line 7), seven GLSL refusals, the 32- and 33-sample loops, a 300-line source; the packs toon@1 (`toon.cel@1` material,
`toon.outline@1` pass, `toon.scatter@1` compute, `toon.ramp@1` and `toon.edge@1`), a@1 (a.f@1 ↔ a.g@1, a.h@1 calls
itself), d@1 (d.f1@1 … d.f5@1), x@1 (`x.addf@1`, one f32 add, declared exact) and bulk@1 (50 graphs, 50 functions);
the two test op tables (`ns_per_unit` 0.15; noise octave 16 in version 1, 24 in version 2, so toon.cel@1's 16 units and
three octaves estimate 9.6 and 13.2 ns).

## Planted programs (`--planted <name>`, each reachable only there)

| Name | Binary | The wrong program | Criterion | The test fails it with |
|---|---|---|---|---|
| `drops_clamp` | deep-gpu | The lowering drops every `clamp` call: its value passes through unchanged, so its line lowers to no step | 1, 11 | "the first step that differs is step k: fx@1's clamp@1 …"; "line 5 … lowered to no step" |
| `source_to_naga` | deep-gpu | The compile path hands the source text, not the core's emission, to naga's backends and the pipeline | 2 | "ramp-in-the-subset: … holds identifiers from the source: secret_ramp …" |
| `loop_left_to_wgpu` | deep-gpu | The front end accepts `loop` and leaves wgpu's forced loop bounding to end it | 3 | "the source loop (<sha>) is accepted …" |
| `function_declared_exact` | deep-gpu | The check takes a step function's declared `exact` instead of deriving it from its body | 6 | "x.addf@1: an exact operator that calls it is accepted …" |
| `no_divergence_rule` | deep-gpu | #431's plant, reused: the check has no derivative rule and the graph goes on to naga | 7 | "the loop with textureSample is refused, but not with operator_kind_rule naming line 9 …" |
| `reestimates_published` | deep-gpu | Under a newer op table the check re-estimates a published pack graph and refuses it as it would a document's own | 8 | "toon.cel@1: the published graph doesn't check and draw under op table version 2 …" |
| `select_arms_swapped` | deep-gpu | The lowering of if/else passes the arms to `select(f, t, cond)` swapped | 10 | "line 4: at x = 0.75 the lowered select returns … not a" |
| `glsl_mod_as_rem` | deep-gpu | GLSL `mod` lowers to WGSL's `%` (`rem@1`, x − y·trunc(x ÷ y)) | 13 | "line 7: mod(-1.0, 3.0) lowers to -1, not 2.0" |
| `while_as_64_trips` | deep-gpu | The GLSL front end turns `while` into a fixed 64-trip loop | 14 | "line 5: while is accepted …" |
| `precedence_from_parse` | deep-gpu | The lowering takes the front end's parse alone, so a bitwise operator mixed without parentheses is accepted | 16 | "line 7: a & b + c is accepted …" (×3) |

Each is selected as the base's plants are (`deep-gpu run --planted <name>`, a variant of `Planted` in
`crates/deep-gpu-layer/src/main.rs`). At the base the binary refuses each new name and exits non-zero, which fails
the plant's test at "deep-gpu … exits 0".

## Criteria to tests

| Criterion | File, test | Asserts | Wrong program it fails on |
|---|---|---|---|
| 1 `#205.758764b1` | `ac01-levels`: canonical hash and pixel hash | the levels source and fx@1's fx.levels@1, each over the levels fixture (a 64 × 32 PNG of eight grey steps and eight colours), are accepted with equal `canonical.hash` and equal `reference.gpu` | a lowering that orders, merges or drops steps; a graph other than fx@1's |
| 1 | `ac01-levels`: no pipeline added | a figure naming fx.levels@1 and the subset twin holds as many `operator_pipelines` as one naming fx.levels@1 alone | a source keyed by its text |
| 1 (plant) | `ac01-levels`: drops_clamp | the same check fails, naming the first differing step, fx@1's `clamp@1` | — |
| 2 `#205.10d896d7` | `ac02-core-wgsl` | the module in the cache for the source equals, byte for byte, the module for the graph of its canonical steps (another process), and holds none of secret_ramp, ramp_arg, knee_value, ramped_level | a pipeline built from the source text |
| 2 (plant) | `ac02-core-wgsl`: source_to_naga | fails naming the operator and secret_ramp | — |
| 3 `#205.9307bbfd` | `ac03-refusals` | loop → `operator_source` line 7, column 3, construct `loop`; for over a sampled n → `operator_unbounded` line 4; `@group(3) @binding(0)` → `operator_source` line 1 naming the binding; a read atomicAdd → `operator_source` at line 2 naming atomicAdd | a front end that lowers or approximates them |
| 3 (plant) | `ac03-refusals`: loop_left_to_wgpu | fails naming the loop source | — |
| 4 `#205.5b63f4f6` | `ac04-class-cost` | declared exact with an f32 multiply at line 12 → `not_exact` at line 12; declared same_machine → accepted, class same_machine; all-integer → class exact; declared 0.7 × its estimate → `cost_understated` | a class or cost read from the declaration or the text |
| 5 `#205.41775433` | `ac05-kinds` (3 tests) | toon@1 installs with no issue and its figure draws all three graphs (`drew: "operator"`); with ddx in toon.scatter@1 → `operator_kind_rule` naming toon.scatter@1 and step `slope`; a toon graph named fx.levels@1 or blur@1 → refused naming it | a pack check that takes only pass graphs; one that misses the kind rule or the clash |
| 6 `#205.1eb3cb5d` | `ac06-functions` | toon.ramp@1 through toon.cel@1 (material) and toon.outline@1 (pass over a 1-px checker) gives the same red channel bit for bit at 64 × 64, through all three bands; toon.edge@1 (ddx) from compute → `operator_kind_rule` naming the call `slopecall`; a.f@1 ↔ a.g@1 → `operator_cycle` naming both, and a.h@1 calling itself naming it (naga's `cyclic_function` and `recursive_function`, ported); d.f1@1 (5 deep) → `operator_limit`, d.f2@1 (4 deep) accepted; an exact operator calling x.addf@1 → `not_exact` naming x.addf@1 and its step `fadd` | the base (`operator_unknown_op`; `not_exact` at `determinism` naming no step; the kind rule at the inlined step) |
| 6 (plant) | `ac06-functions`: function_declared_exact | fails naming x.addf@1 | — |
| 7 `#205.7f6f1e60` | `ac07-derivative` | textureSample at line 9 in the loop that breaks on its height → `operator_kind_rule` with `line` 9 and a `step`; with textureSampleGrad it checks, lowering to a `repeat@1` with `stop_if` and `sample_grad@1` at line 9 | a refusal left to naga (`operator_compile`, no line) |
| 7 (plant) | `ac07-derivative`: no_divergence_rule | the plant refuses the first source at `operator_compile` with no line, and the check fails on it | — |
| 8 `#205.20909fc1` | `ac08-reweighed` | under op table 1 the figure draws toon.cel@1 and toon@1's record says op_table 1, 9.6 ns; under 2 it still draws with a `cost_understated` notice naming toon.cel@1, versions [1, 2], 13.2 ns; the document's own graph with cel's steps is refused with `cost_understated` | re-estimating a published version |
| 8 (plant) | `ac08-reweighed`: reestimates_published | fails naming toon.cel@1 | — |
| 9 `#205.addd3dca` | `ac09-budgets` | budgets.json has one task with this criterion, targets `{lower_ms: 2, pack_check_ms: 1000, gpu_time_ratio: 0.02}`, naming #205, accepted by the lane's validator against the merge base; a 300-line source reports `lower_ms` off the UI thread; bulk@1 installs with `check_ms` | no task; lowering on the UI thread |
| 9 | `ac09-timed` | five runs after a warm-up, judged by `judgeLimit`: `lower_ms` under 2, `check_ms` under 1,000, and \|subset pass ms ÷ hand-written pass ms − 1\| under 0.02 (the median pass span over frames 4–120 of a moving 640 × 360 figure in `live`) | a slower lowering, pack check or emission |
| 10 `#205.80831c82` | `ac10-select` | at x = 0.75 every pixel is a's f32 bits, at 0.25 b's, each bit for bit the hand-written `select@1 {f: b, t: a, cond: gt(x, 0.5)}`'s, and a `select@1` names line 4 | an if/else lowered other than to select's order |
| 10 (plant) | `ac10-select`: select_arms_swapped | fails naming line 4 at x = 0.75 | — |
| 11 `#205.abe3ef0f` | `ac11-as-written` | the lowered graph's `reference.gpu` is within one 10-bit code (1/1023 of max(1, \|v\|), #429's reading) of `as_written.gpu` at every value | a lowering that changes a value |
| 11 (plant) | `ac11-as-written`: drops_clamp | fails naming line 5 | — |
| 12 `#205.3a9f06d5` | `ac12-glsl-twins` | each of the 20 GLSL sources has its WGSL twin's `canonical.hash`, `key` and `reference.gpu`; the first lowers to `pixel@1`, `t@1` and `screen_size@1` | a GLSL lowering by other rules |
| 13 `#205.254bd3bc` | `ac13-glsl-mod` | `mod(-1.0, 3.0)` reads 2.0; `mod(x, y)` within 1e-6 of x − y·⌊x ÷ y⌋ in f64 at 1,000 seeded inputs (x and y exact in f32, quotients clear of a whole number by 1e-3) | WGSL's `%` |
| 13 (plant) | `ac13-glsl-mod`: glsl_mod_as_rem | fails naming line 7 with −1 | — |
| 14 `#205.0508b9c8` | `ac14-glsl-refusals` | while (line 5), a for bound by an input of max 100 (line 4), an undeclared uniform `gain` and sampler `noise_map` (line 1), `#extension` (line 1), recursion (line 1 or 2, naming `fall`), dFdx in a loop with a break (line 7): each `operator_source` with that line, a column on it and a construct naming it | a front end that lowers or ignores them |
| 14 (plant) | `ac14-glsl-refusals`: while_as_64_trips | fails naming line 5 | — |
| 15 `#205.108cbb24` | `ac15-glsl-texture` (2 tests) | `texture(src, …)` lowers to `sample@1` of `src` at line 6; `texture(shade, …)` with `shade` an f32 input is refused naming shade; 32 samples check in GLSL and WGSL at one estimate, 33 are `operator_limit` in both; `deep_query` returns the GLSL source and its lowered steps, each with a line in 1..9, the sample at line 6 | a texture bound to anything else; GLSL samples counted apart; lines lost |
| 16 `#205.d93ee581` | `ac16-precedence` | `a & b + c` at line 7 (a pack operator) → `operator_source` line 7, construct naming `&` and `+`; so `a & b \| c`, `a ^ b << c`; `(a & b) + c` checks; and the conformance suite's `binary_requires_parentheses`, ported over the 16 u32 operators (253 pairs): a pair the spec's table allows checks, any other is refused with an error at line 7 | a precedence taken from the parse |
| 16 (plant) | `ac16-precedence`: precedence_from_parse | all three fail, each naming line 7 | — |
| 17 `#205.59cbf1c2` | `ac17-taste` | two `view3d` final PNGs (the levels fixture under the subset's levels, the toon figure) kept and shown; the recorded taste call | INCONCLUSIVE without a call |

## The oracle

| Upstream test | Use here |
|---|---|
| naga `wgsl_errors.rs` snapshots (criterion 3) | the line and column of a refusal are the front end's span start, 1-based: loop at 7:3 asserted exactly |
| conformance suite, f32 multiplication and i32 arithmetic (criterion 4) | the rule behind not_exact for an f32 multiply and exact for integers; not run (the criterion's own cases are) |
| conformance suite, derivatives only in fragment (criteria 5, 6) | as behaviour: ddx in a compute graph, and a function holding one called from compute, refused |
| conformance suite, no recursion; naga `recursive_function`, `cyclic_function` (criterion 6) | ported: a.f@1 ↔ a.g@1 named both, a.h@1 named |
| conformance suite, uniformity (criterion 7) | as behaviour: an implicit-derivative sample in a loop with a break refused before naga |
| conformance suite, `select` (criterion 10) | select(f, t, cond) returns t when cond holds: the hand-written graph and the values |
| conformance suite, `precedence.spec.ts` (criterion 16) | `binary_requires_parentheses` ported over the u32 operators (logical operators left out: the source's inputs are u32) |

## Readings where the issue and design leave a choice

- **fx.levels@1's graph.** At the base it is written with `spline@1` through two points, which no WGSL construct
  lowers to, and the criterion speaks of "the clamp on the input range". The source writes levels as fx@1's graph does
  (premultiplied in, divided by max(alpha, 1e-6), each channel mapped from [in_black, in_white] to [out_black,
  out_white], held at its ends, multiplied by alpha) with `clamp` and `mix` and a guarded span; criterion 1 holds once
  fx@1's graph is the same operations in the same order. #161's tests read its pixels, which don't change.
- **"Using both in one figure adds no pipeline"** is the count of `operator_pipelines`, so fusing the two passes or
  sharing one key both read as no pipeline added; the canonical hash test holds the steps equal.
- **"The hand-written graph of the same steps"** (criterion 2) is `canonical.steps` written back as a graph.
- **"Naming the source"** is the fixture's name and its asset ID; "naming the line" is `line N` at the failure's start.
- **toon.ramp@1's same input**: both callers take the light as 1 − screen_uv.y, the cel's band as its base colour (tint
  1) and the outline's as its ink, every pixel an edge over a 1-px checker.
- **Criterion 14's divergent derivative** is dFdx in a loop with a break: an `if` lowers to select, which runs both
  sides, so it never needs the rule.
- **The test op tables** cost every op at 0.15 ns a unit, so toon@1's other graphs declare 10 ns (and 10 ns an element)
  and the figure stays in the figure class at 192 × 128.
- **Exact operators** read f32 only through `bitcast`, so line 12's multiply is the source's one f32 operation.
- **The values stage** (#1397) refuses a composed operator that isn't proven free of NaN and infinity before its cost
  is read. Every fixture meant to check is bounded: texture assets read [0, 1], inputs declare ranges, divisions are
  guarded (`max(…, 1e-6)`, `max(resolution.y, 1.0)`), and the parallax source clamps `uv0` into [0, 1] before its
  derivatives and its loop (`uv0@1` reads as the whole f32 range). Hand-written step twins of the GLSL mod source, of
  a value-noise twin and of the clamped parallax gradients were checked through the base's `check_operator` and
  accepted; the unclamped `ddx` of `uv0` was refused there (`operator.value`, unknown_range). Pack graphs are
  first-party, which the stage doesn't refuse.

## Not asserted, because no criterion says so

`deep_kinds` listing a pack's graphs and functions with their ports, kinds and class (Scope); `switch`, `discard`,
`var` and calls lowered beyond what the fixtures use; the 64 KB cap; `core.bump@1`; the 2,048-step inlined cap; a
pack function written in a source.

## On the base

`BASE-FAILURE.txt` holds the base run and why each test fails there: all 34 fail, the timed one `INCONCLUSIVE:` (this
Mac is no reference Mac at rest), each other at an assertion of the surface or rule it checks.
