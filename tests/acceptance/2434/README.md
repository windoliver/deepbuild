# Acceptance tests for #2434: physics steps to the same bits on every machine for every shape

Written first, from issue #2434 (its opening paragraph, its `Runs on` line, its Scope, its six acceptance criteria and
its Proof), the four design sections it links, the issues it names (#97, #2012, #2011, #2098, #1983) and base commit
`de320cc80` ("Merge pull request #3514 …"), by a job that never saw an implementation: none existed, and no other
worktree, branch, ref or PR was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); it adds
`twins/<name>/lines.json` (Planted wrong programs, below) and nothing else here. A dispute goes to a blind redraft.

## What was read

- The issue and its body (criterion IDs computed from the body, `scripts/proof-change.mjs`'s `criterionId`).
- `docs/technical-design.md`: The physics module, Bake and golden. `docs/canvas-primitives.md`: Golden; World and
  backend `physics.world@1`; Check input: `physics.determinism`. AGENTS.md, CONTRIBUTING.md,
  `docs/adr/0001-code-carries-no-comments.md`.
- At the base: `tests/acceptance/2009/`, `2010/`, `2012/` (README, helpers.ts, tests), `1921/` and `2288/` (helpers,
  lane.json), `3258/` and `3697/` (twins); `crates/deep-physics-rapier` (Cargo.toml, build.rs, src/main.rs, lib.rs,
  bound.rs, planted.rs, runner.rs, runner/wasm.rs, runner/kit.rs), `crates/deep-canvas-physics/src` (bake.rs, doc.rs);
  `scripts/physics-build.mjs`, `physics-wasm32.mjs`, `proof-runs.mjs` (twins), `twins-lint.mjs`, `lanes-lists.mjs`,
  `repo-rules.mjs`, `studied-names.mjs`; `.cargo/config.toml`, `Cargo.toml` (profiles), `rust-toolchain.toml`;
  `vendor/gpui-pre-apple/upstream/README.md` (Carried patches); `docs/adr/`.
- The crates.io sources the lockfile resolves: glamx 0.3.1 `src/eigen3.rs`, parry3d 0.31.1
  `src/mass_properties/mass_properties.rs`, rapier3d 0.36.1 `src/dynamics/rigid_body_components.rs`.

What the base build answers, read from it before any test was written (debug `deep-physics` and its wasm32 module, built
at `de320cc80` on an Apple M5 Max, macOS 27.2, rustc 1.99.1):

- `/usr/bin/nm -u target/debug/deep-physics` lists 13 symbols of the system math library: `___sincos_stret`,
  `___sincosf_stret`, `_acosf`, `_atan2f`, `_cosf`, `_expf`, `_hypotf`, `_log2f`, `_powf`, `_sin`, `_sinf`, `_tanhf` and
  the float remainder of two f64s. There is no `_cos` and no second `_sin` for `bound.rs`: the physics crates build at
  opt-level 3 and the compiler pairs a sine and a cosine of one angle into Apple's `__sincos_stret` (f64) and
  `__sincosf_stret` (f32). Read as the functions they compute, the list holds the issue's eight and its float
  remainder, and three the issue doesn't name: `atan2f`, `hypotf` and `tanhf`.
- The float remainder's C name is a word the public text lane refuses (`scripts/studied-names.mjs`), in any file a
  change adds. No file here spells it: this README says "the float remainder", the helpers join its letters, the
  fixture of main's symbols leaves its line out and `before.json` says it was there, and the reading names it
  `float-remainder` (The import reading, below). The script and its allow file can't spell it either.
- Of 150 seeded hulls and 150 seeded turned pairs of boxes, 4 and 5 step to other bits in wasm32 than on the Mac, each
  from step 1 (the issue's fault, at its rate). The convex, compound and offset worlds here are three of those; the
  bound world, a box, matches on the base at all 481 step hashes.
- The body bound to the item at `rot: [20, 35, 10]` is built at the same four f32s on the Mac and in wasm32 at the base,
  and the system library's six sines and cosines for those angles (read through python3's `math`) equal fdlibm's (read
  through Node's) bit for bit in f64. So the first sentence of criterion 5 holds at the base by its numbers; its tests
  fail there only for want of the `start` call.
- The pile's 241 step hashes, the runtime digest and a bake of the convex world in its store are the fixtures below.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
colima start                             # once, if Docker is down
docker pull --platform linux/amd64 "$(node -p "const p=require('./scripts/lane-x86.json'); p.image+'@'+p.digest")"   # once
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/2434 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/2434/tsconfig.json
rm -rf tests/acceptance/2434/node_modules/.vite
```

What a run builds and needs (through `../2012/helpers.ts`, so `CARGO_TARGET_DIR`, `CARGO_INCREMENTAL=0` and
`CARGO_PROFILE_DEV_DEBUG=0` are honored as there):

- **`deep-physics`** for this Mac, once per file (`cargo build --locked --bin deep-physics`, the binary copied out).
- **The planted build**, once, in `ac4-import-reading.test.ts`: `cargo build --locked -p deep-physics-rapier --bin
  deep-physics --features test-f32-sin-by-method,test-bound-platform-sin-cos` into the same target folder, the binary
  copied to `<tmp>/debug/deep-physics`, then `cargo build --locked --bin deep-physics` again so `target/debug/` holds
  the checkout's own build. Only `deep-physics-rapier` and the binary are built again: no feature reaches Rapier.
- **The wasm32 leg**, `node scripts/physics-wasm32.mjs` (#2012's), which builds the module itself.
- **The Linux x86_64 leg**, `onLane('linux/amd64', …)` of `../2012/helpers.ts`: the #1983 lane's pinned image, never
  pulled, `deep-physics` built in it under emulation with caches under `target/acceptance-2012-linux/amd64/`, every run
  after the build with no network. Each test with this leg has a 3-hour timeout, every other test that runs a binary
  60 minutes.
- `/usr/bin/nm` (criteria 4 and 5). Node built-ins and vitest only.

Gates that read BLOCKED, a failed test and never a pass: a host other than the arm64 reference Mac (`referenceMac()`,
every test but the choice record); Docker unreachable or no linux/amd64 image of the pinned digest (the Linux tests,
with #2012's one ask). The fixtures are keyed to `aarch64-apple-darwin` and rustc 1.99.1.

`lane.json` says how the suite runs: alone, with four slow files. No line is needed anywhere else for the suite to run.

## Fixtures: the build before the change

Recorded once, at `de320cc80`, from the base's own debug build, by `node tests/acceptance/2434/fixtures/record.mjs`
(after `cargo build --locked --bin deep-physics` there). The script refuses any other commit: after the change the
checkout holds no build of the base, so these are never recorded again.

| File | What it holds | Call that made it |
|---|---|---|
| `fixtures/before.json` `pile` | #2012's pile document and its 241 step hashes | `golden` of that document, 240 steps |
| `fixtures/before.json` `runtime_digest` | the base's runtime digest | `runtime` |
| `fixtures/before.json` `convex` | the convex world's document, 120 steps, and its bake key | `bake` with `store` |
| `fixtures/store/<key>.json` | that bake, as the base wrote it into its store | the same `bake` |
| `fixtures/main-undefined-symbols.txt` | main's build's undefined symbols, less the float remainder's line | `/usr/bin/nm -u target/debug/deep-physics` |
| `fixtures/before.json` `main_imports_float_remainder` | whether that line was there: the test puts it back in the copy it hands the script | the same |

The tests compare each fixture's document with the helper's (`pileAndFlyer()`, `convexWorld()`), so a fixture of
another world fails.

## The surface under test

The issue names no call for the decomposition, for a body's starting quaternion bits or for the import reading's
flags. **Every call, reply field, flag, file, feature, planted name and row format below that the issue, the design or
the base doesn't give is this job's invention**, the smallest the criteria need, on #2012's surface (`golden`,
`golden_verify` with `shift`, `bake` with `store` and `read`, `runtime`, `node scripts/physics-wasm32.mjs`, the lane's
container), which stays as its README defines it. The three targets answer the same calls: natively through `ask`, in
wasm32 through `node scripts/physics-wasm32.mjs`, on Linux x86_64 through `onLane`.

### `deep-physics`: two calls (invented)

| Call | Reply |
|---|---|
| `{"call": "decompose", "matrices": [[xx, yy, zz, xy, xz, yz], …]}` | `{"ok": true, "decompositions": [{"moments": [3 × Bits], "frame": [9 × Bits]}, …]}`, one per matrix, in order |
| `{"call": "start", "scene"?: Scene, "world": World \| world ID, "read": [body ID]}` | `{"ok": true, "rot": {<body ID>: [4 × Bits]}}` |

`Bits` is one f32 as the 8 lowercase hex digits of its bits.

- **`decompose`** runs the build's own decomposition, the one that gives a body its principal moments and frame, on
  each matrix: with a carried glamx, the `symmetric_eigen` parry3d's `MassProperties::with_inertia_matrix` calls; with
  the backend's own, the function whose result it hands to Rapier. Each matrix is the symmetric
  `[[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]]`, each entry an integer under 2^24 in size, taken as the f32 of that
  value, so every target is handed the same bits. `moments[j]` is principal moment j and `frame[3j]`, `frame[3j + 1]`,
  `frame[3j + 2]` the x, y and z of its unit axis (the frame's column j), as the decomposition returns them, before
  Rapier turns the frame into a rotation. No order of the moments is tested.
- **`start`** answers each read body's rotation as the world is built, before any step: the quaternion x, y, z, w of
  the state step hash 0 covers, which `bake`'s `bodies.<ID>[0].rot` reads as numbers. `scene` and `world` are #1921's.

### The import reading: `node scripts/physics-build.mjs [--undefined <file>] [--allow <file>] [<cargo argument> …]`

The script keeps what it judges today (#2010's README) and gains one reading. The two flags, the allow file, the row
and line formats and the naming rule are invented.

- **What it reads.** The undefined symbols of the host's debug `deep-physics`: `<target>/debug/deep-physics`, where
  `<target>` is `CARGO_TARGET_DIR` when set (as `scripts/physics-wasm32.mjs` reads it), else `<checkout>/target`. It
  never builds. With no binary there it prints no `PASS` line and exits non-zero (a `BLOCKED physics-build: …` line
  naming the path): nothing unread passes.
- **`--undefined <file>`** judges the symbols in a text file in the binary's place: one per line, as `/usr/bin/nm -u`
  prints a Mach-O binary's (`_acosf`). No binary need exist. Neither flag reaches cargo.
- **How an import is named.** By the C function: the symbol without Mach-O's leading underscore. Three symbols are
  named apart: Apple's paired `__sincos_stret` as both `cos` and `sin`, `__sincosf_stret` as both `cosf` and `sinf`,
  and the float remainder of two f64s (C's `f` and `mod` run together) as `float-remainder`, in rows and on lines.
- **Never imported**, row or no row: the trigonometric, exponential, logarithm and power functions `acos`, `asin`,
  `atan`, `atan2`, `cos`, `sin`, `tan`, `exp`, `exp2`, `expm1`, `log`, `log10`, `log1p`, `log2` and `pow`, each as
  written and with the f32 suffix `f`. The issue's eight are among them. Each one imported prints `FAIL <function>:
  <why>`.
- **Imported only by a row**: every other function of the math library this suite knows, `acosh`, `asinh`, `atanh`,
  `cosh`, `sinh`, `tanh`, `cbrt`, `hypot`, `remainder`, `remquo`, `erf`, `erfc`, `lgamma` and `tgamma`, each as
  written and with `f`, and the float remainder of two f64s (`float-remainder`) and of two f32s (its C name, which
  ends in `f`). One imported with no row prints `FAIL <function>: <why>`. The script may hold more names.
- **The allow rows**: `scripts/physics-imports.json`, a JSON array of `{"function": <name, as above>, "why": <text,
  not empty>}`. `--allow <file>` reads another file of that form in its place. A row for a function the binary doesn't
  import prints `FAIL <function>: <why>`, the why holding the word `stale`.
- **Lines and exit.** The reading's `FAIL` lines come in ascending order of the function's name, so main's build names
  `acosf` first; any `FAIL` exits 1 with no `PASS` line. With none, the script prints its `PASS` line and exits 0.

### The choice record (invented form)

The Scope leaves one choice of two and says it is recorded with its reason. The test reads which was made from
`.cargo/config.toml`: glamx is carried when `[patch.crates-io]` holds `glamx = { path = "<folder>" … }`.

- Either way, exactly one page of `docs/adr/` has a `Status:` line naming `#2434`. It holds the words `carried patch`
  when glamx is carried and `pinned operations` when it isn't, and a `## Why` heading with text under it.
- When glamx is carried, the carried-patch table (`vendor/gpui-pre-apple/upstream/README.md`, `## Carried patches`)
  has one row whose Issue is `#2434`: its Files name a path under `<folder>/`, its Test names
  `tests/acceptance/2434/ac1-decomposition.test.ts` and `#2434.69aba75f` (a test of criterion 1), and its Removal
  names glamx and a release (a version number or the word `release`). When it isn't, the table has no `#2434` row.

## Planted wrong programs

Six are the issue's; the pile's is this job's, since criterion 3 holds at the base by its nature and its test passes
there. How each is carried, and why:

| Wrong program | Criterion | Carried by | What the tagged test shows |
|---|---|---|---|
| The build before the change: the decomposition's three calls made by the f32's own methods, as glamx 0.3.1's `eigen3.rs` lines 101 to 106 | 1, 2 | twin `twins/old-decomposition/lines.json`, the implementer's lines (in a carried glamx, or in the backend's own decomposition) | criterion 1's wasm32 test fails with "N of 1000 cases differ between on the Mac and in wasm32; the first is case i, matrix …"; criterion 2's wasm32 test fails with a report of the four worlds, each "first differs at step k, body b, field …" or "still matched" |
| A box built with a principal moment one f32 ulp above the build before's | 3 | twin `twins/box-moment-one-ulp-up/lines.json`, the implementer's lines, wherever the work reaches a single box's mass properties | the pile test fails with "step k hashes … here and … before the change", the first step |
| main's build | 4 | the fixture `fixtures/main-undefined-symbols.txt`, given with `--undefined` | exit 1, the first `FAIL` line `acosf`, a `FAIL` line for each of the eight |
| A backend that calls `f32::sin` by method | 4 | cargo feature `test-f32-sin-by-method` of `deep-physics-rapier`, built by the suite | the planted binary imports `sinf`; the reading on it exits 1 with `FAIL sinf: …` |
| An allow row for a function the binary no longer imports | 4 | the test's own `--allow` file: the checkout's rows and `{"function": "acosf", …}` | exit 1, `FAIL acosf: …` with the word `stale` |
| A `bound.rs` that calls the platform's `sin_cos` | 5 | cargo feature `test-bound-platform-sin-cos` of `deep-physics-rapier`, built by the suite | the planted binary imports `sin`; the reading on it exits 1 with `FAIL sin: …` |
| A bake key that leaves the runtime digest out | 6 | `deep-physics --planted key_omits_runtime_digest` | its bake of the convex world answers `reused: true` under the key from before the change; the judge that passes the real program names "world convex: the bake made before the change is returned" |

- **The two features** change nothing unless named and are off by default. With `test-f32-sin-by-method` a backend
  function that a run reaches calls `f32::sin` by method on a value the compiler can't fold, so the binary imports
  `sinf`. With `test-bound-platform-sin-cos` `bound.rs` turns degrees into a quaternion with `f64::sin_cos`, as the
  base's line does, so the binary imports `sin` and `cos` (as `__sincos_stret` on this Mac). The suite builds both in
  one binary, since a plant that calls the system library can't sit in the binary criterion 4 reads as clean and each
  further build of the crate costs minutes at this machine's load; the two import different symbols, so each `FAIL`
  line has one cause.
- **`key_omits_runtime_digest`** joins the `PLANTED` names: the bake key is computed without the runtime digest and is
  otherwise the key. It imports nothing, so it lives in the shipped binary as #2010's `key_omits_frame_rate` does.
- **The twins** are laid by the proof lanes over the change (`scripts/proof-runs.mjs`, `twinOverlay`); `twins.json`
  names them. A test sees a twin only as its own failure, so each message above is the test's own. The lanes lay a twin
  only for a test that didn't fail on the merge base at an assertion: `box-moment-one-ulp-up` is needed, and
  `old-decomposition` is the planted build the issue's Proof asks for beside the three targets' bits.
- **Criterion 5's two quaternion tests** have no wrong program here but the base, which lacks the call. The issue's
  own plant can't fail them: for these three angles the system library's sines and cosines are fdlibm's, bit for bit,
  which is why the criterion sends that plant to the import reading. A `bound.rs` that gave another quaternion on one
  target would fail them, naming both targets' bits.

## Criteria to tests

Each test's name starts with its criterion's ID.

| ID | File (tests) | What it holds |
|---|---|---|
| 1 `#2434.69aba75f` | `ac1-decomposition.test.ts` (3) | 1,000 matrices from a seeded generator (seed 2434; diagonal terms in [2^23, 2^24), off-diagonal terms in [−2^20, 2^20) and never 0; all integers under 2^24) are decomposed on this Mac: 1,000 answers of three moments and nine frame entries, each rebuilding its matrix within 168 (one part in 100,000 of 2^24; a port of glamx 0.3.1 in f32 is within 14) on axes orthonormal within 1e-4. In wasm32 (test 1) and on Linux x86_64 (test 2) the same call returns the same 12 f32 bits for every case; a difference names the count and the first case. Test 3: the choice record. Fails: a decomposition that differs on a target in any case, a call that answers something other than a decomposition, a choice left unrecorded or recorded as the other, a carried patch without its row |
| 2 `#2434.bb5f4280` | `ac2-four-goldens.test.ts` (2) | The four worlds' goldens, 480 steps, recorded on this Mac to verify on both targets. In wasm32 (test 1) and on Linux x86_64 (test 2, after the wasm32 leg) each replay names its target, reads `machines: different`, PASS under the golden's key and digest with all 481 step hashes the golden's, and each replay shifted one ulp of its body's `pos.x` at step 240 differs first at step 240. The failure is a report over the four worlds: "first differs at step k, body b, field: value on the Mac and on the leg" (from a bake read on both) or "still matched" |
| 3 `#2434.c394e05c` | `ac3-pile-hashes.test.ts` (1) | The fixture's document is `pileAndFlyer()`; the pile's golden recorded on this Mac holds the fixture's 241 step hashes; the same judge names step 120 for a replay shifted one ulp at step 120. **Passes at the base**, as the criterion does; its wrong program is the twin |
| 4 `#2434.c298fc2a` | `ac4-import-reading.test.ts` (4) | Test 1: the script passes the checkout's build; by this suite's own `nm -u`, that binary imports none of the eight nor any never-imported function, each other math function it imports has a row with a why, no row is stale, no row names a never-imported function; with `CARGO_TARGET_DIR` at an empty folder the script doesn't pass. Test 2: main's symbols. Test 3: the stale row; and, when the binary imports a float remainder, the reading without that row fails, naming it. Test 4: the `f32::sin` plant |
| 5 `#2434.655db6b0` | `ac5-bound-quaternion.test.ts` (2), `ac4-import-reading.test.ts` (1) | The bound world's body, its item at `rot: [20, 35, 10]`: `start` on this Mac answers four f32 bits that are the bits of `bake`'s `bodies.box[0].rot` and lie within 1e-6 of the quaternion of R = Rz·Ry·Rx for those degrees; in wasm32 (test 1) and on Linux x86_64 (test 2) `start` answers the same bits. In `ac4`: the `bound.rs` plant is caught by the reading, naming `sin` |
| 6 `#2434.260631ce` | `ac6-runtime-digest-key.test.ts` (1) | A copy of the fixture store, which holds the convex world's bake from before the change: a bake of that document and those steps on this build answers `reused: false` under another key, and `runtime` another digest. The planted key answers `reused: true` under the old key, so the digest alone moved it, and the judge names the world |

Test count: 3 + 2 + 1 + 5 + 2 + 1 = 14.

`BASE-FAILURE.txt` is the suite's native run at the base: 13 tests fail at an assertion, none reaches a container, and
the pile's test passes.

## Readings where the issue leaves a choice

- **"The eight functions named above"**: `acosf`, `cos`, `cosf`, `expf`, `log2f`, `powf`, `sin`, `sinf`. At this base
  `cos` and the f64 `sin` of `bound.rs` reach the binary only as `__sincos_stret`, so a reading that named raw symbols
  could name neither `cos` nor, for the `bound.rs` plant, `sin`, and would name `__sincos_stret` before `acosf`. The
  paired entries are therefore named as the two functions each computes, and the lines are ordered by name.
- **"No trigonometric, exponential, logarithm or power function"**: the closed list above. `atan2f`, which the base
  imports and the issue doesn't name, is trigonometric and must go. `hypotf` and `tanhf`, which the base also imports,
  are in none of the four families as the issue words them; they fall under "allowed by a row that says why", as the
  float remainder does, so no import of the math library is silent. Whether a row for them can say why is the
  implementer's to answer or the owner's to rule.
- **"The float remainder stays allowed by a row"**: the row `{"function": "float-remainder", …}` today. The test
  doesn't demand the import; it demands a row for every remainder the binary imports and shows the reading fails
  without it.
- **"The decomposition … returns the same bits"**: the build's own function, called through `decompose`; the judge
  also rebuilds each matrix, so a call that echoed constants fails. The matrices are positive definite, as a body's is.
- **"A golden of each of the four worlds"**: documents in `helpers.ts`, every length a multiple of 1/64 m and every
  turn in whole degrees. The hull's eight points and the two turned poses were chosen, among seeded candidates, as ones
  the base steps to other bits in wasm32, so the base's run of criterion 2 is the report the criterion describes.
- **"Starts at the same quaternion bits"**: the f32 state the body is built in, the one step hash 0 covers.
- **"Matches on Linux x86_64"**: the Linux test of criterion 2 runs the wasm32 leg first, the cheaper leg, so at the
  base it fails before any container starts; criteria 1 and 5 fail there at the native call.
- **"Its key differs because the runtime digest moved"**: both moved, and the key with the digest left out is the old
  key.
- **"The choice is recorded with its reason"**: an ADR, where AGENTS.md sends a decision.

## Not run, and not tested

- **No container leg was run**: neither at the base nor otherwise. The three Linux x86_64 tests were run at the base
  only as far as their first failing assertion, which comes before `onLane`.
- **Nothing was run against an implementation**: none exists. A throwaway port of glamx 0.3.1's decomposition to f32
  arithmetic in JavaScript, kept outside the checkout and deleted, set the two tolerances of criterion 1. The planted
  build, the two twins, the `--undefined` and `--allow` flags and `key_omits_runtime_digest` have no base to run on.
- **The count of 32** is the issue's probe's, on its own matrices; these 1,000 are another seeded set, and the test
  reports its own count for the twin.
- Not tested, because no criterion reaches it: the `physics.determinism` check kind; `golden_cross`; a real browser; the
  canvas lint's scope; 2D worlds; the import reading of a Linux binary; the reading's own choice of tool off a Mac.
