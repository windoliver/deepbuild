# Blind acceptance test for #3503's budget criterion

Criterion `#3503.5f4bd902`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the
server's idle footprint and its peak for a request under the cap are no higher".

Written blind by the acceptance-test job from the issue, `docs/technical-design.md` (Five ways in, Threats, Numbers
version 0 has to hold, How runs become one of five verdicts, Dogfooding) and the base tree at main `8d10937f7`, with no
implementation, branch or pull request read. It was written, not run: the session that started the job runs it in a
slot. The implementing agent doesn't edit these files. A dispute goes to a blind redraft of this job.

## What it does

`budgets.test.ts` holds one test, named with `#3503.5f4bd902`.

1. **The change** is `deep-hook mcp actions` from this checkout's own debug build, `target/debug/deep-hook`. If it's
   missing, the test fails `BLOCKED:`.
2. **The merge base** is `git merge-base HEAD origin/main` in the checkout the test runs in. `base-build.ts` builds
   that commit's deep-hook, debug as the change's is, offline, in a temp folder of its own (`$TMPDIR/dh3503-*`, removed
   afterwards). What it archives comes from that commit's own files, never a fixed list:
   - the workspace members its root `Cargo.toml` lists (globs expanded against the commit's tree), the one whose
     package is `deep-hook`, and every crate reached from it through `path` dependencies (normal, dev, build and
     target-specific, including `workspace = true` entries that `[workspace.dependencies]` gives a path);
   - its `Cargo.lock` and `rust-toolchain.toml`;
   - its root `Cargo.toml` with `members` set to those crates (profiles and everything else kept), and its
     `.cargo/config.toml` (or `.cargo/config`), each with only the `[patch]` entries for crates the lockfile puts in
     deep-hook's dependency graph, plus the folders those entries name;
   - every file the crates' Rust sources read: `include_str!`, `include_bytes!` and `include!` paths, `#[path]`
     modules, `env!("CARGO_MANIFEST_DIR")`-joined paths and a build script's `../` paths, followed until nothing new
     turns up (today this brings in `adapters/claude-code.facts.json` and `adapters/mcp-servers.facts.json`).

   It runs `nice -n 10 cargo build --offline -p deep-hook` there. Anything that can't be read, listed or built is an
   Error starting `BLOCKED:`, never a pass.
3. **Readings.** Five rounds, each reading both binaries, alternating which goes first. Each reading starts the server
   as `/usr/bin/time -l <deep-hook> mcp actions`, in a fresh temp home with no hub and no `DEEP_*` variables, then:
   - sends `initialize` and `tools/list` and waits for both answers;
   - **idle footprint**: the server's resident memory (`ps -o rss=` on its PID), the median of five reads taken
     straight after the `tools/list` answer, while it waits on stdin;
   - sends one `ping` request whose line is exactly 8 MiB (8,388,608 bytes without its newline), the issue's measured
     size under the 16 MiB cap, and waits for its answer;
   - closes stdin, waits for the exit and takes the **peak** from `/usr/bin/time -l`'s maximum resident set size,
     which covers the whole life of the process, so the request's peak is in it.

   Each round prints a line starting `#3503.5f4bd902 reading:` with both sides' idle and peak and each limit.
4. **Machine gate.** Off macOS it takes no reading and skips `INCONCLUSIVE`. After the readings it asks
   `environmentProblem()` from `tests/acceptance/1097/helpers.ts`; on anything but a reference Mac on mains power,
   Low Power Mode off, thermal state nominal and load within its cores, it skips with a reason starting `INCONCLUSIVE`.
   It never passes there. Note that helper's list of reference Macs has three of the design's four: it lacks the
   Mac17,10, so a run on that machine reads INCONCLUSIVE.
5. **Judgement**, for idle and peak separately, with the limit = the merge base's median × 1.10:
   - when neither binary's own readings spread by more than 10% ((max − min) / min), the change fails if its median
     is above the limit, and passes otherwise;
   - when either spreads by more, it fails only if every change reading is above every merge-base reading by more
     than 10%, and is otherwise INCONCLUSIVE, naming the spread.

   A failure is a vitest assertion naming both medians, the limit and every reading.

## The tolerance: 10%

One binary's readings vary from run to run: resident memory is counted in 16 KiB pages, the idle figure is about
1.7 MB (the issue's reading), so a handful of pages taken by the allocator, the loader or the `ps` child the server
starts moves it by a few per cent; the peak depends on how the 8 MiB line arrives through the pipe and how far the
buffers have grown when the reader sees its end. 10% is above that noise for both figures and well under what a real
regression costs: a second copy of the 8 MiB line, or a buffer held from start, adds tens of per cent to the peak, and
any megabyte held at idle adds over 50% to the idle footprint. The tolerance is fixed. When a binary's own readings
spread past it, the run can't tell a regression from noise and says INCONCLUSIVE, never PASS.

## The twin

`twins.json` maps `#3503.5f4bd902` to `actions-idle-ballast`. Its `lines.json` edits
`crates/deep-hook/src/actions.rs` at the base: the `_ballast` that only `deep mcp` under the `mcp-loads-hub` plant
holds becomes 24 MiB, written with ones so every page is resident, held for the life of every `mcp actions` server.
That raises the idle footprint from about 1.7 MB to over 26 MB and the peak by as much, far past 10%, so the test fails
at its assertion.

## Run it

From the repo root, with the repo's Node, after `npm ci` and `cargo build -p deep-hook`:

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3503-redraft-5f4bd902 --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3503-redraft-5f4bd902/tsconfig.json
```

`lane.json` runs the folder alone (`binary`): it builds deep-hook with cargo and reads memory, which other suites'
builds and servers would move. The test's limit is 19 minutes, the merge base's build up to 14 of them. It starts only
cargo (in a process group it stops by its own PID at the deadline) and the servers it reads, each by its PID. Nothing
leaves the machine.
