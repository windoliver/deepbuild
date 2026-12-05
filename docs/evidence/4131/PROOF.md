# #4131: what ran, where, and what it showed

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
