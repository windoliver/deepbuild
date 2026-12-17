# #148, blind redraft under #4609's rule: the sync budget

One criterion, written blind from issue #148's body, #4609's body, the design and the base export (main at
`98d8c9d0e`, no `.git`). #148's own suites were removed from the export and were not read. Nothing outside this folder
changed.

| ID | Criterion |
|---|---|
| `#148.b1b5d323` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a sync across five agents takes under 1 s and makes no network call |

## What I read

- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md` "How we know version 0 works" (budgets, Wrong programs);
  `docs/parallel-proof.md`.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark()` / `idleSince(mark)`, `measureOnce`.
- `packages/hub/src/agents.ts` (the sync: `propose`, `plan`, `apply`, `replace`, `finish`, `read`), `client.ts` (the
  socket's hello, role and call lines), `paths.ts` (`control.token` beside the socket), `server.ts` (which roles may
  call `agents.propose` and `agents.read`), `hub-control.ts`, `reach.ts`; `adapters/{claude-code,codex,pi,opencode,cursor}.facts.json`
  (`entries.mcp`).
- `tests/acceptance/1832/README.md` (the line form of a twin), `tests/acceptance/2121/` and `3235/` (how a suite starts
  a real hub and answers through `deep inbox answer`), `1830-redraft-4609/` (how a redraft is run with a planted judge
  and planted counters), `149-redraft-3865/` (a budget suite's layout). Nothing is imported from another suite.

## Run it

```sh
npm ci
npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root . tests/acceptance/148-redraft-4688 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/148-redraft-4688/tsconfig.json
```

`lane.json` runs the folder alone, `sync-budget.test.ts` timed.

## The test

`sync-budget.test.ts`, one test, `#148.b1b5d323 a sync of one MCP server across five agents, from its plan to
complete, takes under 1 s in five runs after a warm-up and makes no network call`.

- **The world.** A temporary home with `~/.deepbuild/config.json` (ask settings, login PATH `/usr/bin:/bin`), a real
  `deep hub run` from this checkout's `packages/cli/dist`, the OS confirmation stood in by `DEEP_HUB_TEST_CONFIRM` and the
  forge pointed at `127.0.0.1:9`. Each of the five agents' MCP files, as their facts name them (`~/.claude.json`,
  `~/.codex/config.toml`, `~/.pi/agent/mcp.json`, `~/.config/opencode/opencode.json`, `~/.cursor/mcp.json`), starts
  with 20 servers of your own (Codex's with a comment and a top-level key), so each sync rewrites real files.
- **One run (one sync).** From `agents.propose` on the hub's socket (`via: app`, all five agents, a stdio server with
  command, args and env, which no agent's facts refuse) through `deep inbox answer ask:<id> apply`, to `agents.read`
  showing the sync `complete`, read again on each change `fs.watch` reports in the hub's `~/.deepbuild/agents/syncs/`
  folder (where the sync's record is written), never on a timer; the hub's ready line is awaited by a stdout listener.
  That is the whole of a sync as you meet it: its plan with a diff
  per file, your approval, and the writes. Each run syncs a new server, so every run writes all five files.
- **Checks on each sync.** The plan names exactly the five agents' files; the sync ends `complete` with nothing refused;
  each file then holds the new server and still holds your own entries.
- **Runs.** One warm-up sync, then five timed ones, judged by `judgeLimit` imported from `scripts/benchmark.mjs`
  against 1000 ms with `fingerprint()`, `loads` (the one-minute load at each run's start and end) and `idle`
  (`idleMark()` before the run, `idleSince(mark)` after it). The run is not enlarged: its approval alone starts a CLI
  process, and a sync's run reads in the hundreds of ms, over the 100 ms the counters need. A run that reads under
  100 ms gets null idle and reads INCONCLUSIVE.
- **The load, pinned.** In the test process `os.loadavg` (the module object, then `syncBuiltinESMExports()`) answers a
  constant above the core count: the larger of the load read at the test's start and the core count plus one, so a
  planted load a harness set above the cores is kept. `os.cpus()` stays the kernel's. A judge that decides by the load
  can't pass.
- **No network call.** Every process the test starts (the hub and each `deep inbox answer`) runs with
  `--require net-watch.cjs`, which records, in every thread it loads in, each `net.Socket` connect, DNS call, UDP send
  or connect and `fetch` to a log. A network call is any of those but a connect to a socket path: a loopback TCP
  connect counts too, since every remote here (the forge) stands in on loopback. Every such call from the warm-up's
  start to the last run's end fails the test. If the watch didn't load in both the hub's main thread and at least one
  of its worker threads (the core runs in one), the test is BLOCKED: a call there could go unseen. Children the hub
  starts with no node are not watched.
- **Outcomes.** A refused plan, a sync that isn't `complete`, a file without the entry or a network call fails at an
  assertion whose message starts `FAIL`. The judge's FAIL fails `FAIL: ...`; its BLOCKED throws `BLOCKED: ...`. Off a
  fit reference Mac (`references` hardware, mains power, Low Power Mode off, thermal state nominal, a macOS build), or
  with any run's idle null or under 1000, the test is skipped `INCONCLUSIVE: ...`, never passed. On a fit reference
  Mac with every run's idle at 1000 or more, a judge that still calls the runs "a reading, not a budget result"
  (off the reference Macs, or loaded) fails `FAIL: ...`; the judge's INCONCLUSIVE for a mixed set (some runs within
  1 s, not all over it by more than the margin) is skipped `INCONCLUSIVE: ...` by the judge's own word, never passed
  and never failed; anything else but PASS fails `FAIL: ...`. Each run's ms, idle and loads, the network calls and
  the verdict are printed.

## Readings where the issue leaves a choice

- **Five agents**: the five agents the sync knows (`AGENT_IDS` in `agents.ts`, each with an MCP file in its facts).
- **A sync**: plan, approval and writes, timed from the propose call to `complete` as read through `agents.read`,
  which is read once more each time the sync's record folder changes; only the bounds (60 s each) are timers.
- **Network call**: any TCP connect (loopback included), DNS call, UDP traffic or `fetch` from the hub or the answer
  command during the syncs.
- **Compared with the merge base**: the limit is the issue's absolute 1 s; the merge base before #148 has no
  `agents.propose`, so it has no sync to time and its refusal fails the first assertion (`FAIL: agents.propose ...
  was refused`). The suite times no second checkout.
- **Local preflight**: the lane runs the folder alone and timed (`lane.json`).

## Wrong program

`twins/judge-reads-load/lines.json` (named for `#148.b1b5d323` in `twins.json`) replaces the three lines of
`judgeLimit` in `scripts/benchmark.mjs` that read `idle` with three that read `loads`: a run whose one-minute load at its
start or end is at or above `cpus().length` is loaded, and `idle` is ignored. With the load pinned above the cores,
on a fit reference Mac with every run's idle at 1000 or more, that judge reads INCONCLUSIVE as "a reading, not a
budget result" and the test fails at `FAIL: on a fit reference Mac with every run leaving a core or more idle, the
judge called the runs a reading off the reference Macs`, whatever the five times are.
Off a fit Mac it is skipped INCONCLUSIVE, as the right judge is.

## Not run

Nothing was run here: no build, no hub, no test. `tsc -p` over this folder and `node --check net-watch.cjs` passed.
Whether `--require` preloads reach the hub's worker threads on this Node is not established; the test says BLOCKED
if they don't.
