# #4131: what ran, where, and what it showed

## Criterion 3 closed, 2026-12-05

After main e3b22bcd1 was merged in, `node scripts/canvas-lint.mjs` fell from main's 39 lines to three, all in
deep-canvas-physics: two `usize::MAX` sentinels in `breakable.rs` `groups` and an `f64::sqrt` in `doc/cone.rs`
`quat_target`. `groups` now marks an unseen root with `None`, and `quat_target` normalises through `ops::sqrt`
(pinned libm, correctly rounded like `f64::sqrt`, so bit-identical). Runs on 8bf26354a in a GitHub clone, no timed
test, load 11.7 at the start, `pmset -g therm` no thermal warning:

| Run | Result |
|---|---|
| `node scripts/canvas-lint.mjs` | exit 0, PASS line, 17 findings accepted |
| `tests/acceptance/4131/`, the whole blind suite with a release deep-show | 8 of 8 pass, `ac3-lint` among them |
| `132/ac2`, `ac3`, `ac6`, `ac7`, `ac8`, `ac9` (break groups, cone, pose) | 9 of 9 pass |
| `cargo test -p deep-canvas-physics -p deep-text -p deep-canvas-marks` (worktree) | all pass, 202 physics unit tests among them |

A fresh Claude review of the whole diff found no bug; its two notes, that the plants now reach only the scheduler's
`text.shape` and the drawn marks rather than every shaping on the hub thread, narrow the planted wrong programs
without letting them pass, so they stay as they are.

## After the review fix, 2026-12-05

A fresh Claude reviewer traced each value from its writer to its readers. It found that the scope rode in the
scheduler's module-plant slot, so under `run_per_document` every module saw a plant (`inert.rs` stopped keeping
whole frames) and a module plant in the same scenario dropped the scope. `schedule::Planted` now has its own
`scope`, which the view answers through `scope()`. Runs on 061ec5615 in the same clone, no timed test:

| Run | Load (1 min) | Result |
|---|---|---|
| `cargo check` of the eight touched crates with tests | 7 | exit 0 |
| `cargo test -p deep-canvas --lib` | 11 | 405 passed |
| deep-show `a_replaced_draw_list_is_the_list_a_whole_build_gives` (`forgets_changes`) | 11 | passed |
| `4131/ac1-statics`, `ac2-cache-per-document` (release), `ac2-vertical-shapers` | under 20 | PASS 2, 2, 3 |
| `856/ac4` | under 20 | PASS 4 of 4 |
| twin `scope-not-carried` (now `let _ = scope; spec`), release | under 20 | FAIL 1 of 2 at "the planted cache per document fails the shared-label check" |
| twin `scope-without-plant`, release | under 20 | FAIL 2 of 2 |
| `node scripts/canvas-lint.mjs` | 15 | exit 2 with the same 39 lines as main af1cb047c |

## Final runs on the merged tree, 2026-12-05

One Mac (Apple silicon, rustc 1.99.1), a fresh GitHub clone with `refs/player/*` fetched. `pmset -g therm` recorded
no thermal or performance warning. Main is unmodified `origin/main` af1cb047c. Change is this branch at 94d790ecd
(main af1cb047c merged in). One file at a time: `npx vitest run --root tests/acceptance/<n> --no-file-parallelism <file>`.

| Run | Tree | Load (1 min) | Result |
|---|---|---|---|
| `4131/ac1-statics` | change | 71 | PASS 2 of 2 |
| `4131/ac2-vertical-shapers` | change | 60 | PASS 3 of 3 |
| `4131/ac2-cache-per-document` (release deep-show) | change | 71 | PASS 2 of 2 |
| `4131/ac2-cache-per-document` (release deep-show) | main | 71 | PASS 2 of 2: the seal refusal below is gone on main |
| `4131/ac3-lint` | change | 72 | FAIL: the lint exits 2 on main's own findings, see below |
| `node scripts/canvas-lint.mjs` | main | 29 | exit 2, 39 FAIL/BLOCKED lines |
| `node scripts/canvas-lint.mjs` | change | 23 | exit 2, the same 39 lines, none in a file this change touches |
| twin `accepted-keeps-entries`, `ac3-lint` | change + twin | 16 | FAIL, adding exactly `accepts 1 of "a static item" in crates/deep-text/src/vertical.rs` and `accepts 2 … in crates/deep-text/src/cache.rs` |
| twin `vertical-plant-not-carried`, `ac2-vertical-shapers` | change + twin | 15 | FAIL 3 of 3 |
| twin `scope-not-carried`, `ac2-cache-per-document` (release) | change + twin | 111 | FAIL 1 of 2: "the planted cache per document fails the shared-label check: expected 0 to be greater than 0" |
| twin `scope-without-plant`, `ac2-cache-per-document` (release) | change + twin | 48 | FAIL 2 of 2: the planted line above, and "the label's runs with no plant: expected [ …(2) ] to deeply equal []" |
| hand run, debug deep-show | change | 17 | plant fails with the two lines quoted in the table further down; no plant: no failure |
| hand run, debug deep-show | change + `scope-without-plant` | 15 | plant: no failure; no plant: "the cache holds 2 runs …" |
| hand run, debug deep-show | change + `scope-not-carried` | 31 | plant: no failure; no plant: no failure |
| `tests/acceptance/856` | change | 15 | 11 of 12 pass. AC3's 4 ms UI-thread frame CPU fails (worst frames 17.2 to 19.3 ms) |
| `856/ac3` | main, then change | 13, 11 | both FAIL the same way: main 14.8 to 20.1 ms, change 18.2 to 19.8 ms. Main's, not this change's |
| `tests/acceptance/1215` | change | 15 | 7 of 8 pass, the three planted shapers' files among them. AC8 INCONCLUSIVE: no taste call is recorded, as on main |
| `1215/ac8` pictures | main, change, change again | 11, 17 | byte-identical: title-card `7d81218f…`, mixed-column `330c1995…`, punctuation `621284f0…` (SHA-256) |

The three pictures are in this folder. They are the same bytes on main and on the change, so the change draws
nothing differently.

The twins `scope-without-plant` and `accepted-keeps-entries` copy a whole file. After main was merged in they were
laid again over the merged `crates/deep-show/src/hub.rs` and `lint/canvas/accepted.json`, with the same one planted
edit each as before.

`node scripts/canvas-lint.mjs` exits 2 on main itself: `deep-canvas-physics` navigation and `deep-canvas-scene3d`
(`hdr.rs`, `atmosphere.rs`, `bake.rs`, `emission.rs`, `examples/rig_duck.rs`) use disallowed math and types,
`deep-canvas-scene3d` compiles #3527's acceptance files as target roots, `lint/canvas/crates.json` lists four crates
nothing in scope depends on and two copies of `syn`, and two `approx_constant` findings in `atmosphere.rs` are
BLOCKED. #4856 (open PR 4860) and #4843 track these. Criterion 3 stays open until main's lint is green.

## Earlier runs, 2026-12-04, on the tree before main was merged in

Runs of 2026-12-04 on one Mac (Apple silicon, rustc 1.99.1, load 50 to 360 throughout), in a fresh GitHub clone
with `refs/player/*` fetched. Base is `origin/main` 9ed09eace (the blind job's first base, 16ebe63b5, for the lint
and vertical files). Change is this branch's tree. One file at a time:
`npx vitest run --root tests/acceptance/<n> --no-file-parallelism <file>`.

## The blind suite, `tests/acceptance/4131/`

| Test | Base | Change | Wrong program it fails on |
|---|---|---|---|
| AC1 accepted.json lists neither file | FAIL: both listed (`BASE-FAILURE.txt`) | PASS | the base |
| AC1 the lint names no static in either file | FAIL: `cache.rs:350:1`, `cache.rs:351:5`, `vertical.rs:90:1` (`BASE-FAILURE.txt`) | PASS | the base |
| AC2 planted `vertical_laid_horizontal` | PASS (a guard, not failing first) | PASS | twin `vertical-plant-not-carried`: "the planted vertical_laid_horizontal passes the origin check it must fail" |
| AC2 planted `never_turns` | PASS (guard) | PASS | same twin: "the planted never_turns passes the orientation check it must fail" |
| AC2 planted `skips_vert` | PASS (guard) | PASS | same twin: "planted skips_vert: a failure names \"，\" … expected false to be true" |
| AC2 `deep-show run --planted run_per_document` fails #856's check | BLOCKED | BLOCKED | not judged by the suite; see below |
| AC2 `deep-show run` with no plant passes #856's check | BLOCKED | BLOCKED | not judged by the suite; see below |
| AC3 `node scripts/canvas-lint.mjs` exits 0 with its PASS line | PASS (guard: the base's list matches its statics) | PASS | twin `accepted-keeps-entries`: `FAIL canvas-lint: lint/canvas/accepted.json accepts 1 of "a static item" in crates/deep-text/src/vertical.rs, which is not what the scan finds there`, and the same for 2 in `cache.rs` |

## Why the two deep-show tests are BLOCKED

A release `deep-show run` refuses every scenario on `origin/main` itself, plant and honest alike:

```
{"ok":false,"code":"seal_refused","reason":"kit_failed","modules":["graph","scene3d"],"operators":[],"arrays":[],
 "what":"graph, scene3d hasn't passed the canvas conformance kit at its digest","interface":"graph@1",
 "implementations":["graph","scene3d"]}
```

`crates/deep-show/kit-ledger.json` on main is stale for those two modules. `node scripts/canvas-kit.mjs` on
9ed09eace (1 h 50 min) does not clear it: it rewrites graph's digest and then reports

```
scene3d: FAIL {"code":"failed_case","module":"scene3d","part":"schedule","case":"schedule:scene3d"}
canvas kit: FAIL over core, building, cells, data, effects, export, graph, input, logic, look, loop, marks2d,
media, motion, net, physics, popup, record, sandbox, scene3d, sheet, text, vector (seed 138)
```

So no ledger this change could build with lets a release deep-show run, and the change is not the cause: the
refusal names the same two modules on the base and on the change, and this change alters no module's digest.

## The same scenario through the debug binary, by hand

The dev profile does not seal, so the blind file's scenario (two boards showing one label, then `shaped_runs`)
ran through `target/debug/deep-show run`, with #856's own `shareFailures`. This is a hand run, not the suite.

| Tree | `--planted run_per_document` | no plant |
|---|---|---|
| base 9ed09eace | fails: "the cache holds 2 runs of \"Ready to ship, all checks passed\" for two documents showing it (run 1 shaped 1 time(s), drawn by …01 and …02; run 2 shaped 1 time(s), drawn by no document)" and "the label was shaped 2 times for two documents (…)" | no failure |
| change | the same two lines, byte for byte | no failure |
| twin `scope-not-carried` (the operator drops the scope) | no failure: the plant passes the check it must fail | no failure |
| twin `scope-without-plant` (the hub scopes the honest run) | no failure | fails: "the cache holds 2 runs of … for two documents showing it" |

## #856's and #1215's own suites on the change

- `tests/acceptance/1215`: 7 of 8 pass, the three planted shapers' files among them (`ac1-origins`,
  `ac2-orientation`, `ac3-vert`). `ac8-taste` is INCONCLUSIVE as it is on main: no `TASTE.json` is recorded.
- `tests/acceptance/856`: 7 of 12 pass (deep-text's). The 5 that drive a release deep-show stop at the refusal
  above, each at `deep-show run … exits 0`; none reaches a check on text. They were not run again on the base,
  where the same refusal was already read.
- `node scripts/canvas-lint.mjs`: exits 0, 21 crates in scope, 29 findings accepted.

## Not run

The proof lanes (guard, before, trace), `scripts/affected.mjs` beyond `--list`, and the full preflight.
