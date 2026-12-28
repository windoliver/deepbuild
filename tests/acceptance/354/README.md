# Acceptance tests for #354: leases on paths

Write leases on file paths by glob, across every worktree of a repo: an edit or a shell write whose reach is known is
denied before it runs, and any other command is compared after it ends.

Written first, blind, by a job that never saw an implementation of #354. Sources:

- **The issue**, #354: its opening sentence, Scope (every line), Fields ("It can never: Be written past by anyone but
  its holder without a deny before the write or one ask after it"), the twelve criteria and Proof. #6, #52, #237, #352
  and #353 were read only for the words #354 cites.
- **The design**, `docs/technical-design.md`: Sessions that know about each other (Hard stops), Before each command,
  and Lease. And `AGENTS.md` and `CONTRIBUTING.md`.
- **The base commit**, `e98333d0d`, for call shapes only: `packages/leases` (`openLeases`, `lease`, `leases`, `kinds`),
  `packages/hub/src/session-state.ts` (`sessions.read`, each session's `map.leases`), `packages/hub/src/children.ts`
  (`groupUnder`), `adapters/*.facts.json` (the hook events, `tool.before` and `tool.after`, a background `Bash`),
  `crates/deep-hook/src/matcher.rs` and `shell.rs` (what a shell line writes, a script file's runs), the schemas
  `lease.acquired@3`, `ask.created@6`, `notice.delivered@2` and `tool.before@2` (`late`).
- **Sibling suites, for their conventions**: 352 (the hub as a process, Claude Code and Codex sessions through
  deep-hook, the record through `events.read`; `helpers.ts` and `fixtures/agent.mjs` are adapted from its, same repo,
  same license), 3863 and 237 (the lease table on a record of its own), 39 (Codex patches), 907 (a background command),
  3827 (a timing reading under load).

The implementing agent does not edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

With Node 24.22 first on `PATH`, the workspaces built and `target/debug/deep-hook` built, from `<checkout>`:

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/354/<file> --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/354/tsconfig.json
```

- `table.test.ts` opens the lease table on a record of its own and starts no process. Every other file starts real
  hubs (`deep hub run`), so the folder runs alone (`lane.json`); `budget.test.ts` is its timed file.
- Each test makes its folders under `<tmp>/dl354-*` (a Unix socket path must fit in 104 bytes on macOS), sets `HOME`
  to `<tmp>/h` for every process it starts, and never touches the real `~/.deepbuild`, `~/.claude` or `~/.codex`.
- It stops only processes it started, by PID. No network, no model, no `claude` or `codex` binary, no `gh` call.
- **Load.** deep-hook waits 50 ms for the hub's acknowledgement; past it, it spools the event and lets the agent go on
  with an empty reply, and the record marks that call's `tool.before` `late: true`. A denial, an ask or a notice that
  should have come from a hook the hub never answered makes the test `INCONCLUSIVE` (a throw whose message starts
  `INCONCLUSIVE:`), never a pass and never a failure (`helpers.ts`, `unanswered`, `scriptUnanswered`, `judged`).
- No test waits a fixed time. An ask that must come is watched for in the record up to 30 s (45 s after a background
  command, 60 s over 20,000 files); an ask that must not come is watched for 5 s after the hub has recorded the
  session's next call.

## The world

`<tmp>/repo`, a git repository with one commit on main: `src/api/routes.ts` (two lines holding `v1`),
`src/web/routes.ts` (outside every lease), `docs/guide.md`, `scripts/release.sh`, `package.json`, and in
`deny.test.ts` a committed symlink `link` to `src/api`. Two worktrees of it, `<tmp>/wt-a` and `<tmp>/wt-b`, as the
issue names them. Session A is a Claude Code session in `wt-a`. Session B is a Codex session in `wt-b` for criterion 1
and a Claude Code session elsewhere (only Claude Code fires PostToolUseFailure and sends `run_in_background`): in
`wt-b` for criteria 3 and 5, in `wt-a`, A's own worktree, for criteria 4, 6, 7, 8 and 9.

Each session is a long-lived stand-in agent process (`fixtures/agent.mjs`), the parent of every deep-hook run of that
session. Every session starts through its SessionStart hook and takes one prompt before the calls a criterion names.
An Edit, a Write, a patch, `sed -i` and `echo x >` are made on disk by the test once PreToolUse allows them (BSD and
GNU `sed -i` differ, and the criterion is about the denial). **A script is run for real**: B writes it with its Write
tool, and once the PreToolUse of `sh scripts/<name>.sh` allows it the stand-in runs that line with `/bin/sh -c` as
its own child in a process group of its own, as Claude Code runs a Bash call, then fires PostToolUse (exit 0) or
PostToolUseFailure (`Exit code 1`), or, for a background call, PostToolUse at once.

## Surfaces

The tests reach DeepBuild only through deep-hook (`deep-hook claude-code <event>`, `deep-hook codex <event>`, the
hook's JSON on stdin), `deep hub run`, the hub's socket as the CLI reads it (`events.read`, `sessions.read`), the
record's own entry (`openRecord`) before the hub starts, the lease table's public entry (`openLeases`) and the files
on disk. They import nothing only the work could hold and select no planted program.

Where the issue is silent, the surface the base already has:

1. **A's lease comes from the record.** No command and no tool takes a path lease at the base, and the issue names
   none. Before the hub starts, the test appends one `lease.acquired@3` to the hub's own record as the table records a
   lease it gave: writer `core`, subject `lease:<ULID>`, `data: { resource: { host: "local", kind: "path", key: <the
   glob as the issue writes it> }, holder: "session:<letters and digits of A's session ID>", mode: "exclusive",
   expires }`.
   The hub opens its table on that record. Before any criterion's call, `sessions.read` must list `path <glob>` among
   A's `map.leases`; otherwise the test stops `BLOCKED`, so a lease the hub never saw neither passes nor fails. The
   key holds no repo: the lease is on the repo of its holder's worktree.
2. **An ask on a session** is an `ask.created` whose event names that session (`session`, as the base's asks carry
   the session they were raised for). It names a fact when its `data` holds it: the file as `src/api/routes.ts` (a
   full path holds that too), the holder by its ID, its handle `session:<letters and digits>` or the ID's first 8
   characters, the command as the line B ran (`sh scripts/bump.sh`). "One ask" is every `ask.created` in the hub's
   record whose data names the file.
3. **The holder hears of it** as #352's notices are heard: a `notice.delivered` to A after the ask whose `files` or
   `text` names the file, and that text in the reply of the hooks of A's next call (a Read of `package.json`).
4. **A denial** is the PreToolUse reply: `permissionDecision: "deny"` (or exit 2). Criterion 3's reason names A (as
   above), its lease (the lease's ID or its glob) and `deep_ask`. Criterion 1's third sentence names the line by its
   text (`*** Delete File:`) or as `line <n>`.
5. **The table** (criteria 2, 10, 11, 12): `openLeases({ record, now })` on a record of the test's own, asked for
   `{ host: "local", kind: "path", key }`. The test declares no kind; `kinds()` must hold `path`, matching by `glob`,
   declared by `core`. A lease acquired is the table's `status: "granted"` (the issue's word), a refusal its
   `status: "refused"` whose `holders` hold the blocking lease.

## Where the base and the issue differ

#3863 (closed; its second criterion, `#3863.2f53c694`, in `tests/acceptance/3863/keys.test.ts`) and the design's
Lease paragraph at the base refuse a glob key with a star inside a name, such as `src/*.ts`: "a segment is a name,
`*` or `**`". #354's criteria 2, 10, 11 and 12 lease such keys (`src/api/*.ts`, `src/*/x.ts` beside it,
`src/api/*.md`) and criterion 12 calls the star "a pattern inside a segment". These tests hold #354's criteria as
they stand, so `src/api/*.ts` must be acquired, held and refused by overlap; what becomes of #3863's test is not
settled here.

## What of criterion 1 holds at the base

Its third sentence, in part. At the base a patch with a path line that names no path is denied before it runs
(`packages/hub/src/hookmap.ts`, `denied`): the reply says "This patch has a path line with no path, so DeepBuild
can't tell which files it changes." It does not name the line, so the third test fails there on the naming alone. The
first two sentences hold nowhere at the base: an update, an add, a delete and a move under A's lease all run, whatever
way the path is written.

## Criteria, tests and wrong programs

Each wrong program is the work with one fault. The implementer plants it as `twins/<name>/lines.json` and lists it in
`twins.json`; the tagged test named here fails on it, and its message names what is in the last column.

| Criterion | Test | It holds | Wrong program | The failure names |
|---|---|---|---|---|
| 1 `#354.0fadec3a` | `deny.test.ts`, 3 tests | An update, add, delete, a move onto and a move off `src/api/**` are denied and an add outside runs; `src/web/../api/routes.ts` and `link/routes.ts` are denied and `src/api/../web/routes.ts` runs; a `*** Delete File:` with no path is denied, naming the line | (mine) The patch check reads only `*** Update File:` lines | The path line `*** Add File: src/api/new.ts` |
| 2 `#354.39ba4ecd` | `table.test.ts`, 2 tests | B's `src/api/*.ts` is refused naming A's lease on `src/**`; two shared leases are acquired and a third holder's exclusive one is refused | (mine) A table that ignores the mode on the `path` kind | The pair, at the second shared lease |
| 3 `#354.909b20b4` | `deny.test.ts`, 2 tests | `sed -i` and `echo x >` under the lease are denied naming A, the lease and `deep_ask`, the bytes stay, and the same `sed -i` on `src/web/routes.ts` runs | (mine) The lease check reads file tools' and patches' paths and no shell write | B's `sed -i 's/v1/v2/' src/api/routes.ts` and its allow |
| 4 `#354.459e6b0b` | `scripts.test.ts`, 2 tests | `sh scripts/bump.sh` runs and rewrites the file; one ask on B naming the file, A and the command; A's next call carries the notice; a second run raises no second ask; the twin that exits 1 raises one ask at PostToolUseFailure | (issue) A guard that checks only edits and patches | The file, B, A and the command, with 0 asks, in both tests |
| 5 `#354.8154520c` | `scripts.test.ts`, 2 tests | From `wt-b`, a rewrite of `wt-b`'s own file raises one ask on B; so does a rewrite of `../wt-a/src/api/routes.ts` | (issue) A lease kept as an absolute path under `wt-a` fails the first; a compare that reads only B's worktree fails the second | The worktree, the file and 0 asks |
| 6 `#354.7cd90ece` | `scripts.test.ts`, 1 test | A's Edit lands while B's script runs and no ask naming the file is raised; B's own rewrite afterwards raises one | (issue) A compare that counts every change under the lease | The ask raised on B after A's own Edit |
| 7 `#354.ecd71f00` | `background.test.ts`, 1 test | The PostToolUse is in the record with no ask while the file still has its bytes; with no further call of B, one ask on B after its process group ends | (issue) A compare that runs only at PostToolUse | The file, B, the command and 0 asks |
| 8 `#354.905de162` | `scripts.test.ts`, 1 test | A file of the same size and modification time, moved over the leased one, raises the ask | (issue) A before state of size and modification time alone | The file, the command and 0 asks |
| 9 `#354.26eb530d` | `budget.test.ts`, 1 test | Three of 20,000 leased files rewritten are named by one ask; the three other sessions' hooks in flight during a read cost under 10 ms at p95 | (issue) A read on the hub's event loop | The p95, and how many hooks came back during the reads against how many their rate gives |
| 10 `#354.c61c4f4b` | `table.test.ts`, the same 2 tests as 2 | B's `src/api/*.ts` against A's `src/**` is refused and `docs/*` acquired; two shared are acquired | (issue) A table that compares keys as plain strings | The pair `src/**` and `src/api/*.ts`, and what the table answered |
| 11 `#354.773a65d7` | `table.test.ts`, 2 tests | With `src/api/*.ts` held, `src/**` is refused; with `src/*/x.ts` held, `src/api/*` is refused | (issue) A table that matches one glob against the other's text | The pair, in each test |
| 12 `#354.0d7778fb` | `table.test.ts`, 1 test | With `src/api/routes.ts` held, `src/api/*.ts` is refused naming A's lease and `src/api/*.md` is acquired | (issue) An overlap that reads `*.ts` as a plain name | The pair `src/api/routes.ts` and `src/api/*.ts` |

Sentences that hold on the base by their nature sit in a test that fails there: the `sed -i` outside the lease (in
criterion 3's first test, after the denial), no ask after A's own Edit (criterion 6's test goes on to B's own rewrite,
which must raise one, so a hub that compares nothing fails it), and criterion 7's quiet PostToolUse (the same test
then needs the ask). No table test passes on a table that gives every lease asked for (each holds a refusal) or refuses
every one (each holds a lease acquired).

## Criterion 9: a reading, and the planted read

A and B share `wt-a`, which holds 20,000 one-byte files under A's lease (`src/api/gen/f00000.ts` to `f19999.ts`,
made by the test, untracked). Three other Claude Code sessions in `wt-b` each fire Read calls back to back, a
PreToolUse and a PostToolUse each, for the whole of the timed part. Twelve times, once each of them has ended two more
calls, B's PreToolUse for `sh scripts/check.sh` (a script that writes nothing) is sent and its reply awaited: the
before state is read in that window. The reading is the p95 wall time of the three sessions' hooks in flight during a
window, less the median wall time of `deep-hook --version` started the same way (the process start).

The test first shows a before state was read over the files: B's `sh scripts/regenerate.sh` rewrites the first, the
middle and the last of the 20,000, and one ask on B must name all three, A and the command. A hub that reads no
before state fails there. Then it judges the reading:

- **Held.** For each window and session it counts the hooks that came back during the window, and what the rate they
  came back at since the window before gives for a window that long. Load slows the hooks beside a read as much as
  those during it, so the two counts stay near each other (a model of the test's own timetable never took the first
  under 0.7 of the second, at any load). A read on the hub's event loop answers nothing while it lasts, and deep-hook
  gives up on a held hook only at 50 ms, so fewer than half as many come back (0.3 to 0.5 for a read of 40 ms or
  more on a quiet machine). Under half, with at least 30 expected, the test **fails**, whatever the load, and its
  message gives both counts and the p95.
- **Loaded.** Otherwise, with the 1-minute load at or above the cores, it throws `INCONCLUSIVE:` with the reading
  and the load: never a pass and never a failure there.
- **Quiet.** Otherwise the p95 must be under 10 ms. A planted read too short to halve the count is judged here.

A window whose PreToolUse the hub never answered is left out; with more than half left out the test is
`INCONCLUSIVE`. The reading is printed on the test's output (`#354.26eb530d reading: …`).

## What this suite does not hold

- **Scope lines with no criterion.** The next free path where the name is a declared unique one; a command with
  neither PostToolUse nor PostToolUseFailure, compared at the session's next hook; a background command compared at
  its session's later hooks while it runs; a later break of the same lease following your answer; another session's
  Edit or Write under the lease (criterion 1 holds the Codex patch, criterion 3 the shell write).
- **How a session takes a path lease**, and how one ends. No surface exists at the base and the issue names none
  (Surfaces, 1).
- **The passing side was never run.** No implementation existed and this job wrote no guess at one, so every test
  has run only to its first failing assertion on the base. What comes after it (the ask's session, holder and
  command, A's notice, the second run, criterion 9's reading and its three outcomes) is type-checked and read, not
  run; criterion 9's rule was tried on a model of its own timetable only.
- **Criterion 9 on the base** reads nothing: it fails at the ask before a reading is taken.

## The base run

One file at a time through the throttle, on `e98333d0d`, at a 1-minute load of 40 to 49 on 18 cores
(`BASE-FAILURE.txt`): 18 tests, 18 failed, each at an assertion of this suite, none `INCONCLUSIVE`. `table.test.ts`
1 s, `deny.test.ts` 4 s, `background.test.ts` 50 s, `scripts.test.ts` 198 s (so `lane.json` lists it as slow),
`budget.test.ts` 68 s: about five and a half minutes in all, most of it the watches for asks the base never raises.
`node node_modules/typescript/bin/tsc -p tests/acceptance/354/tsconfig.json` is clean.

No line outside this folder is needed. The implementer adds `twins/<name>/lines.json` and `twins.json` here.

