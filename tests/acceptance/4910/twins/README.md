# Twin for the 4910 tests

The twin is its `lines.json` alone: one planted fault in `crates/deep-canvas-effects/src/values.rs`, and no test or
helper. `../twins.json` names it for the one criterion.

The issue's fix is #252's fixture, which is under the test paths, so the before lane lays it over the merge base too
and the tagged tests pass there. They prove the criterion only by failing at their assertion on this wrong program.

| Criterion | Twin | The planted fault | Tests that fail on it, and where |
|---|---|---|---|
| `#4910.48aa5357` | `check-ignores-storage-range` | In `seed`, the operator value check's starting range for an input, a declared `range` is dropped when the input is storage (`input.range` becomes `input.range.filter(\|_\| !matches!(input.ty, Ty::Storage(..)))`), so an f32 storage input such as the flock's `prev` (the carried state as the previous step left it) or `cur` starts at the whole f32 range whatever it declares: the check the base runs on #252's flock today | Both. The first reads `flock_grid: refused` (and `flock`, `flock_density`) where `accepted` is expected, at its `toEqual`. The second: #252's `machines.test.ts`, which builds `deep-gpu` itself, fails both its tests at `helpers.ts: withEstimates` with `operator.value` overflow, so the criterion's test reads `failed`, not `passed`, at the first `toEqual` |

This job did not run the twin; it can't, without the change. It checked that the `find` line occurs exactly once in
the base's `values.rs` (line 651) and that the crate with the `wrong` line in place passes `cargo check -p
deep-canvas-effects` in a temporary copy. If the fix bounds the flock's inputs with a guard step (max, clamp or
select) rather than a declared range, as the check's message also offers, this twin no longer fails the tests; the
issue names the declared range as its fix.
