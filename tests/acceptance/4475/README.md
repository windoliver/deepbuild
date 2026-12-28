# Acceptance tests for #4475: serialized installs, rollback after a crash on load, atomic multi-package `replaces`

Written first, blind, by a job that saw only issue #4475, the design and base commit `7bce7b840`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4475 as of December 2, 2026: its evidence-status note, three findings, Scope, four acceptance criteria, Proof
  and its one comment. The comment says the `rmSync(before.folder …)` line is gone on `main` and findings 2 and 3 need
  re-reading. From epic #4474, only paths and names.
- The design: `node scripts/design-section.mjs --issue 4475 --all` and the Composition part of
  `docs/technical-design.md` (Declared edges, Changes travel along edges). AGENTS.md.
- At the base, for surfaces and never for expected values:
  - `packages/extension-host/src/host.ts`: `install`, `check`, `load`, `rollback`, `installed`, `loaded`, `edges`, `ready`, `close`.
  - `packages/extension-host/src/host-shared.ts`: where `installed.json` lives.
  - `packages/extension-host/src/index.ts`, the public entry.
  - `packages/hub/src/core.ts`: how the hub loads what is installed when it starts.
  - `scripts/proof-change.mjs` (`criterionId`).
- Suites `4468` (format, and the TLC test copied here), `1788` and `103`, for how they open a host and build packages.

## Run them

```sh
npm ci
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4475 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4475/tsconfig.json
```

- **Setup:** run from the checkout's root with the repo's Node (24.22), on macOS, where the supervisor's sandbox runs
  packages. Nothing here imports `dist`, so no build is needed.
- **Toolchain:** on this Mac, `JAVA` is `/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` and `TLA2TOOLS`
  is `/private/tmp/tla/tla2tools.jar`. If no Java runs, or `TLA2TOOLS` names no file, the model test fails with
  `BLOCKED:`. It never passes that way.
- **Time and lane:** the folder takes about a minute on the base, plus TLC's run. `replaces.test.ts` runs a hub once for
  each write the install makes, so it takes longer once the base's failure no longer stops it early. It runs alone,
  by its `lane.json`: it shares the sandbox log stream.
- **Safety:**
  - Every folder is under `/tmp/dh4475-*` and is removed after its file.
  - HOME is a temp folder. Nothing reaches the network: the host's HTTP client refuses every call.
  - A child hub is killed only by its own PID, which the test spawned. Package processes are stopped by the host that
    started them, or by the supervisor that ran them.

## The surface, and why

The smallest real surface is `ExtensionHost` itself, opened through its public entry
(`packages/extension-host/src/index.ts`) on a temp home. Around it run:

- a real record, asks core, supervisor and trust;
- real packages, built in `helpers.ts`: a manifest stamped with `packageDigest`, `provides`/`uses` rows with `d1`
  digests, and one generic `index.ts` driven by `spec.json`.

Each package registers `ext.<name>.version`, an action that answers its own version. Calling it is how a test sees
which version serves.

### Real crashes

The design's lifecycle rule asks that a crash in any state recovers to the same state. So two tests crash a real hub
process, not a thrown error:

- `child.ts` opens a host in its own Node process, on a home the test chose.
- `ts-hooks.ts` loads the repo's TypeScript sources into that process, through `typescript`'s `transpileModule` in a
  `registerHooks` loader. No `dist` is needed.
- The test SIGKILLs the child. Then it opens a fresh host on the same home, as the hub does when it starts again
  (`hubStart`: check what was never checked, load each installed package, then `ready`).

The kill point must be deterministic and not a race on time, so the test sets it from outside:

- **Rollback** (`rollback.test.ts`): the child prints `LOADING` once `loaded()` lists 2.0.0, while 2.0.0's start is
  still under way. Its process waits 3 s, then exits 70. The test kills the child when it reads `LOADING`.
- **Multi-replace** (`replaces.test.ts`):
  - The child seeds X and Y, then counts every file-system write under `<home>/extensions/`.
  - It counts calls to `node:fs`, `node:fs/promises` and writes on file descriptors opened there, patched with
    `syncBuiltinESMExports`.
  - With the kill point `k`, the child SIGKILLs itself right after write `k` returns.
  - A first run with no kill counts the install's writes `n`. Then the test kills a fresh child at every `k` from 1
    to `n`, each on its own home, and reads the state after each kill.

Every kill point between writes is covered. A write cut halfway through is not; `rename` is atomic, so the host's own
tmp-then-rename can't be cut between bytes.

## Criteria to tests

Each tag is `#4475.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4475.7eda72cc` | Hardened `SelfExtendAtomicLifecycle.tla` passes with 0 violations | `model.test.ts` | TLC checks formal/tla-ext/SelfExtendAtomicLifecycle.tla with its .cfg and finds 0 violations of GlobalGraphAcyclicUnderConcurrency, AtomicRollbackPreservesPrevious, NoPartialMultiReplace |
| `#4475.55b89499` | Two concurrent `install()` calls forming `A -> B` and `B -> A` never commit a cycle | `concurrent.test.ts` | two concurrent installs … commit no cycle: one installs and the other is refused naming the cycle |
| `#4475.afc0947e` | An upgrade that crashes on `load()` rolls back to the intact `v1` folder and resumes serving | `rollback.test.ts` | upgrading a live acme/stocks@1.0.0 to a 2.0.0 whose process crashes on load leaves 1.0.0 loaded … |
| `#4475.afc0947e` | | `rollback.test.ts` | a hub killed while acme/stocks@2.0.0 is loading … starts again on the same home with 1.0.0 loaded … |
| `#4475.6dd135fc` | A crash during multi-package `replaces` leaves all old or complete new | `replaces.test.ts` | a hub killed at each write of installing acme/relay, which replaces acme/xray and acme/yank, starts again with all of the old packages or the complete new state |

### Model (`#4475.7eda72cc`)

Copied from `4468`'s `model.test.ts`, with the folder `formal/tla-ext/`. Asserted:

1. `formal/tla-ext/SelfExtendAtomicLifecycle.tla` and `.cfg` exist.
2. The `.cfg` has an `INVARIANT(S)` section.
3. Each of the three invariants is defined in the `.tla` (`Name ==`) and named in the `.cfg`.
4. TLC prints no `is violated`, `Error:` or `TLC threw`.
5. TLC prints `Model checking completed. No error has been found.` and exits 0.

The invariants' bodies are the model's to state; the test doesn't parse them. On the base there is no
`formal/tla-ext/`, so assertion 1 fails.

### Concurrent installs (`#4475.55b89499`)

The test installs and loads alpha@1 and beta@1, each providing a reading of its own, with no uses. It then starts two
installs in the same tick without awaiting either: alpha@2 uses beta's reading, and beta@2 uses alpha's. Asserted:

1. `installed.json` holds no cycle of uses. Read from disk: each entry's manifest in its install folder, an edge
   wherever one uses an interface another provides.
2. `installed()` holds none either.
3. Exactly one install resolves.
4. The other rejects with a message that says "cycle" and names both packages.
5. `installed.json` holds the winner at 2.0.0 and the other at 1.0.0.

On the base, both install and `installed.json` holds alpha → beta → alpha.

### Rollback after a crash on load (`#4475.afc0947e`)

stocks@2.0.0 passes conformance: its code knows conformance by `deep.record.query` being refused there. On a real
load, its process waits 3 s and exits 70.

- **The hub lives on:** with stocks@1.0.0 loaded and serving, the test installs, checks and loads 2.0.0, then makes
  no further call. Asserted:
  1. The load doesn't answer `loaded`.
  2. `loaded()` lists stocks at 1.0.0 only.
  3. `installed.json` names 1.0.0 in its original folder.
  4. That folder's `packageDigest` is the one it installed with.
  5. `ext.stocks.version` answers `1.0.0`.
- **The hub is killed mid-load:** the child hub admits 1.0.0, then installs, checks and starts loading 2.0.0, and is
  killed at `LOADING`. A fresh host on the same home starts as the hub does. Asserted:
  1. `loaded()` lists stocks at 1.0.0 only.
  2. `installed.json` names 1.0.0.
  3. Its folder is intact.
  4. `ext.stocks.version` answers `1.0.0`.

**On the base:**

- The first test **passes**. The base's load already takes back the version before when a new version's first start
  fails.
- The second fails: `installed.json` names 2.0.0, which loads and then crashes, and nothing of stocks is loaded.

So the criterion fails on the base through the second test.

### Crash during multi-package `replaces` (`#4475.6dd135fc`)

The child seeds xray and yank, each providing its own reading. It then installs, checks and loads relay, whose
manifest says `replaces: ["acme/xray", "acme/yank"]`. Asserted:

1. With no kill, every step goes through, and the reopened host holds relay alone.
2. The install writes at least once under `extensions/`.
3. For every kill point `k`:
   - the child dies by SIGKILL;
   - after a fresh host starts on its home, `installed()` is exactly {xray, yank} or exactly {relay};
   - `installed()` matches `installed.json`;
   - every entry `installed.json` names has an intact folder.

On the base, kills 1 to 5 leave {xray, yank}. Kill 6, the first save of `installed.json`, leaves {relay, xray, yank}.

## Readings where the issue and the design leave a choice

- **The `.tla` folder** is `formal/tla-ext/`, the folder this job was given. The issue names the model but no folder.
- **"Never commit a cycle"** is read on disk, in `installed.json`, and in `installed()`. "The second refuses cleanly"
  is read as one install going through and the other rejecting, naming the cycle, as a single cycle install does
  (#103). Which of the two wins is the implementer's; both orders are accepted.
- **Two concurrent installs** are two `install()` calls on one host, started in the same tick. Installs from two hub
  processes on one home are not read.
- **"Crashes on `load()`"** is the package's process exiting during its start, after it has registered. A thrown
  error was the other reading; a process exit is closer to a crash.
- **"Automatically, with zero manual intervention"** means no `rollback()` or other call after the failed `load()`. In
  the restart test, it means the hub's own start sequence alone (`check` if unchecked, `load`, `ready`), as
  `packages/hub/src/core.ts` runs it.
- **"Intact `v1` folder"** is the folder `installed.json` named for 1.0.0, with its digest unchanged. In the
  restart test, a new folder holding 1.0.0's exact bytes would also pass, since the folder isn't pinned there.
- **"Resumes serving"** is 1.0.0 answering its own action, `ext.stocks.version`, through `callAction`.
- **"A crash injected during multi-package `replaces`"** is a SIGKILL after any one of the install's writes under
  `<home>/extensions/`, through check and load. A kill before `replaces` starts is also counted; it must leave the
  old state too.
- **"All old packages"** is exactly {xray, yank} and **"the complete new state"** is exactly {relay}, each read from
  `installed()` after a fresh start and matched against `installed.json`. Whether the hub then loads them is not read.

## Not asserted

- **The planted twins** are the implementer's, as in #4468:
  - an unlocked `install()`, which the criterion names;
  - an install that deletes v1's folder before v2 starts;
  - a per-package `installed.json` save in the `replaces` loop.

  Each test here fails on the base for its criterion's reason (BASE-FAILURE.txt), which is that planted program,
  except the in-process rollback test, which the base passes.
- **The Scope's other mutations** are in no criterion: serializing `disable`, `uninstall` and
  `enterProject`/`leaveProject` pack installs.
- **The storage behind the save**, `fsync` or a SQLite table (#4376), is the implementer's. Only the state after a
  kill is read.
- **A power cut**, which would lose data the OS hadn't flushed, is not simulated. SIGKILL keeps what the kernel was
  given.
- **A "startup health probe"** beyond the package's start is not read.
