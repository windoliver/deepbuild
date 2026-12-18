# Acceptance tests for #5965: a clean build of a game project, as the check `game.build`

Written first, blind, from issues #5965 and #5518, the design section #5965 links (Blueprints), `AGENTS.md` and base
commit `3849737f5f`. No implementation existed and none was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| Criterion | Test |
|---|---|
| `#5965.6ad62955` clean build | `ac1-clean-build.test.ts`: PASS, the receipt whole, the package by its hash and alone in an empty folder, the checkout's file hashes |
| `#5965.c4a8d588` stale cache | `ac2-stale-cache.test.ts`: the author's real import cache with the texture's source gone, then put back |
| `#5965.ee4d05c3` a script that doesn't parse | `ac3-parse-error.test.ts`: FAIL at `main.gd`, line 9, with every step `exit 0` |
| `#5965.e1398248` a hang and a crash | `ac4-hang-crash.test.ts`: one test each, through an enabled editor plug-in |
| `#5965.0d4b49d3` the engine's file | `ac5-engine-file.test.ts`: none, and one with a single byte changed that `unzip` still opens |

## The surface under test

The coordinator's brief fixed these:

- The release package in `packages/checks/game-project/`, ID `deepbuild/game-project`, installed from that folder with
  its version and `packageDigest` in the host's `release`, so it loads in the hub with the real supervisor.
- `judgeCheck('game.build', spec, { checkout, deadline })`, with `build: { project: 'game', preset: 'pack' }` in the
  spec. The receipt is the one line of `result.readout`; failures are read from `result.failures[].message`.
- The engine's zip at `<home>/.deepbuild/fetched/<the fetch lock's path>`, the package at
  `<home>/.deepbuild/builds/<sha256>.pck`, the home from `os.homedir()`.

These tests read the issue so:

- The receipt's `engine.sha256` is the fetch lock's, of the zip, and `engine.version` starts with `4.5-stable` or
  `4.5.stable`.
- "Every project file" is every file under the project's folder outside `.godot/`, hidden ones included, in
  code-unit order.
- "Naming the texture" is a failure message holding `crate.png`; "naming its file and line" one holding `main.gd` with
  the line at most 12 characters after it; "naming the file" one holding the fetch lock's path.
- "Import ran once, export never started" and "no step runs" are counted on the supervisor: its own `start` is the
  real one, and the suite only notes each command line it is given. A start with `--import` is an import, one with
  `--export-…` an export.
- After a failed import the issue doesn't say whether export still runs, so AC2 and AC3 don't read it.

## How it runs

Build the workspaces once, then:

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/5965 --testTimeout=1800000
```

Each file makes its own temp home and sets `HOME` before it opens the host. That reaches `os.homedir()` in vitest's
forks pool, the default; in the threads pool the suite stops as BLOCKED. The pinned engine's zip is cloned from the
real `~/.deepbuild/fetched`, never downloaded: without it, or off macOS, every test stops with an error that starts
`BLOCKED:`. The suite runs the engine itself only to make the author's cache, at most three times, and to run a
finished package; the check under test is never run again.

## The fixtures against the engine

Each was run by the pinned engine itself at the base, without the extension, in temp homes:

- The small project imports and exports with no error line, also with the `.import` file there and no cache, and its
  package alone prints `crate 37 x 23`.
- With the texture's source gone, both steps exit 0. With the author's `.godot/` carried along neither prints an error
  line; with it left out both name `res://art/crate.png`.
- The broken script is reported at `res://main.gd:9` in both steps, which exit 0 and still write a package.
- The crashing plug-in ends the import on SIGTRAP, after the engine's own crash handler is turned off. The other one
  runs until it is killed.
- The one-byte change leaves a zip `unzip -t` finds no error in.

In a home with no docs cache the engine aborted by itself (SIGABRT) in 7 of the 17 imports and exports counted on the
loaded machine, and in none of the 7 started with one.
