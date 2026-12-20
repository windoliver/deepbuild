# Acceptance tests for #6021: `game.build` on Linux x86_64, the pin as data per platform

Written first, blind, from issue #6021, the issues it names (#5965, #5518), the design sections it links (Blueprints,
Platforms) and Dogfooding, `AGENTS.md` and base commit `c045b57061`. No implementation existed and none was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criteria to tests

| Criterion | Test |
|---|---|
| `#6021.3e1c0fb0` Linux x86_64: every #5965 and #5518 test passes unchanged, same receipts | `ac1-linux-suites.test.ts`: one test each for `tests/acceptance/5965/`, `5965-redraft-scripts/` and `5518/`: every `*.test.ts` as it was at `c045b57061`, run in a vitest of its own, and every test not retired passes. `ac1-linux-receipts.test.ts`: the clean build's receipt whole, with the Linux zip's SHA-256, and its package the bytes the engine's export wrote; and the Proof's planted pin, twice (see below) |
| `#6021.2da084f0` Linux: a line the sandbox causes is listed or fails the build | `ac2-linux-lines.test.ts`: every error line the engine prints in the sandbox during a clean build is listed or fails it; and a planted line the sandbox causes, a plug-in's save outside the run folder, fails the build naming it, with nothing written there |
| `#6021.acf7821e` macOS: the clean build's receipts byte for byte | `ac3-macos-receipts.test.ts`: the clean build through the package as it was at `c045b57061` and through the package now, in one checkout; the receipts compared as text |

The Proof's planted pin, "a planted pin that names the macOS zip on Linux is BLOCKED, naming both", is two tests in
`ac1-linux-receipts.test.ts`, tagged with the Linux criterion: the suite copies the package, replaces the Linux zip's
file name and SHA-256 with the macOS zip's in every file of the copy, writes the copy's own digest, installs it, and
builds on Linux, once with only the Linux zip fetched and once with the macOS zip fetched beside it. Both must be
BLOCKED, with a message naming Linux and x86_64 and the macOS zip's file name, and no import or export starts.

## The surface under test

The release package `deepbuild/game-project` in `packages/checks/game-project/` and its check `game.build`, run through
`judgeCheck` on an extension host with the real supervisor, through #5965's suite's helpers (`build`, `receiptOf`,
`checkoutOf`, the projects), imported read-only. `host.ts` opens its own host so it can install a package from any folder
and listen to the supervisor: each command line started, each step's stderr as the supervisor streams it (`output.stderr`),
and the file each `--export-…` run's command line names as its output, read when that run's wait returns.

## Readings of the wording

- **"Passes unchanged."** Every `*.test.ts` file of the three suites is as it was at the base `c045b57061` (`git diff`
  is empty for them), and every test they declare passes when the suite is run alone on Linux x86_64. A test that
  `scripts/known-failures.json` lists as `retired` is not counted: it no longer covers a criterion of its issue (the
  first draft's `5965/ac1-clean-build.test.ts` is one). The suites' helpers (`engine.ts`, `helpers.ts`, `projects.ts`)
  aren't tests, so the diff doesn't read them.
- **"With the same receipts."** The receipt macOS gives, field for field and in the same key order: `engine.version`
  `4.5-stable`, the same project, preset, inputs and steps (`import`, `export`, `scripts`, each `exit 0`). Only
  `engine.sha256` differs, since the Scope pins each platform's zip by its own SHA-256 from the fetch lock; the receipt
  holds the Linux row's.
- **"Each package's hash differing from macOS's only where the engine's export does."** Two hosts' packages can't be
  compared in one run, so this is read on Linux as: the package the check delivers, and its receipt's `sha256` and
  `bytes`, are exactly the bytes the engine's export step wrote. The check adds no difference of its own.
- **"An engine line."** A line of a step's stderr holding `ERROR`, as #5965's suite reads the engine's error lines.
- **"Listed as the engine's own, with the lane's reading that shows it."** The line's text appears verbatim (or with
  JSON or string escapes of quotes and backslashes undone) in a file of `packages/checks/game-project/`, the pinned
  entry's own lines, and in a file under `docs/evidence/6021/`, the lane's reading. A line held in one of the build's
  failure messages needs neither.
- **"A line that the sandbox causes."** The planted save is one: run bare by the suite, outside the sandbox, the
  engine's import saves the file with no error line naming it; in the sandbox the save is refused. If the bare run
  doesn't save cleanly, or the sandbox's refusal prints no line naming the path, the test stops `BLOCKED:`, since then
  no sandbox-caused line was read.
- **"The release's own unzip."** Not read: how the check unpacks is not observable through the check, so the tests read
  only what it gives. The suite's own unpacking of the Linux engine, for its bare runs, uses the host's `unzip`.
- **"Naming both."** The platform and the zip the pin names: one failure message holds `linux` and `x86_64` (or `x64`),
  any case, and `Godot_v4.5-stable_macos.universal.zip`. A message that names the Linux zip's file name names the
  platform by it, so the other reading, the two zips, passes too.
- **"Before the change."** The package as it was at the base `c045b57061`, read with `git archive` from this clone and
  installed from a temporary folder with its own digest.
- **"Byte for byte."** The receipt lines compared as strings. The engine's export may not be reproducible run to run,
  which a byte-for-byte receipt needs, since the receipt holds the package's hash. So the test first requires the
  receipt but for its package to be the same text (a wrong program fails here). Then it builds twice through the
  package as it was before. If those two receipts differ, the test stops `BLOCKED:`, naming both. Otherwise the receipt
  now must equal them byte for byte.

## What can't be proven as written

- **`#6021.3e1c0fb0`, "every #5965 and #5518 acceptance test passes unchanged".** At the base the suites' shared
  helper `tests/acceptance/5965/engine.ts` pins the macOS row (`pinnedEngine`), throws `BLOCKED` off macOS (`ownZip`),
  and runs the engine from a `.app` inside the zip (`engineBinary`). Every #5965 and #5518 test goes through it, so on
  Linux every one of them stops `BLOCKED` whatever the package does, and `ac1-linux-suites.test.ts` can't pass. The
  test files themselves would carry over, but the helpers must read the platform's pin and program first. They belong
  to blind suites the implementer doesn't edit, so that needs the owner's word or a blind redraft of #5965's suite. This
  suite holds the test as the criterion words it and doesn't stand in for those suites.
- **`#6021.acf7821e`** can be proven only if two clean builds of one checkout give the same package. Godot writes a
  fresh UID into the `.import` file of a texture that has none, and the clean build's project commits none, so the
  package may differ on every build. The test then reads `BLOCKED`, never `PASS`, and the criterion needs a ruling.
- **The two Linux criteria need Linux x86_64**, with the 4.5-stable Linux editor at
  `~/.deepbuild/fetched/godot/4.5-stable/Godot_v4.5-stable_linux.x86_64.zip`. The second planted-pin test also needs the
  macOS zip fetched there. Off that host, or without the file, every Linux test stops `BLOCKED:`, naming what's missing.
  The Proof puts them on the dispatched lane `ci/linux-x86-lane`, run at the owner's word; without its run they read
  INCONCLUSIVE.

## Twins

`twins.json` lists the one twin that can be written before the implementation exists:

- `writes-outside-on-linux` (`#6021.2da084f0`): the supervisor's Linux sandbox lets a run write anywhere (the
  helper's own `--plant-writes`). The planted save lands outside the run folder, so the second test of
  `ac2-linux-lines.test.ts` fails.

Every other twin edits `packages/checks/game-project/`, whose lines and `"digest": "d1:…"` line the implementation
changes. The implementer adds these, each with the package's digest line replaced by its own:

- for `#6021.3e1c0fb0`: the Linux entry names the macOS zip's path and SHA-256 (the Proof's planted pin), which fails the
  Linux clean build; the Linux receipt carries the macOS zip's SHA-256; a delivered package whose bytes differ from what
  the engine's export wrote (for example re-copied with one byte appended), which fails the receipt test; the Linux entry
  dropped altogether, which reads BLOCKED naming the platform and fails the clean build.
- for `#6021.2da084f0`: a reader that drops every Linux error line it doesn't know (for example any line that names a
  path outside the project), which passes the planted save; a Linux list that holds a sandbox line with no reading under
  `docs/evidence/6021/`, which fails the clean-build test if the engine prints that line there.
- for `#6021.acf7821e`: the macOS receipt changed in one byte that keeps the build passing, such as `engine.version`
  spelled `4.5.stable` on macOS, or the receipt's keys reordered (`project` before `engine`).

## How it runs

Build the workspaces once, then, on the Linux x86_64 lane and on a reference Mac:

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/6021/ --testTimeout=1800000 --hookTimeout=600000
```

`ac1-linux-suites.test.ts` runs each of #5965's and #5518's suites whole, in a vitest of its own with the real `HOME`.
That is why the folder runs alone and that file is slow. Each other file makes its own temp home and sets `HOME`, as
#5965's suite does. The pinned engines are cloned from the real `~/.deepbuild/fetched`, never downloaded. On macOS the
Linux tests, and on Linux the macOS test, stop with an error that starts `BLOCKED:`.
