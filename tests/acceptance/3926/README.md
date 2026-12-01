# Acceptance tests for #3926: unload leaves terminals opened via deep.terminal.open running

Written first, blind, from issue #3926 (its text and its one acceptance criterion), the design section it links and
base commit `af92a2df9` (origin/main), by a job that never saw a fix; none existed. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#3926.d4618f73` (the first eight hex digits of the SHA-256 of its text, as `criterionId` in
`scripts/proof-change.mjs` computes it):

> After a package opens a terminal via `deep.terminal.open` (without `lives: 'past_app'`) and is disabled or unloaded,
> `terminals.of(id)` returns empty and the terminal process is stopped.

## What was read

- The issue: `ExtensionHost.unload()` never stops the terminals a package opened, so "disabling, updating, or
  unloading an extension leaves its non-`past_app` hosted terminals running".
- `docs/technical-design.md`: Extension API (`deep.terminal.open(spec)` → `{ terminal, run, pid }`;
  `deep.terminal.list()`, "the plug-in's own hosted terminals"; `deep.terminal.close`), Dogfooding and its "Who drafts
  it" paragraph; AGENTS.md.
- `docs/parallel-proof.md` section 7 and `scripts/lanes.mjs`, `scripts/alone-lint.mjs`, `scripts/wait-ratchet.mjs`,
  `scripts/comment-ratchet.mjs`, for the lane file and the two ratchets.
- At the base: `packages/extension-host/src/index.ts` and `host-api.ts` (the public `ExtensionHost`: `install`,
  `check`, `approve`, `load`, `restart`, `disable`, `callAction`, `close`), `host.ts` (`unload`, `disable`, `restart`,
  `revoke`, the `deep.terminal.*` cases), `terminals.ts` (`of`, `open`, `stop`), `packages/contracts/schemas/extension.host@1.json`,
  and, for conventions only, `tests/acceptance/104/` and `tests/acceptance/3570/`. Nothing is imported from another
  suite; what `helpers.ts` needs of #104's helpers is copied there.

## Run them

On macOS (the supervisor's sandbox is Seatbelt), with the repo's Node (24.22.0):

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces --if-present  # packages/supervisor/dist/helper, the terminals' host process
node node_modules/vitest/vitest.mjs run tests/acceptance/3926/ --no-file-parallelism
npx tsc -p tests/acceptance/3926/tsconfig.json
```

No cargo build and no built Rust binary is needed. `HOME` is a temp folder for the test process and its children, the
agent's own `CLAUDE*`, `DEEP_*` and `AI_AGENT` variables are removed first, and every folder is under `/tmp/dh3926-*`,
removed after the file. No network, no model. After the file, the host closes, and every process the supervisor
recorded for the test's worlds (`process.tracked`, by the core) or the test watched is stopped by PID, only while it
still has the start time first seen for it; never by name or port. That holds when a test fails.

`BASE-FAILURE.txt` is the run at the base: both tests fail at their own `expect`, the terminal still listed and its
program still running.

## Tests

| Test (`unload.test.ts`) | Criterion | What it asserts |
|---|---|---|
| `#3926.d4618f73 disabled: …` | #3926.d4618f73, "is disabled" | A real package (`fixtures/unload-terminals/`, no `host` in its manifest, run-as-you approved) loads in a real extension host on a real record and supervisor and opens a terminal through `deep.terminal.open`; its program notes its own PID. After `host.disable(id)` resolves: the program no longer runs (waited for up to 10 s), and, once the package is loaded again, `deep.terminal.list()` is empty. One assertion on both: `{ terminals: [], programRuns: false }` |
| `#3926.d4618f73 unloaded: …` | #3926.d4618f73, "or unloaded" | The same package and terminal. After `host.restart(id)`, which unloads the running load and loads it again, resolves: the program no longer runs (waited for up to 10 s) and `deep.terminal.list()` is empty. The same one assertion |

Before either stop, the helper requires that the package's list holds exactly the terminal it opened and that the
program runs; a step that doesn't hold throws, so nothing missing passes.

## Readings where the issue leaves a choice

- **"without `lives: 'past_app'`"**: `deep.terminal.open`'s spec has no `lives` field; at the base a terminal is kept
  past the app when the package's manifest declares `host.lives: 'past_app'`, and `extension.host@1` requires `lives`
  and lists only that value. So the package's manifest declares no `host` at all: it asks for `run_as_you`, which you
  approve on the trusted path, and nothing else.
- **"disabled"**: `ExtensionHost.disable(id)`, the public method of that name.
- **"unloaded"**: `unload` is private. Of the public calls that unload a running package and nothing more,
  `ExtensionHost.restart(id)` is the plainest: "its code stops and loads again as a new load, so nothing it held
  carries over". An update (a new version installed, then `load`) and a failed start also unload; they aren't tested.
- **"`terminals.of(id)` returns empty"**: `terminals` is the host's private field. Its public reading is the package's
  own `deep.terminal.list()`, which the design names ("the plug-in's own hosted terminals") and which answers
  `terminals.of(id)` at the base. The package must be loaded to be asked, so after `disable` the test loads it again
  (`load` "enables it again") and then reads the list; after `restart` it is already loaded. The package's `list`
  action returns what `deep.terminal.list()` gave it, and the test compares terminal IDs.
- **"the terminal process is stopped"**: the terminal's program, by the PID it noted itself (`echo $$`, then `exec
  /bin/sleep`), never by the package's or the hub's word; stopped means no process with that PID and the start time
  first seen, or a zombie. The issue doesn't say the call resolves only once the process is gone, so the test waits for
  the process to go, bounded at 10 s, and asserts on what it then reads. The host process and anything else of the
  terminal's run are not asserted: the criterion names the terminal process.
- Terminals of a package that does declare `lives: 'past_app'`, and the unload tally (#1788), are in the issue's fix
  direction and not in its criterion; nothing here tests them.

## Twins

None. Each tagged test fails on the base itself, at its assertion, for the reason the issue gives (see
`BASE-FAILURE.txt`), and no part of the criterion already holds there: both readings, the list and the process, are
wrong on the base in both tests. The readings can pass: with run-as-you revoked and approved again before the disable
(which stops the terminal at the base), the same assertion held in a hand run.

## Lane

`lane.json`: alone, `shared: the sandbox log stream`. The file opens the supervisor, which reads the system's one log
stream, as #104's and #989's folders do. It uses no fixed port and reads no clock or load.
