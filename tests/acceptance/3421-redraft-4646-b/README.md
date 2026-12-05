# Acceptance test for #3421, criterion `#3421.8b9bca28` (blind redraft b)

Criterion, whole: "deep-hook's replies for #316's recorded calls are byte for byte the merge base's. A reply that
differs in one byte fails this, naming the call"

## Sources

Drafted blind, from these alone:

- issue #3421's body, as saved for this job;
- `docs/technical-design.md` at the base: "Hook protocol (deep-hook and the hub)", and in "How we know version 0
  works": Dogfooding, Wrong programs, Criteria to tests, Criteria in a checked shape, "Failing on an assertion" and
  "Proven on the base"; `docs/parallel-proof.md` for the lane rules;
- `AGENTS.md`;
- the base commit `4d8baa1189968d95871417134c711e08918532c3`, which has no implementation of #3421. There I read
  `crates/deep-hook/src/main.rs` (`exchange`, `shaped`, `forward`, `denials`, the watchdog and the spool),
  `crates/deep-hook/src/remote.rs` (`forwarded`, `ack_budget`, `refused_generation`), every file of
  `tests/acceptance/316/`, `tests/acceptance/315/fixtures/test-hub.mjs`, `tests/acceptance/2031/helpers.ts`
  (`useMergeBase`), `tests/acceptance/2844/`, `tests/acceptance/1832/README.md` (the line form of a twin),
  `tests/acceptance/3393/` (a line twin), `scripts/lanes.mjs`, `scripts/lanes-lists.mjs` and
  `scripts/wait-ratchet.mjs`.

Nothing was run: the job may not build or test. The base run is made later.

## What "#316's recorded calls" and "the merge base's" are read as

- **#316's recorded calls** are the hook calls #316's acceptance suite (`tests/acceptance/316/`) sends deep-hook,
  remade here through that suite's own helpers (`bash`, `edit`, `write`, `newSession`, `installDefaults`,
  `makeRepo`, `addWorktree`, `link`, imported from `../316/helpers.ts`), in the same worlds those files make: 50
  Claude Code `PreToolUse` calls. They are every call of `blocked.test.ts` (AC1, AC4, AC7, with the empty
  `rules.json` control), `dispatch.test.ts` (AC5), `git.test.ts` (AC2, AC6, from a real worktree session, the
  subagent call with its `agent_id`), `config.test.ts` (AC3), `symlink.test.ts` (AC8), and from `corpus.test.ts`
  (AC9) each entry's planted call that the files above don't already make, with the four mention shapes for
  `pkill -f node`. The corpus's 5,000 generated respellings are not replayed.
- **deep-hook's reply** to a call is what the agent gets from it: its exit status (and signal), and its stdout and
  stderr as bytes.
- **The merge base** is `git merge-base HEAD origin/main` (else `main`), its tree exported with `git archive` into
  `<target>/acceptance-3421-base/src-<rev>` and `cargo build --locked -q -p deep-hook` run there into a target
  folder of its own, as `tests/acceptance/2031/helpers.ts`'s `useMergeBase` does. This checkout's deep-hook is
  built as #316's suite builds it (`buildDeepHook`). Each binary is copied to a temporary folder before it runs.
- **Both ways a reply comes.** The criterion's issue changes how deep-hook decodes the hub's acknowledgement and
  reply, so each call runs six ways, each once on the merge base's binary and once on this checkout's, with the
  same stdin bytes, the same `HOME`, the same folder and the same `~/.deepbuild` state (everything but `rules.json`
  removed before each run):
  - **with the hub away**, as #316's suite ran them: no `config.json`, nothing at `~/.deepbuild/hub.sock`;
  - **through a stand-in hub** (`stand-in-hub.mjs`), in five reply forms. `config.json` points `hub.address` at
    its socket with `hub.forwarded: true`, so deep-hook gives the hub the network route's 1.47 s to acknowledge
    instead of 20 ms and the run doesn't hang on the shared machine's load; the decoding is the same code. The
    stand-in says hello, reads the request line, and answers with a `hook.ack@2` of that request's `id` and then
    a `hook.reply@2`. Each reply echoes the request with its run-to-run fields (`seq`, `id`, `pid`, `ppid`) left
    out, so a reply also depends on what deep-hook sent:
    - `deny-json`: `hold_until_ms` null; exit 0, stdout a `hookSpecificOutput` deny (or allow when nothing
      matched) whose reason is the echo, stderr empty;
    - `held-exit-2`: `hold_until_ms` 5 s ahead; exit 2, stdout empty, stderr the echo and a newline;
    - `reordered-unicode`: both lines' keys in another order; exit 0, stdout with `é`, `ü`, an emoji, a tab,
      quotes, a backslash and a newline as raw UTF-8, stderr the echo;
    - `escaped-255`: exit 255, the stdout string written with `\u` escapes, a surrogate pair and `\/`;
    - `empty-1`: exit 1, stdout and stderr empty.

## The test

`replies.test.ts`, one test, `#3421.8b9bca28 every recorded call of #316, with the hub away and through each
stand-in hub reply, gets the merge base's exit, stdout and stderr byte for byte`:

- For each call and each of the six ways, it runs the merge base's deep-hook, then this checkout's, and compares
  exit status, signal, stdout and stderr byte for byte. A difference is listed as `<file of #316>: <the call>
  <the way>: <what differs>`, naming the byte it starts at and the bytes on both sides.
- The assertion is `expect(differences).toEqual([])`, its message every differing call by name.
- **Runs cut short by time are not readings, never differences.** A run is cut short when it was killed at 30 s,
  printed deep-hook's own out-of-time line (`deep-hook: could not spool …`, `deep-hook: spooled …, but its sync
  didn't finish …`, or a 500 ms denial), spooled its request marked `late`, or, through the stand-in, spooled a
  request the stand-in never read. Only such a pair is run again, at most 3 times; a pair is never run again for
  differing. One still cut short after 3 tries fails the test `INCONCLUSIVE`, naming the call, never passing.
- **The stand-in must be reached.** Through the stand-in, the merge base's run must print that form's reply
  (its exit and its marker text); otherwise the test fails `BLOCKED`, naming the call, so a stand-in deep-hook
  never talks to can't pass as two equal hub-away replies.
- Setup that fails (no merge base, an export or build that fails, a stand-in that doesn't listen) throws
  `BLOCKED: …` before any comparison, never at the assertion.

On the base this test must pass: there `HEAD` is the merge base, so both binaries are one program. It is a guard
for behavior that must not change.

## The wrong program

`twins.json` names one line twin under `#3421.8b9bca28`: `twins/denial-one-byte/lines.json` (the line form of
`tests/acceptance/1832/README.md`). It changes one byte of `crates/deep-hook/src/holds.rs`, in `denials()`'s
format string (at the base `denials()` is in `main.rs`; the change moves it, unchanged in its words, to
`holds.rs`, which `main.rs` calls for the hub-away denial), the words deep-hook prints for a fail_closed entry with the hub away:
`(guard {}, which holds …)` becomes `(Guard {}, which holds …)`. It compiles as before. Laid over the change, every
call #316 expects denied with the hub away (`pkill -f node`, the kill forms, the dispatch forms, the git and config
calls) gets a stderr one byte off the merge base's, and the test fails at its assertion, naming each such call, for
example `blocked.test.ts: Bash "pkill -f node" with the hub away: stderr differs from byte …`. Its find line was
written against the change's `holds.rs` and matches there exactly once.

## How to run

With the repo's Node (`.node-version`) and Rust toolchain:

```sh
npm ci                                   # once, if node_modules is missing
cargo build --locked -q -p deep-hook     # warm this checkout's binary
npx vitest run --root tests/acceptance/3421-redraft-4646-b
node node_modules/typescript/bin/tsc -p tests/acceptance/3421-redraft-4646-b/tsconfig.json
```

- The first run exports the merge base and builds its deep-hook cold under `target/acceptance-3421-base/` (a
  deep-contracts build, minutes); later runs reuse it. The repository needs `origin/main` or `main` and its objects.
- Nothing reaches the network or the real `~/.deepbuild`, `~/.claude` or `~/.codex`: every world is a temp `HOME`
  under `/tmp/dh316-*` (#316's helpers), every process started is stopped by PID (#316's `cleanup`).
- About 600 hook runs; the test's bound is an hour.

## Lane

The suite builds deep-hook into `target/debug` (through #316's helper) and a second deep-hook under
`target/acceptance-3421-base/`, as #316's own files do in the parallel block. No `lane.json` is written: `lanes.mjs`
reads one only in a folder named by an issue number alone, and a redraft folder's `alone` entry goes in
`lanes.mjs`. If the lane owner wants it alone, its reason is `binary`.

## What this does not prove

- The other three criteria of #3421 (planted hub lines, the scratch-checkout regeneration, the budgets).
- The corpus's generated respellings: only its planted calls and mention shapes are replayed.
- Hub replies other than the five forms above; a reply that should be refused is criterion 2's.
