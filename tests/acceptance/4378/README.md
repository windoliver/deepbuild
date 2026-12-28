# Acceptance tests for #4378: a pure-Rust math typesetter in place of typst and mitex, and live formulas

Written first and blind, from issue #4378 (its evidence-status note, Scope, four acceptance criteria and Proof), the
design sections it links and base commit `83e775bba`, by a job that never saw an implementation, any other worktree,
branch, stash or pull request; none exists at the base. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4378, live, no comments. Its dependencies #4370 (deep-typeset in its own Cargo workspace) and #4394 are
  merged at the base.
- `node scripts/design-section.mjs --issue 4378`: Vector and formula; Cut, or deferred (In-app LaTeX typesetting, which
  the issue reopens); Asset job: typeset. Also `docs/canvas-primitives.md`: Vector and formula `vector@1` (read-only
  per part `{id, source, box}`), Channel and key, Driver.
- At the base, for surfaces only: `crates/deep-typeset` (its own lockfile, typst 0.15.1, mitex, ttf-parser, the 16 pt
  size), `packages/jobs/typeset/` (`index.ts`'s registration, `tool/typeset.mjs`: one request a line, and its exported
  `typeset(params)` answering `{svg, probe}` in the same process), `scripts/typeset-wasm.mjs` (`--check`),
  `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `scripts/throttle.mjs`,
  `scripts/lease`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twins.json`'s shape),
  `crates/deep-show/src/main.rs` and `frames.rs` (`eval`'s `paths` answered in `values`, `frames`' per-frame
  `frame_ms`), `crates/deep-play/src/read.rs`.
- Suites as models: `220` (its README, helpers and twins, imported here, never copied), `4372` (timed readings under a
  timed grant in a script of the suite's own), `2888` and `4808` (lane.json, README layout).

## Run them

macOS, from the repository root:

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4378 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4378/tsconfig.json
```

- **Builds.** `ac1-retired.test.ts` runs `scripts/lease node scripts/typeset-wasm.mjs --check`; `ac4-live.test.ts`
  runs `scripts/lease cargo build --locked [--release] --bin deep-show --no-default-features --features full`, the
  debug build for the 120 Hz test (as #220 and #494 run `deep-show run`) and the release build for the frame times. A
  release build's seal refuses every canvas module whose kit ledger record isn't PASS at its digest
  (`crates/deep-show/src/kit/ledger.rs`), so the timing test needs a current `crates/deep-show/kit-ledger.json`;
  `ac3-suite-220.test.ts` runs the #220 suite, which builds what it needs itself. All honor `CARGO_TARGET_DIR`.
- **Timed readings** run in `measure.ts` under `node scripts/throttle.mjs timed --wait 60`, started from inside the
  test; no grant in the wait is INCONCLUSIVE.
- **The second target triple** needs `docker pull --platform linux/amd64 node:<.node-version>-bookworm-slim` once; the
  suite pulls nothing, and without Docker or the image that test is INCONCLUSIVE (the #220 suite's rule, imported).
- **Safety.** Temp folders are `/tmp/dh220-*` (from #220's helpers) and `$TMPDIR/deep-4378-*`, removed after each
  file. Every process is one the suite started; nothing is stopped by name or port. Git runs without `GIT_*`.
- The lane is in `lane.json`. Delete `tests/acceptance/4378/node_modules` after a run if one appears.

## The surface under test

Where the issue and the design leave a name or a shape open, this job picked the smallest reading; the implementer
builds exactly these.

| # | Surface | Shape | At the base |
|---|---|---|---|
| 1 | The typeset plug-in | `packages/jobs/typeset/`, its tool registered for `typeset` as `typst-mitex@<version>` with `run {dir, entry}` (found by #220's `toolFiles`) | there |
| 2 | The tool's WebAssembly | every `.wasm` file under the tool's `run.dir`, summed; `node scripts/typeset-wasm.mjs --check` exits 0 | 28,781,754 bytes |
| 3 | The layout, timed | the tool's entry module's export `typeset(params) → {svg: string, probe: string}`, called in one Node process, as at the base; params are #220's (`{syntax, parts: [{source}], display, font, macros}`) | there |
| 4 | The tool's own process | #220's: one `{params, inputs: {}}` request a line on stdin, one `{outputs: {svg, probe}}` line each, in base64; a refused formula answers an empty SVG and a probe whose `issues` name it | there |
| 5 | A live formula | a `vector@1` item with no `src` and `params.formula: {syntax: "latex_math", parts: [{source}], display, font, macros, values: {<name>: number}}`; in a part's source `\value{<name>}` is typeset as that value at t written with two decimals (`1000` is `1000.00`); a channel or driver targets `items/<item>/params/formula/values/<name>` | missing |
| 6 | A live formula's parts at t | `eval {doc, t, paths: ["items/<item>/parts"]}` answers `values["items/<item>/parts"]`: the formula's parts at t in reading order, each `{id, source, box: [x, y, w, h]}` in canvas units, `source` the part's source as written | missing |
| 7 | A frame's time | `deep-show run`'s `frames {doc, count, from, step}`, each frame's `frame_ms`, the frame's evaluation, the live formula's layout included | there |

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: `#4378.` and the first 8 hex digits of the SHA-256 of the checkbox's text,
trimmed, white space collapsed. Each title starts `AC<n> #4378.<id>`.

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC1 `#4378.ce0a4bfe` | `ac1-retired.test.ts` | no Cargo.toml and no Cargo.lock … | Every `Cargo.toml` and `Cargo.lock` git lists (tracked, or untracked and not ignored) names no crate `typst`, `typst-layout`, `mitex*`, `hayro*` or `ttf-parser` (`_` read as `-`): in a lockfile no `name = "…"` and no dependency entry; in a manifest no dependency key, table header, `package =` or `name =` |
| AC1 | `ac1-retired.test.ts` | the typeset tool's WebAssembly is under 400 KB … | Surface 2 sums under 409,600 bytes (400 KB, 1 KB = 1,024 bytes, as this codebase counts a KB; fonts are data and not counted), then the build check exits 0, so the committed module is the one deep-typeset builds |
| AC2 `#4378.ea06b4d6` | `ac2-formula.test.ts` | the 100-token display formula … under 0.3 ms p95 by judgeLimit | `formula.ts`'s formula, an `aligned` environment holding nested fractions, an integral with limits, radicals and a `pmatrix`, is 100 tokens as TeX reads them (a control sequence is one token, every other non-space character one). Through surface 3, under a timed grant: 300 or more calls a run and at least 250 ms, each call a formula never set before (its two 3-digit numbers count on), p95 per run, after a warm-up run; five runs judged by `judgeLimit` against 0.3 ms, with idle cores and loads. FAIL fails; off a reference Mac or loaded it is INCONCLUSIVE, never a pass |
| AC2 | `ac2-formula.test.ts` | … the same SHA-256 on this Mac and in a linux/amd64 container | Surface 4 on this Mac and in #220's linux/amd64 container: the formula's SVG bytes and probe bytes have equal SHA-256, so every glyph position is equal |
| AC3 `#4378.3c879526` | `ac3-suite-220.test.ts` | the #220 suite, run whole in a child vitest, passes every test | `vitest run --root tests/acceptance/220` with a JSON report: every test passed; a test that failed with a message other than INCONCLUSIVE fails this one; one INCONCLUSIVE or skipped leaves it INCONCLUSIVE |
| AC3 | `ac3-parity.test.ts` | each corpus formula's glyph count, ink size, baseline and every part's ink box … | The six `formula.ts` `CORPUS` formulas through surface 4 against `goldens/` (below): the probe's `glyphs` equal; the ink width and height, the baseline below the ink top, and each part's four ink edges from the ink's top-left within 0.05 em (0.8 u at the 16 pt size) |
| AC3 | `ac3-parity.test.ts` | … typeset as parts draws exactly the outlines of its source typeset as one part, within 0.001 u | The five corpus formulas with more than one part, and each source joined by one space as one part: #220's `sameOutlines` over every part's sub-paths, each part drawing something |
| AC3 | `ac3-parity.test.ts` | the job's tool refuses an unknown command and unbalanced braces … and expands \newcommand macros … | `\foo{x} + 1` answers a `typeset.unknown_command` naming `\foo` and an empty SVG; `\frac{a}{b` and `\frac{a}{b}}` each a `typeset.*` issue and an empty SVG; `x \in \R + \half{y}` with `\newcommand{\R}{\mathbb{R}}` and `\newcommand{\half}[1]{\frac{#1}{2}}` draws the outlines of `x \in \mathbb{R} + \frac{y}{2}` within 0.001 u |
| AC4 `#4378.db400cb3` | `ac4-live.test.ts` | at each 1/120 s over 2 s, the channel-bound and driver-bound formulas' parts widen … | A film with `fc`, its `k` keyed linearly by a channel from 1 at 0 s to 1000 at 2 s, and `fd`, its `k` written by the driver `1 + 499.5 * t`; both `r =` and `\sqrt{\value{k}}`. In one `deep-show run`: `deep show` presents it with no error issue; `eval` at the 241 times k/120 s reads surface 6 for both; the two items' parts have the same sizes within 0.001 u; the radical's width over `r =`'s never shrinks as k grows and takes at least 3 values (k has 1 to 4 digits); `eval` at 1 s again after 2 s answers the same values; no SVG is kept in the evidence store, as an offline job would keep one |
| AC4 | `ac4-live.test.ts` | each frame … evaluates within 1/120 s (8.33 ms) at p99 by judgeLimit | Under a timed grant, the same film presented and `frames {count: 240, from: "0s", step: "1/120s"}` six times, the first a warm-up: each run's p99 `frame_ms` judged by `judgeLimit` against 1000/120 ms |

## The reference renders

`goldens/<name>.svg` and `.json` are the SVG and probe that the base's `typeset.wasm` (typst 0.15.1 with mitex 0.2.7)
wrote through its own entry for each `CORPUS` formula, at base commit `83e775bba`. The metrics are ink boxes, from
#220's SVG reader (`partsOf`, `boundsOf`: curve extrema with every transform applied), measured from the formula's ink
top-left so padding and the viewBox origin don't count, and the probe's `baseline` and `glyphs`. The tolerance is
0.05 em (0.8 u at the 16 pt size the base sets): TeX's rules over the same font's MATH table and the reference's should
agree on every placement to a fraction of a point, while a part placed by another rule, or a glyph or space off by a
thin space (1/6 em), is outside it. `aligned` is left out of the corpus: where a multi-line environment puts its
baseline is a choice the two may make differently, and AC2 times and hashes it instead.

## Plants

`twins.json` maps each criterion to twin folders under `twins/`, which the implementer writes as `lines.json` laid
over the repository (as #220's twins are; `scripts/proof-runs.mjs`); the blind job writes none. Each must fail the
named test with a message naming what is listed.

| Criterion | Twin | The wrong program | Fails, naming |
|---|---|---|---|
| AC1 | `ttf-parser-kept` | deep-typeset still depends on `ttf-parser` 0.25, its lockfile listing it | the Cargo test: `crates/deep-typeset/Cargo.toml: ttf-parser` and its `Cargo.lock` |
| AC1 | `wasm-over-400kb` | the plug-in runs its tool from a folder whose WebAssembly is 961,360 bytes (`../bake/tool`) | the size test: the byte count, not under 400 KB |
| AC2 | `layout-slow` | the typesetter spins 1 ms on each formula before laying it out | the timing test: FAIL with five runs over 0.3 ms (on a reference Mac) |
| AC2 | `arch-stamped` | the tool writes `process.arch` into the SVG's metadata | the triple test: the SVG's SHA-256 in the linux/amd64 container |
| AC3 | `split-shift` | with more than one part, each part after the first is drawn 0.1 em right of where the one-part formula puts it | the outlines test (sub-paths unmatched) and the reference test (part edges off by 1.6 u); the #220 suite's union test |
| AC3 | `unknown-drawn` | an unknown command is drawn as its name in roman letters instead of refused | the refusals test: no `typeset.unknown_command` naming `\foo`, an SVG written |
| AC4 | `formula-frozen` | a live formula is laid out once, with its value at 0 s, and never again | the 120 Hz test: the radical's width takes 1 value |
| AC4 | `frame-slow` | a live formula's frame waits 10 ms before laying it out | the frame-time test: FAIL with five runs over 8.33 ms (on a reference Mac) |

At the base (`BASE-FAILURE.txt`) the AC1 tests, the AC2 timing test and the AC4 120 Hz test fail at their first
assertion of the new behavior; the AC4 frame-time test fails because the base's release seal refuses `scene3d` (its kit
ledger record isn't at its digest), and the #220 suite fails there on its own (`deep install` answers "the hub closed
the connection before it answered"), the same when run directly. The AC2 triple test and the `ac3-parity.test.ts` tests
describe what the base already does (the reference renders are its own), so they pass there; they guard the rewrite,
and the twins show they bite.

## Known limits

- Only the WebAssembly is measured: the plug-in ships no native build of deep-typeset, and the issue names none.
- "Glyph positions" across macOS and Linux are read through the SVG's bytes: equal bytes are equal positions. The
  live path in `deep-show` is not run on Linux.
- The live formula's value is read through the width of the part it sits in, not by reading the digits drawn.
- `aligned` and matrices with more than two rows are not in the parity corpus.
