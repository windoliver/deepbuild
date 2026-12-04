# Acceptance proof for #3504 criteria 6 and 7: the session's two servers, idle and timed

Written first and blind, on December 2, 2026, at the base `8d10937f7` (main), by a job that saw only issue #3504, the
design (`docs/technical-design.md`, and `docs/parallel-proof.md` section 12a for budgets) and the base commit. No
issue comment, pull request, other branch or other session's notes was read. Per AGENTS.md, the implementing agent
doesn't edit these files; a dispute goes to a blind redraft by this job (design: Dogfooding). Criteria 1 to 5 are
proven elsewhere and are not here.

Each ID is `#3504.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, with white space
collapsed (the trace lane's rule).

## What was read at the base

- `packages/hub/src/setup.ts`: `deep setup` writes `deepbuild` as `<deep-hook> mcp` and `deep-actions` as
  `<deep-hook> mcp actions` in `~/.claude.json`'s `mcpServers`, the deep-hook it builds or finds under this checkout's
  `target/`. `packages/hub/src/service.ts` (`startHub` starts nothing when a hub already answers).
- `crates/deep-hook/src/actions.rs` (`serve`) and `main.rs` (`mcp`, `mcp actions`).
- `benchmarks/hub-sessions.mjs` (#824's per-session reading: a hub, `deep setup`, the servers `~/.claude.json` names,
  each process's physical footprint), `benchmarks/process-reader.mjs` (the benchmarks' one reader of a process's
  physical footprint, the kernel's `phys_footprint`, the number `vmmap -summary` prints as "Physical footprint"),
  `benchmarks/mcp.mjs` (binding a server to a session by hooks from the starter's children), `scripts/budget-window.mjs`
  and `scripts/benchmark.mjs` (`judgeTask`, `compare`, `judgeCount`, `validateBudgets`), and the suites
  `tests/acceptance/3503` and `3827` for the reference-Mac gate.

## Criterion 6, `#3504.584fff0b`: `idle-footprint.test.ts`

"Idle after `initialize` and `tools/list`, a session's two servers together hold under 5 MB (drafted from 1.7 MB for
one), read as #2677 reads a session's processes. A planted server that loads the hub's package fails, naming the
growth."

- **What it runs.** A hub (`node packages/cli/dist/main.js hub run`) on a temp home under `/tmp/dh3504-*`, then
  `deep setup` there with the hub already answering (`DEEP_HUB_TEST_CONFIRM` stands for the OS confirming you, so no
  login service is touched). It reads the two entries setup wrote, `mcpServers.deepbuild` and
  `mcpServers['deep-actions']` in `~/.claude.json`, and starts each as Claude Code would, by its command and args, in
  the home's work folder: `initialize`, `notifications/initialized`, then `tools/list`. Once both have answered, with
  nothing else asked, it reads each server's physical footprint, the process and each child it has, by
  `benchmarks/process-reader.mjs` (`readSinceStart(pid).total.footprintBytes`), and sums the two. Three readings, each
  with a fresh pair of servers. The hub is no session's server and isn't counted.
- **Expected value.** Every reading's sum under 5,000,000 bytes (1 MB = 10^6 bytes, as #3503 and #824 read it). The
  issue's 5 MB, drafted from its 1.7 MB for `deep-hook mcp actions`; any move is the owner's, by a blind redraft.
- **"Read as #2677 reads a session's processes".** #2677 itself wasn't read (only the issue, the design and the base).
  Its readings, as the issue quotes them, are physical footprints of each process idle after `initialize` and
  `tools/list`; at the base the per-session reading is #824's (`hub-sessions.mjs`: the servers setup writes, with a hub,
  each with the processes under it, by physical footprint). This test reads the same quantity through the benchmarks'
  one reader.
- **Gate.** Off macOS, off a reference Mac (`crates/deep-show/reference-macs.json` against `sysctl hw.model`), off
  mains power, in Low Power Mode or with the thermal state not nominal, the readings are printed and the test skips as
  INCONCLUSIVE, never PASS. Load is no gate: the issue states memory doesn't move with it.
- **How it fails.** At its last `expect`, naming the sum, each server's command line and footprint, and the growth over
  the limit. A reading that can't be taken fails the `not.toBeNull()` before it, as missing, never 0. A server that
  doesn't list its tools fails the first `expect`.
- **Wrong programs it must fail on (for the implementer to plant as twins).**
  1. `crates/deep-hook/src/actions.rs`, `serve`: when serving the `deep` server (no `actions` argument), replace the
     process with, or start as a child, `node packages/cli/dist/main.js mcp` (the Node relay, which loads the hub's
     package, `@deepbuild/hub`), passing stdin and stdout through. Expected: the `deepbuild` row reads about 17 MB, the
     sum over 5 MB, and the message names the growth. The base's own `mcp-loads-hub` plant (a 48 MiB buffer under the
     `env-plants` feature with `DEEP_HUB_PLANT`) is not this twin: the test clears every `DEEP_` variable it inherits.
  2. `packages/hub/src/setup.ts`, the `hooks:claude-code` step: write `deepbuild` back as
     `{ command: process.execPath, args: [cli, 'mcp'] }` (`deep mcp`, as before #3504). Expected: the same failure, as
     the test starts whatever setup wrote.
- **Lane.** `lane.json` keeps the suite alone with reason `binary`: setup and the hub write and run the deep-hook under
  this checkout's `target/`, which a sibling's cargo build would rewrite. The suite is one test, bounded at 15 minutes.

## Criterion 7, `#3504.1e6991ae`: task `benchmarks/tasks/0218-deep-hook-mcp-start-and-call.json`

"Budgets, on the reference Mac in the local preflight, compared with the merge base: the time from the server's start
to its `initialize` reply is no longer, and a forwarded call's p95 is no higher."

- **Why a task, not a test.** `docs/parallel-proof.md` 12a, Reading rule: a budget criterion that says "in the local
  preflight" is met by the scheduled budget window's record for its commit once a task of `benchmarks/budgets.json`
  names it in `criteria`; the design's "Every task carries its own budgets" puts each issue's time budgets on a
  reference Mac, in that window, compared with the merge base.
- **The trap, and how the comparison is still judged.** The window measures a commit against its merge base, but a
  task the merge base lacks has a null base side: `judgeTask` runs the command on the change only, `compare` returns
  INITIAL, and only the task's own limits are judged. `compare` also never judges p95 against the base. A task that
  only timed the new server would therefore PASS with nothing compared. So the benchmark makes the comparison itself,
  in every run: `benchmarks/deep-hook-mcp.mjs` times, on one hub and one bound session, rounds alternated, both
  - the change's server, `deep-hook mcp` (the release build: no reading times a debug build), and
  - the merge base's server, `deep mcp` (`node packages/cli/dist/main.js mcp`), the Node relay `deep setup` wrote for
    the session before #3504, which the issue keeps "a command [that] answers as it does today",

  and reports `startToInitializeOfBase` (median spawn-to-`initialize`-reply of deep-hook mcp over deep mcp's, 20
  measured rounds after a warm-up) and `forwardedP95OfBase` (p95 of 400 forwarded `deep_status` calls each, over deep
  mcp's). The task holds both to `1` as `report.*` count limits (`validateBudgets` refuses a limit of 0, so the
  difference is read as a ratio): `judgeCount` FAILs when all six limit runs are over 1, PASSes when all are at or
  under 1, and is INCONCLUSIVE when they straddle it. Once main has the task, later commits run it on both sides as any
  task, and each side's ratio is again its own servers' comparison.
- **What "merge base" means here, as decided.** On the base this job saw, setup already writes `deep-hook mcp`
  (it landed before these criteria were proven), so the literal merge base of the commit that adds this task holds the
  new server too, and comparing those would compare deep-hook with itself. The criterion compares the session's server
  after #3504 with the one before it; `deep mcp` in the same tree is that server. If the change rewrites
  `packages/hub/src/mcp.ts`, the stand-in moves with it: an owner who reads "merge base" as a build of
  `git merge-base` should ask for a redraft.
- **Gate.** Off a reference Mac (`crates/deep-show/reference-macs.json`), off mains power, in Low Power Mode, or with
  the one-minute load at or above the cores at the run's start or end, both ratios are `null`, which `judgeCount` reads
  as INCONCLUSIVE, and the line carries `status: INCONCLUSIVE` with the reason. A failed call, a refused `initialize`
  or a server bound to another session exits non-zero, which the window records as BLOCKED, never PASS.
- **Wrong programs it must fail on.**
  1. `crates/deep-hook/src/actions.rs`, `serve`: sleep 300 ms before the `initialize` reply (or exec deep mcp, as
     criterion 6's first twin). Expected: `startToInitializeOfBase` over 1 in every run, FAIL.
  2. `crates/deep-hook/src/actions.rs`, the forwarding of `tools/call` to the hub: open a fresh hub connection and
     sleep 100 ms before each forward. Expected: `forwardedP95OfBase` over 1 in every run, FAIL.
  A twin is shown failing by running the task's command on a reference Mac with the twin built and reading the two
  ratios on its last line; no tagged test carries criterion 7.
