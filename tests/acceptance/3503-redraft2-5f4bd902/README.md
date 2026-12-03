# #3503, last criterion: memory budgets against the merge base (blind redraft 2)

Criterion `#3503.5f4bd902`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the server's idle footprint and its peak for a request under the cap are no higher".

Written from the issue, docs/technical-design.md and the base tree (main at 8d10937f7) only.

## What it does

`budgets.test.ts` holds one test whose name carries `#3503.5f4bd902`.

1. **The change's server.** It runs `cargo build --locked -p deep-hook` in the checkout and uses the debug binary at `target/debug/deep-hook`. If the build fails or the binary isn't there, the test fails with `BLOCKED:`. It builds instead of taking whatever binary is already there so that the planted twin, which edits deep-hook's Rust source, actually runs.
2. **The merge base's server.** The merge base is `git merge-base HEAD origin/main` in the checkout the test runs in. Its deep-hook is built from that commit's own sources, offline and in debug, in a temp folder of its own under the OS temp dir. That keeps it outside the checkout, so no parent `.cargo/config.toml` gets merged in. What to unpack comes from the commit's own manifests, never from a fixed list:
   - its root `Cargo.toml`, `Cargo.lock`, `rust-toolchain(.toml)` and `.cargo/`;
   - the workspace member whose package is `deep-hook`;
   - every crate reached from there through `path` dependencies (normal, dev, build and target-specific), and every `path` patch in the root manifest or in `.cargo/config*`;
   - the files those crates read from outside their own folders: `include_str!`/`include_bytes!` targets, `#[path]` modules, string paths in `build.rs`, and the package's `build`, `readme` and `license-file`. For example, deep-hook's `tool_paths.rs` includes `adapters/mcp-servers.facts.json`.

   The root manifest's `members` is cut down to the members that deep-hook needs. Its profiles, including the `[profile.dev.package.*]` opt-levels, stay as they are, so the base is debug in the same way the change is. Then `cargo build --offline -p deep-hook` runs. Anything that can't be read, unpacked or built is an Error that starts with `BLOCKED:`.
3. **Readings.** Each reading starts `deep-hook mcp actions` in a fresh home with no hub. It sends `initialize`, `notifications/initialized` and `tools/list`, then reads the process's physical footprint. That is the **idle footprint**: the server has answered both calls and is blocked reading stdin. Next it sends one `tools/list` request of 8 MiB (8,388,608 bytes without its newline), which is the issue's measured row under the 16 MiB cap, padded in `params.cursor`. It checks that this request is answered with the same tool list, then reads the process's lifetime peak physical footprint. That is the **peak for a request under the cap**. Finally it closes stdin and waits for the process to exit; one that doesn't is killed by its PID.

   Both numbers come from the repo's process reader, `benchmarks/process-reader.mjs`, which reads macOS's `ri_phys_footprint` and `ri_lifetime_max_phys_footprint`. A value that can't be read is missing, never 0.
4. **Interleaving.** There are 20 rounds, the design's 20 samples a side. Each round runs both binaries, and the one that goes first alternates every round.
5. **Output.** Every round prints a line starting `#3503.5f4bd902 reading:` with both sides' idle and peak numbers and the limits. A final reading line gives the medians.

## Verdict

- **Machine gate.** The gate is `environmentProblem()` from `tests/acceptance/1097/helpers.ts`. It requires a reference Mac on mains power, not in Low Power Mode, at a nominal thermal state, and with load no higher than its core count. On any other machine the readings are still printed and the test is skipped with `INCONCLUSIVE (reading only: …)`. It never passes there.
- **Missing readings.** If any reading is missing, the result is `INCONCLUSIVE`.
- **The decision.** "No higher" is judged on medians. For each budget, limit = merge base median × 1.10. The change's median must be at or under that limit, otherwise the test FAILs and names the budget, both medians and the limit.

### Tolerance: a fixed 10% of the merge base's median

The 10% covers run-to-run noise of one binary. Physical footprint moves in 16 KiB pages. The allocator keeps freed blocks in per-size caches whose fill depends on timing. The 8 MiB request arrives through a pipe in chunks whose sizes depend on scheduling, which changes how often the reader's buffer is grown and copied. On an idle footprint near the issue's 1.7 MB, 10% is roughly 10 pages. On a peak near the issue's 13 MiB it is about 1.3 MiB, less than one extra copy of the 8 MiB line.

The 10% is an estimate, not a measured spread: this draft could not run anything. It is fixed, and it does not widen with the readings. It is far tighter than the design's general memory gate (a p50 more than 50% above the base), because the criterion says "no higher". It is also far below what the twin adds.

## Twin

`twins.json` maps `#3503.5f4bd902` to `twins/idle-ballast`. Its `lines.json` edits `crates/deep-hook/src/actions.rs` at the base. The test-only ballast `vec![1u8; 48 << 20]`, which `deep mcp` holds only under the `mcp-loads-hub` plant, is changed from `deep && …` to `!deep || …`. The result is that `deep-hook mcp actions` allocates and touches 48 MiB at start and holds it.

That raises the idle footprint from about 1.7 MB to more than 50 MB, about 30 times the base. It also raises the peak. On a reference Mac the test fails on that twin, naming both medians and the limit.

## Running it

From the checkout root, on a reference Mac in a fit state, with nothing else building or running deep-hook:

```
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3503-redraft2-5f4bd902 --reporter=verbose
```

It needs cargo and git, an `origin/main` ref, and the registry and git dependencies already in cargo's cache, because the merge base builds `--offline`. Expect two debug builds (bounded at 6 minutes each), then 40 server sessions. The whole file is bounded under 20 minutes. Type-check it with `npx tsc -p tests/acceptance/3503-redraft2-5f4bd902`.

`lane.json` puts the folder alone, with the reason `binary`, because it builds deep-hook and compares memory readings.
