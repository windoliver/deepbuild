# deep-threads

## What it is for

The hosts' thread count and pool for #4393. `cap()` reads `DEEP_THREADS=<n>`, the most cores a run may keep busy, and `Threads::from_env()` is a `deep_canvas::schedule::Pool` on scoped threads that never runs more than that many at once. Canvas stages that run on it return their results in index order, so their output is the same bytes at any thread count. The suites' wrong pools are reachable only here, by `DEEP_THREADS_PLANT`, and only in a build with the `env-plants` feature (#5297), so a shipped binary never reads the variable: `completion_order_sum`, a pool whose ordered results come back in the order workers finished them; `ignores_core_cap`, a cap of every core whatever `DEEP_THREADS` says.

## Where new code goes

- Reading the thread count and the plants, and the pool itself, go in `src/lib.rs`. What runs on a pool, and the order its results are joined in, goes in the canvas crate that owns the stage (`deep_canvas::schedule::ordered` for a list of results).

## What it may import

`deep-canvas` through its public entry, for the `Pool` trait. It reads the environment and spawns threads, which is why it is not a `deep-canvas*` crate: the canvas lint keeps both out of checked code.

## Deviations

None.
