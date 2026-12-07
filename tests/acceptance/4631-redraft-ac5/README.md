# #4631 acceptance test, blind redraft of AC5: the shipped coefficients seal with a fixed part for each measured pass

Written blind at base commit `49e780c6e` (#4818 on main), from issue #4631, its design section "The cost model" in
`docs/canvas-primitives.md`, `AGENTS.md` and the base source. The drafting job did not read the first draft's test
(`tests/acceptance/4631/`), `tests/acceptance/4818/` or any other folder for #4631, and saw no other branch. Nothing
here edits or deletes `tests/acceptance/4631/`; a person approves the swap.

## The criterion

"The shipped coefficients seal with a fixed part for each of the 7 passes the bench measures, written by it on a
reference Mac" (`#4631.25acbbc1`), with its planted twin: the shipped file with one measured pass's fixed part removed
fails the test. The criterion's last clause, the table of both parts on the issue, is a post on the issue and is not
tested here.

The 7 passes the bench measures are the ones `benchmarks/canvas.mjs costs` times and writes `ns_per_pass` for:
`scene3d.geometry` and `scene3d.output` (`PASS_BYTES`) and `effects.grid`, `effects.shadow`, `effects.particles`,
`effects.outline` and `effects.glow` (`EFFECT_BYTES`); `scene3d.shadow` and `scene3d.object_id` keep declared terms
(`DECLARED_ONLY`). A fixed part is a positive `ns_per_pass`: the bench's fit writes 0 when nothing is left at the small
size. Written by it on a reference Mac is the file's fingerprint, whose model, chip and memory are one of
`scripts/benchmark.mjs`'s `references` (the bench refuses `--write` off them), and its build profile `release`.

## Why a redraft

The first draft's twin removed a measured pass's `ns_per_pass`, set its `ns_per_px` to the floor and expected the seal
to refuse the file as a pass priced at nothing. At this base #4818 gave every measured pass traffic terms
(`rw_bytes_per_px`, `us_per_mb`, `step_mb`, `us_per_mb_above`), and the design says a pass is priced at nothing only
with a time a pixel at the floor, no other GPU term and no `ns_per_pass`; `Terms::priced_at_nothing` counts `us_per_mb`
and `us_per_mb_above` as GPU terms. A measured pass that loses its fixed part is still priced by its traffic, so the
seal rightly accepts it. The criterion asks two things of the shipped file, that it seals and that each measured pass
has its fixed part, and this draft tests both: the twin fails on the second, naming the pass, not on the seal.

## What was read

- Issue #4631: its body, Scope, the five criteria and Proof.
- `docs/canvas-primitives.md`, "The cost model" (Per-pixel terms, Traffic).
- `AGENTS.md` (Proof), `tests/acceptance/855-redraft-4631/README.md`, other suites' `lane.json`, `twins.json` and
  `twins/*/lines.json`, and `scripts/proof-runs.mjs` (`twinOverlay`) and `scripts/proof-change.mjs` (`criterionId`)
  for their shapes.
- At the base: `crates/deep-canvas/costs.json`, `crates/deep-canvas/src/cost.rs` (`Terms`, `priced_at_nothing`,
  `FLOOR_NS_PER_PX`), `crates/deep-canvas/src/registry/priced.rs` (the seal's `pass_priced_at_nothing`),
  `crates/deep-show/src/main.rs` (`start_args`, the startup that replies `seal_refused`), `crates/deep-show/src/frames.rs`
  (the registry reply's `costs`), `benchmarks/canvas.mjs` (`costs`), `benchmarks/pass-fit.mjs` (`fitPass`),
  `scripts/benchmark.mjs` (`references`), `scripts/lease` and `scripts/throttle.mjs`.

## Tests

`fixed-parts.test.ts`:

- the shipped costs.json, written by a release build on a reference Mac, gives each of the 7 passes the bench measures
  an ns_per_pass: reads the committed file alone
- deep-show run --costs with the shipped costs.json seals, and its registry prices each of the 7 measured passes with
  its fixed part: builds `deep-show` with `sh scripts/lease cargo build --locked --bin deep-show`, starts it with a temp
  `HOME` and `--costs crates/deep-canvas/costs.json`, sends one `{"call": "registry"}`, and expects `ok: true` and each
  measured pass's sealed `ns_per_pass` positive and equal to the file's

## The planted twin

`twins/drops-a-measured-fixed-part/lines.json` (`twins.json`, `#4631.25acbbc1`) removes `scene3d.geometry`'s
`"ns_per_pass": 116281` from `crates/deep-canvas/costs.json`. Both tests fail on it at their assertion, naming
`scene3d.geometry has no fixed part`.

## How it runs

Alone (`lane.json`, reason binary). From the checkout root:

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 --turns 0 -- npx vitest run tests/acceptance/4631-redraft-ac5 --testTimeout=600000
```

The base and twin runs are in `BASE-RUN.txt`: both tests pass at the base, and both fail on the twin at their
assertion, naming `scene3d.geometry has no fixed part`, while the seal accepts the twinned file.
