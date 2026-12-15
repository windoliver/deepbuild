# Acceptance tests for #4457: clean release builds at least 15% faster after the dependency purge

Written blind from issue #4457, its design link (`node scripts/design-section.mjs --issue 4457`: Numbers version 0 has
to hold) and the base commit `8e14a71eb`. The implementing agent doesn't edit these files; a dispute goes to a blind
redraft of this job.

Run: `node scripts/throttle.mjs test --wait 20 -- node --test tests/acceptance/4457/`

## The two sides

- Merge base: `64dbbd524`, the merge base of PR #4751 (#4454, `image@0.25` out of every crate), the last PR that cut a
  dependency for #4370 and its follow-ups. #4459 (#4370, #4455, the second codec copies #4456 names) landed before it;
  #4456 closed with no PR.
- Head: the commit HEAD names when the suite runs. Uncommitted edits are not measured.

Each side is a `git archive` export. The web player's six files its `crates/deep-player/web/dist/sets.json` names, which
live on `refs/player/<set>` and not in the tree, are laid from the named commits and checked against their sha256, so
`deep-show`'s `build.rs` reads them and runs no git; then `cargo fetch --locked` runs once. Both steps are untimed. Each timed run is
`cargo build --release --locked -p deep-app -p deep-show` in a new empty `CARGO_TARGET_DIR`, with `RUSTC_WRAPPER` empty
so no compile cache reaches it, timed by `scripts/benchmark.mjs`'s `measureOnce`. Five rounds, one build a side each,
the side that goes first swapping every round, the head first in round one.

## Judgement

- PASS when the head's p50 of five is at least 15% under the merge base's p50 of five; FAIL otherwise.
- INCONCLUSIVE (a skip that says so, never a pass) when the Mac is off `judgeMachine`'s reference list, power, Low
  Power Mode or thermal state before or after the runs, or when any run started with a core or more busy elsewhere,
  read over the 10 s before it. "Quiet" in the issue's "Runs on" line is read as that.
- Each run records its time, its CPU time, the one-minute load at its start and end, the busy cores before it and
  the cores others used during it. The test prints them all, both fingerprints and the verdict as one JSON diagnostic.

`judge.test.mjs` is the planted twin: planted readings of a head no faster, 14% faster, fast only in two outliers,
loaded, off the reference list, or with four runs a side must not pass; a head 16% faster must.
