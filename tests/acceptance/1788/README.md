# Acceptance tests for #1788: the extension lifecycle tally

Written first, blind, from issue #1788 (its account, Scope, ten acceptance criteria, Proof and its one comment), the
design sections it links and the base commit `4e9963fe9` (origin/main), by a job that never saw an implementation;
none exists at the base, and no other worktree, branch, pull request or session was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- **The issue** and its comment, saved for this job. A criterion's ID is `#1788.` and the first 8 hex digits of the
  SHA-256 of its text, trimmed, white space collapsed, `- [ ] ` dropped (`criterionId` in
  `scripts/budget-window.mjs`); every test's name starts with the ID of the criterion it serves.
- **The design**: Extension API (TypeScript, in-process); Keymap, placement, window; Panel; Panel runtime and panel
  host. AGENTS.md, CONTRIBUTING.md.
- **The base, for surfaces and conventions**: `packages/extension-host/src/` (`host.ts`: `install`, `load`,
  `disable`, `unload`, `close`, `tick`, `registerView`; `host-api.ts`; `host-types.ts`; `tally.ts`; `plants.ts`;
  `kit.ts`; `source-types.ts`), its tests beside it (`leases.test.ts`, `environment-timeout.test.ts`),
  `packages/hub/src/core.ts` (`stop`, how it opens its host, its clock), `hub-runtime.ts`, `wire.ts`
  (`CoreOptions`), `paths.ts`; the suites `3827`, `350`, `365`, `262`, `822` and `44` for conventions only.

## Run them

macOS; Node 24 first on `PATH`; `npm ci` and `npm run build --workspaces` once. The hub tests also need
`deep-hook` built (`cargo build -p deep-hook`): the hub's core won't start without it.

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1788 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1788/tsconfig.json
```

A `--root` run leaves Vitest's cache in `tests/acceptance/1788/node_modules/.vite`; delete it. `lane.json` puts the
folder in `alone`: every file opens the supervisor and runs sandboxed packages.

**Safety.** Every folder is under `/tmp/dh1788-*`, removed after the file; `HOME` and `XDG_CACHE_HOME` are inside one
for the test and its children; the caller's `DEEP_*`, `CLAUDE*`, `CODEX*` and `AI_AGENT` are dropped. No source call
leaves the process in the host tests (a stand-in answers them); in the hub's core the sources name `127.0.0.1:9`,
which refuses. A process left running is stopped by its PID, read from the record's `process.tracked`.

## The world

- **The host tests** (`unload`, `update`, `kit`) open the real extension host in the test's process, on a real
  record, asks core, supervisor (#236, the platform sandbox), project trust and lease table, all on one clock the
  test moves; `minutes(w, n)` steps it a minute at a time and calls `tick()` and `idle()` at each step. No test
  sleeps on a fixed time; waits for a condition poll with a real-time bound. The HTTP client is a stand-in that
  answers `{"value": n}` and can hold one call open.
- **The hub tests** (`hub`) start the hub's core, `Core` from `packages/hub/dist/hub-runtime.js` (`createCore`), in the
  test's process on a root of its own, with `CoreOptions.release` listing `d` (so `d` loads in the hub). Packages are
  installed into that root first by a host on the same root, as `deep install` leaves them, and the core loads them
  as it starts. The core's clock moves with real time; during a stop the test holds it and steps it a second at a
  time (`Hub.stop(bound)`), so "within the deadline plus 1 s" is read on that clock. Its record is read from
  `ledger.db` on disk, its state from `hub.state`.
- **Fixtures.** `fixtures/lifecycle` is `a`, `b` and `c` (`acceptance/<p>`), sandboxed: one `deep.on('session.start')`
  handler, one polled source `ext.<p>.level`, one schedule `ext.<p>.poll` every minute reading it, one action
  `ext.<p>.ping` (with `{count: true}` it answers what the handler heard and how often the chord pressed it), one
  panel `<p>.board` binding the source, and the chord ⌥1, ⌥2 or ⌥3 in that panel, bound to the action: 6 rows and 1
  process. b's version 2 adds `ext.b.second` and ⌥9 (8 rows), and with `throws` throws once mounted, never at its
  conformance run (it tells them apart by `deep.record.query`, which conformance refuses). `fixtures/release` is `d`
  (`acceptance/d`), a release package with an `index.ts` that loads in the hub: the environment `dh-env` (the
  conformance package's clean environment@1 fill behind it) and one shared lease of `dh.rig`/`rig-1`, taken as it
  loads: 1 row and 1 lease. The test brings `dh-env` up with the token `dh1788-held` and a deadline of 20 s; that
  handle's stop rejects (`reject`) or never settles (`hang`) once its process is down.

## How the issue is read where it leaves a choice

1. **Rows.** A tally row's rows are the sum of its slot counts, `handlers`, `schedules` and its chords' counts.
   Processes and leases are beside them, not rows: `d` is "1 row and 1 lease", 18 + 1 = 19.
2. **Unload and load.** An unload is `disable(id)`; a load again is `load(pkg)` of the same install.
3. **The tally before any loaded** is `tally()` on the fresh host; "row for row" is `toEqual`.
4. **The update** is what `deep install` does: `install` of v2, `check`, `load`. Throwing on mount is v2's code
   throwing at its load. The tally after must equal the one before it, slot for slot (`shape`).
5. **Panel updates** of `b` are readings of the source its panel binds: the app redraws a bound value when a reading
   lands, and nothing else updates it.
6. **The held call.** b's schedule runs, its read's source call is held; b is disabled; once it is off the loaded
   list the call is answered. Readings are counted from `readings()` before the unload and after the 100 minutes.
   While the call is held, b's tally row counts at least 1 call under way ("its calls under way" is in the Scope).
7. **The kit's verdicts** on planted programs: each planted test runs the move on the planted host and asserts the
   kit's failure names what the criterion says. Criterion 3's planted test is judged by the test's own check of the
   move (the reading count) and gated on the kit existing, as the kit's lifecycle part is where the move lives.
8. **The stop's report** is one line the hub writes to its stderr during the stop naming `acceptance/d` and
   `dh-env`, and for an overrun saying so (`overr…`). "The record closed" is read through the order `stop()` keeps:
   `hub.stopped` is in the record and `stopped` is written only after the record closes.
9. **The environment call's deadline** is the deadline the environment's `up` was given (20 s here); the stop's
   wait on `down` is held to it.
10. **No lease left under d's earlier run**: after the restart the tally holds exactly 1 lease, under `d`.

## Surfaces assumed (each is the implementer's to meet, or to dispute)

| # | Surface | What the tests take it to do |
|---|---|---|
| 1 | `Tally` row (from `host.tally()`, on the base) | Gains `chords: Record<string, number>` (each chord the package holds, with how many bindings), `leases: number` (leases it holds) and `calls: number` (its calls under way). A package fully unloaded has no row, or a row of zeros |
| 2 | `compareTally(expected: Tally[], read: Tally[], options?: { slots?: readonly string[] }): { verdict: 'PASS' \| 'FAIL'; failures: string[] }`, exported from `@deepbuild/extension-host` | The kit's lifecycle part. `slots` defaults to the contract's list; a slot as the tally keys it (`method` or `method/variant`). Fails on any row that differs, each failure naming package, version and slot (or the chord, or `leases`); fails naming a listed slot the tally has no count for |
| 3 | `registerView(name, panel, area, { binds, keys: [{ chord, action }] })` | A chord in its own panel, bound to one of the package's actions |
| 4 | `host.press(connection, chord, focus): Promise<{ reached: { extension, version, action }[] }>` | The chord pressed with the view `focus` focused (`b.board`), as the app sends it: each binding it reached, its action called |
| 5 | `host.rollback(id): Promise<unknown>` | Rolls the package back to the version installed before the one in use |
| 6 | `ExtensionHostOptions.plant` names | `keeps-schedule-timer`, `binds-chord-each-load`, `delivers-held-answer`, `leaves-new-chord-bound`, `rollback-keeps-registered`, `restores-chords-then-loads`, `first-failed-unload-ends-close`, `stop-without-deadline`, `keeps-failed-leases` |
| 7 | `CoreOptions.plant` | Passes the last four names above through to the host the core opens |
| 8 | `Core`'s `extensions` field (on the base) | The hub's extension host, read for its tally, `loaded()` and `environment()` |
| 9 | The hub's stop (`Core.stop`) | With a package whose stop fails, resolves, writes `stopped` and reports the failure once on stderr (reading 8) |

## Criteria to tests

| Criterion | File, test |
|---|---|
| 1 `#1788.569aab07` | `unload.test.ts`: a, b and c loaded read 18 rows …; a planted host that keeps a schedule's timer … |
| 2 `#1788.2d3783ab` | `unload.test.ts`: after two rounds of load and unload …; a planted host that binds a package's chord again … |
| 3 `#1788.37fa8689` | `unload.test.ts`: b unloaded while its source's call is held open …; a planted host that delivers the held call's answer … |
| 4 `#1788.d367cf46` | `update.test.ts`: an update to b@2.0.0 that throws on mount …; a planted loader that leaves version 2's chord bound … |
| 5 `#1788.819d17cd` | `update.test.ts`: b@2.0.0 mounted with its 8 rows and rolled back …; a planted rollback that swaps the files … |
| 6 `#1788.2bacb117` | `hub.test.ts`: the hub stopped and started with a, b and c …; a planted host that restores saved chords … |
| 7 `#1788.8d30bcdc` | `kit.test.ts`: a planted slot deep.registerFoo … |
| 8 `#1788.256a266a` | `hub.test.ts`: with d, a, b and c loaded and d's environment stop planted to reject …; a planted host that lets the first failed unload end its close … |
| 9 `#1788.175b982b` | `hub.test.ts`: with d's environment stop planted never to settle …; a planted host that waits on the stop with no deadline … |
| 10 `#1788.63dd3bff` | `hub.test.ts`: the hub started again after the stop whose d failed …; a planted host that skips the lease release … |

## Wrong programs

The merge base is a wrong program for every honest test. The nine planted hosts, loader and rollback are run in the
tests by their plant names (Surfaces assumed 6, 7). Criterion 7's planted kit, one that takes its slots from the
tally's own table, has no plant name: it is the implementer's twin (`twins/` and `twins.json`), on which `kit.test.ts`
must fail at its `deep.registerFoo` assertion. This job wrote no twins.

## On the base

`BASE-FAILURE.txt` is this job's run at `4e9963fe9`, with the type check (it passes). Of 19 tests:

- 5 honest host tests fail at an assertion for the criterion's reason: criterion 1, 6 rows read 5 (no chord);
  criterion 2, ⌥2 has 0 bindings; criterion 3, b's row counts no call under way (the rest of criterion 3 already
  holds on the base: b made no reading or run after its unload, a and c ran 100 times); criterion 4, b@1.0.0 reads
  0 rows after the failed update (the install replaced it); criterion 5, b@2.0.0 reads 7 rows, not 8.
- 4 honest hub tests (criteria 6, 8, 9, 10) throw `BLOCKED: setup:` here: no `deep-hook` is built in this checkout,
  and the hub's core won't start without it; this job may not run cargo. They are not run at the base.
- 10 throw `BLOCKED:` naming the kit's missing lifecycle part (`compareTally`): the 9 planted tests and criterion 7
  (whose first part, every contract slot counted in the tally, holds on the base).

## Not covered, and not run

- **The hub tests were never run past setup**, at the base or anywhere: on a machine with `deep-hook` built they may
  need setup fixes (no criterion change). What the base does there was read from `core.ts` and `host.ts`: `close()`
  catches each unload but rethrows at its end, so `stop()` never reaches the supervisor, the record or `stopped`;
  and an environment `down` that never settles is awaited with no deadline.
- **The oracle's upstream tests** (2 of 10 criteria) are not in this suite; they run in their own lane (#136).
- **The panel in the app**: no pixel and no window; a panel update is read as a bound reading (reading 5).
- **Chord conflicts between packages** (#401) and grants (#348, #351), as the Scope says.
- No implementation was read; that the tests can pass was not seen.

## Redraft

The hub's stop is now `core.stop('requested')`, not `core.stop('test')`, in `Hub.stop` and the hubs' cleanup in
`helpers.ts`. Nothing else changed. Why: `packages/contracts/schemas/hub.stopped@1.json` holds `data.reason` to
`^(signal:SIG[A-Z0-9]+|requested|crashed)$`. A run with `deep-hook` built showed the record refusing `hub.stopped`
with reason `test` on every program, the base included (`RecordError: pattern at /data/reason`), and `stop()` swallows
that. So `judgeStop`'s "the record holds no hub.stopped" failed whatever the host did. `requested` is the reason for a
stop you ask for (`hub.stop`). After the redraft only the type check was run, not the suite; `BASE-FAILURE.txt` is
the first draft's run.

Second redraft: a hub opened on a root an earlier hub of this suite ran on starts its clock a second after where that
hub's clock was at its stop (`clocks` in `helpers.ts`), not at `T0` again. Nothing else changed. Why: a real hub's
clock never goes back across a restart, and with `deep-hook` built the restarted hub of `#1788.63dd3bff` read a clock
earlier than the first hub's release of d's `dh.rig rig-1` lease (T0 + 1.962 s), so the base's lease table refused d's
lease at its load (`cooldown`: "its last lease ended at 2026-12-01T09:00:01.962Z") whatever the host did, and the
tally read 0 leases. Again only the type check was run after it.

Third redraft: every comment is removed from the suite's files (`helpers.ts`, both fixtures' `index.ts.fixture` and
`panel/main.js`), as AGENTS.md asks and `scripts/comment-ratchet.mjs` holds a new file to (ceiling 0); behaviour is
unchanged. What they said is in this README; one thing it didn't say: after its steps, `Hub.stop` waits up to 15 s of
real time for the stop to return before it reads it as never returned.

Fourth redraft: the suite's two timers, `pause` in `helpers.ts` and the 20 ms step of `until` in `unload.test.ts`, only
pace polls for an event under a bound that turns a hang into a failure, so each carries the `// deadline: <why>`
marker `scripts/wait-ratchet.mjs` asks for; behaviour is unchanged.

## Files

| File | What it holds |
|---|---|
| `helpers.ts` | The world, the clock, packages, the source stand-in, the tally's readers, the assumed surfaces' callers, the hub's core |
| `unload.test.ts` | Criteria 1, 2, 3 |
| `update.test.ts` | Criteria 4, 5 |
| `kit.test.ts` | Criterion 7 |
| `hub.test.ts` | Criteria 6, 8, 9, 10 |
| `fixtures/lifecycle/`, `fixtures/release/` | The packages; `index.ts.fixture` is renamed in each copy |
| `lane.json`, `tsconfig.json` | The folder runs alone; the type check |
| `BASE-FAILURE.txt` | The run at the base |
