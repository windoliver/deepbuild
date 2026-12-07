# 0080: a canvas binary's root may read the clock its replies report and run a scoped worker pool

Decision in `scripts/canvas-lint.mjs`, proposed on #4372 and approved by the owner on Dec 4. `tests/canvas-lint.test.mjs` proves it.

- **Why.** The `deep-canvas` CLI answers a merge line that includes `timing` with `timing.merge_ms` and `timing.check_ms`, and the owner set the 25 ms merge budget on `merge_ms` (ADR 0076). That needs a clock. Reaching the budget needs the merge's hashing and checks on the host's threads. The canvas lint refused both in every file of a canvas crate, and its accepted list takes neither.
- **What a binary root may do.** In a binary target's root file only, the lint lets through `std::time::Instant`, `Instant::now` and `Instant::elapsed`, and `std::thread::scope` and `std::thread::available_parallelism`. The root hands the clock to the library as a function and lends the threads through `Pool`. The library reads neither: a check's answer never depends on them, only the reply's timing does.
- **What stays refused.** Any other file of the binary, the library, a wall clock (`SystemTime`), a spawned thread, and every other thread item. A forbidden lint in the binary's root still stops that target compiling. The crate's other targets, its integration tests included, compile and are linted all the same, as a clippy run over `deep-canvas` showed.
