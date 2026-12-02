# Unit test and mutant at the trial merge e830e6ee6

Run u3488n on the Spark, 2026-12-01 13:37–14:23Z, in one build grant, at e830e6ee6 (head cfbb0d377 merged with origin/main 587836859): `cargo test --locked -j 1 -p deep-replica --bin deep-live -- tests::`.
- `unit-test.txt`: 1 passed.
- `mutant.diff` and `mutant-test.txt`: `ready()` mutated to `if app.is_some() && appkit != app` (the independent review's mutant). The test FAILED at `live.rs:72`, the assertion added in cfbb0d377 (AppKit reports a focus, the app has none). `live.rs` was restored and checked clean.
- `status.txt`: the run's timeline. The earlier run u3488m is INCONCLUSIVE: my 3000 s bound on its test step ended the cold build before any test ran. It was stopped before the mutant step and its target was kept for u3488n.
