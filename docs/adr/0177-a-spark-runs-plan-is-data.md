# 0177: A Spark run's plan is data, and one runner reads it

Decisions in `scripts/spark-run.mjs` and `scripts/spark-run/`, from #6405.

- **A plan holds no shell.** A step is a list of words that starts with `cargo`, `npm` or `node`, and `check` refuses what those three could be made to run beside the checkout's own files: `node -e`, a cargo `--config`, a path outside the checkout. What a reader has to read before a GO is then the plan. A plan that could carry shell would need the reading this runner is there to save.
- **There is no key for environment variables.** One plan key that sets them could turn off a grant or plant a fault in a script, and nothing in the RESULT would show it.
- **A step never reads a bare exit code.** A test counts its passed, failed and skipped tests from its own output. A failure is `FAIL` only beside an assertion, since a full disk or a missing module also ends in a failed test. What says nothing reads `INCONCLUSIVE`.
- **Each commit has its own worktree in the run's clone.** One worktree moved between commits keeps the ignored files of the last one, `target/` and `dist/` with them, and a test at the base would read the head's build.
- **A GO counts only after the newest ASK of its name, and a later HOLD takes it back.** A name used twice matched an old GO once. After the run has started only a stop of its unit ends it. The checkout that `wait` runs from must still be the commit it began to wait at, since a GO is for the runner that was read.
- **The run has a sccache server of its own, on a socket in its folder.** The machine's shared server runs outside every unit, so what it compiles keeps to no unit's CPUs or memory. The cache on disk stays shared. A cargo build that started no server of the run's own reads `INVALID`.
- **Only the plan says which step ends the run early (`endsRun`).** The queue's count of 2026-12-27 found that in 24% of the merger's runs and 9% of the authors' since 2026-12-12 only static steps failed, so ending there saves hours. The same count found those failures in day-long streaks over unrelated changes, because main itself was red. A runner that stopped at each static step by itself would then end every run before its tests, so a plan marks the steps it may stop at.
- **What a step writes in its tree is kept as a commit, never thrown away.** It reads `INVALID`, because the steps after it would have read another tree than the one named.
- **It calls `throttle.mjs build --turns 0` and not `scripts/lease`.** `lease` also starts `deep lease` where a built CLI is found, and a clone that has built its CLI would take the grant another way than one that hasn't.
- **A run deletes nothing.** Its clone, logs and temporary files stay in its folder for whoever reads the RESULT. A name is used once.
