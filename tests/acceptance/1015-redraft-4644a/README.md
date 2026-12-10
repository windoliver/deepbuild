# Acceptance tests for #1015 AC8 (blind redraft 4644a)

Written blind for one criterion of issue #1015 ("Route an agent's heavy shell commands through the lease table"), from
the issue's body, `docs/technical-design.md` and base commit `2ea0fb77`. The job never saw an implementation; none
existed at the base. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind
redraft of this job (design: Dogfooding).

The criterion, AC8 `#1015.6118ebcf`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: matching adds under 1 ms at p95
> to a PreToolUse call. With the hub stopped, a matched command runs as written within deep-hook's fail-open time,
> and its session's row reads "ran unleased".

## What was read

- Issue #1015: its Scope (deep-hook matches each shell command against `heavy.command@1` entries at PreToolUse; a
  matched command is rewritten as `deep lease` where the adapter can rewrite, as Claude Code's can; "Matching is one of
  deep-hook's fast rules: it stays within deep-hook's budget and never waits on the hub. With no hub, the command runs
  as written, and the session's row says it ran unleased"; the shipped entries include `cargo test`; "a focused run,
  such as … `-p` with one crate, matches no shipped entry"), its Fields and its criteria.
- `docs/technical-design.md`: deep-hook's row in the component table, the hook protocol (an acknowledgement within
  50 ms of the hook's start, or deep-hook acts as with the hub down), Numbers version 0 has to hold (Hook overhead;
  Fail-open time "Under 50 ms from the hook's start"; Every task carries its own budgets, "compared with the merge
  base", five runs, the margin, INCONCLUSIVE otherwise; The reference Macs), Lease, A broken hub, and the scale note on
  fail-open time.
- At the base: AGENTS.md; `crates/deep-hook` (README, `main.rs`'s address, spool and fail-open path,
  `default-rules.json`); `packages/hub/src/setup.ts` (`installRules` copies `default-rules.json` into `rules.json`),
  `packages/hub/src/guards.ts`, `packages/hub/src/core.ts` (`status.read`, which replays deep-hook's spool before it
  answers), `packages/hub/src/status.ts` (the session rows `deep status` and the app read); `scripts/benchmark.mjs`
  (`fingerprint`, `judgeLimit`), `scripts/throttle.mjs`, `scripts/lanes.mjs`; the suites `tests/acceptance/18/mapping`,
  `907`, `997` and `104` for how deep-hook, the hub and the reference-Mac rule are driven (nothing is imported from them).

## Run it

```sh
export PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH
npm ci
npm run build --workspaces                                           # the hub runs from packages/cli/dist
node scripts/throttle.mjs build -- cargo build --locked -p deep-hook # the helper also runs this, a no-op once built
node node_modules/vitest/vitest.mjs run tests/acceptance/1015-redraft-4644a/
node node_modules/typescript/bin/tsc -p tests/acceptance/1015-redraft-4644a/tsconfig.json
```

`budgets.test.ts` times calls, so it belongs on the one-at-a-time line: `scripts/lanes.mjs` needs
`'tests/acceptance/1015-redraft-4644a/budgets.test.ts'` in its `alone` list. This README is the instruction; the
implementer makes that edit. Nothing needs the network, a GPU, a real `claude`, a model or a sign-in. Every folder is
under `/tmp/dh1015r-*` and removed after each file, the merge base's export and its build folder included; nothing is
written under `target/` but this tree's own deep-hook build. Every hub a test starts is stopped by its PID.

Each file first builds deep-hook through `scripts/throttle.mjs build` in a `beforeAll` (allowed 20 minutes), so a
wait for the machine's one build slot, which another session's build may hold, counts against no test's timeout; the
times below leave that wait out. How long: `unleased.test.ts` takes a few seconds. `budgets.test.ts` takes a few seconds off the reference Mac (both tests
skip before their timed part's build), and on a reference Mac about 30 s plus one deep-hook build at the merge base on
every run (about 10 to 60 s; its limit is 10 minutes). The folder ends well under 20 minutes.

## Tests

| File | Test |
|---|---|
| `unleased.test.ts` | `AC8 #1015.6118ebcf with the hub stopped, a matched command runs as written and its session's row reads "ran unleased"; a focused run's row doesn't` |
| `budgets.test.ts` | `AC8 #1015.6118ebcf fail-open time: with the hub stopped, a matched PreToolUse call is let through as written within deep-hook's fail-open time (50 ms), on the reference Mac` |
| `budgets.test.ts` | `AC8 #1015.6118ebcf matching adds under 1 ms at p95 to a PreToolUse call, compared with deep-hook at the merge base, on the reference Mac` |

1. **Ran unleased.** A fresh home is set up as `deep setup` installs the fast rules: `~/.deepbuild/rules.json` is the
   shipped `crates/deep-hook/default-rules.json`. `deep hub run` starts in it, and two Claude Code sessions in a sample
   repo start through the real deep-hook (SessionStart, UserPromptSubmit). The hub is stopped by its PID. Then one
   session's Bash call runs `cargo test --workspace` (a shipped entry) and the other's `cargo test -p cart` (a focused
   run, which the issue says matches no shipped entry), each as PreToolUse and PostToolUse through deep-hook. Both must
   be let through as written: deep-hook exits 0, with no deny or ask and no `updatedInput` changing the command. The
   hub is started again; its `status.read` (what `deep status` and the app's rows read, after replaying the spool) must
   show the first session's row reading "ran unleased", and the second session's row must not.
2. **Fail-open time.** The same setup, one session, the hub stopped. After five warm-up calls, five runs of 20 matched
   PreToolUse calls each; every call must be let through as written, and each run's value is its slowest call, timed
   from spawning deep-hook to its exit (so it includes process start, more than "from the hook's start"). The hub is
   started again and the session's row must read "ran unleased", which shows the timed calls were matched calls. Then
   the machine is checked and the five runs judged against 50 ms by `scripts/benchmark.mjs`'s `judgeLimit`.
3. **Matching overhead.** The hub up, one session. One PreToolUse of `cargo test --workspace` must come back as Claude
   Code's rewrite (`hookSpecificOutput.updatedInput.command`) naming `deep lease` and the command as written, which
   shows the timed call is a matched one. Then the machine is checked, deep-hook is built at the merge base, and both
   binaries answer the same call against the same hub: 20 warm-up pairs, then five runs of 100 interleaved pairs
   (alternating which goes first). Each run's value is p95 of this tree's binary less p95 of the merge base's (0 when
   negative), judged against 1 ms by `judgeLimit`.

## Choices the criterion leaves open

- **"On the reference Mac."** `scripts/benchmark.mjs`'s `fingerprint()` and `judgeLimit()` are the repo's rule: one
  of the reference Macs it lists, on mains power, Low Power Mode off, thermal state nominal, with the macOS build
  recorded. Off them, and also when the 1-minute load is at or above the machine's core count, a timing test skips
  with a reason starting `INCONCLUSIVE:`; it never passes. A five-run result neither all within nor all over the limit
  by the margin also skips as INCONCLUSIVE. Only `judgeLimit`'s PASS passes; its FAIL fails.
- **The functional checks come before the machine check** in both timing tests (the row, the rewrite), so a program
  without matching fails them on any machine, and the timing is only judged for matched calls.
- **"Compared with the merge base," at run time:** `git merge-base HEAD origin/main` in this checkout. When that is
  HEAD itself (a run on main after the change landed), the base is `HEAD^1`, main before its newest commit. The
  merge base's whole tree is exported with `git archive` (whole, since crates read files outside `crates/` at
  compile time, such as deep-hook's `adapters/mcp-servers.facts.json`) and deep-hook is built there with its own target folder, through
  `scripts/throttle.mjs build`, in the same dev profile as this tree's. A checkout with no git history, or no
  `origin/main`, can't name the baseline: the test fails `BLOCKED:` naming why, never passes.
- **"Adds … at p95 to a PreToolUse call"** is read as the PreToolUse call an agent makes with the hub running, both
  binaries against the same hub, so the reading is what the agent waits for. The budget is the difference of the two
  p95s, run by run.
- **"Within deep-hook's fail-open time"** is the design's 50 ms, read per call: each run's slowest call must be
  within it, in all five runs.
- **"Its session's row"** is the row `status.read` returns for the session (the rows `deep status` and the app draw),
  read with one `status.read` call to the restarted hub, which replays deep-hook's spool and settles the session
  states before it answers, so the test waits on that reply and never polls; it looks for "ran unleased" anywhere in
  that row (its state, why or note), case-insensitive.
- **How the shipped entries reach deep-hook** isn't named by the issue. The home is set up as `deep setup` sets up the
  fast rules (the shipped `default-rules.json` copied into `rules.json`), and the hub runs once in it before it is
  stopped, so entries either file carries, or the hub writes at start, are in place.

## Not covered here

The other criteria of #1015 (the eight sessions, Codex's deny-once, focused runs leased by a repo entry, the killed
waiter, memory pressure, the GPU modes, DeepBuild's own repo) and the issue's readings.
