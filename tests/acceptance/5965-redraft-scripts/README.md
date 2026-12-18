# Blind redraft for #5965: the scripts step

Written blind from issue #5965 as amended on 2026-12-17, the design section it links (Blueprints), `AGENTS.md` and
commit `4a8620a035`, which is `3849737f5f` with the first draft's suites `tests/acceptance/5965/` and
`tests/acceptance/5518/`. No implementation was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| Criterion | Test |
|---|---|
| `#5965.fd4b8913` clean build | `ac1-clean-build.test.ts`: PASS, the receipt whole with `import`, `export` and `scripts`, each `exit 0`, the package by its hash and alone in an empty folder, the checkout's file hashes |
| `#5965.e80465a7` a script nothing loads | `ac6-scripts.test.ts`: FAIL at `tools/stray.gd`, line 7, with import and export `exit 0` and no package; then PASS for a project with an autoload, a global class and an enabled editor plug-in |

The first draft's `ac1-clean-build.test.ts` tests the old wording (`#5965.6ad62955`); this suite's file tests the
amended one.

## The surface under test

The first draft's, through its helpers: `judgeCheck('game.build', spec, { checkout, deadline })` with
`build: { project: 'game', preset: 'pack' }` on an extension host with the real supervisor, which installs and loads
`deepbuild/game-project` from `packages/checks/game-project/`. The receipt is `result.readout[0]`; failures are read
from `result.failures[].message`.

These tests read the issue so:

- A step is named `scripts` in the receipt, as the Scope names it, after `import` and `export`.
- "Naming its file and line" is a failure message holding the script's path in the project, `tools/stray.gd`, with
  the line at most 12 non-digit characters after it.
- For the script nothing loads, the criterion says only that import and export exit 0, so the scripts step's `ended`
  isn't read; it must be in the receipt, third, since it is the step that reads the script.
- "Passes with all three steps" is a PASS whose receipt lists `import`, `export` and `scripts` in that order; how
  each ended isn't read.
- "Nothing loads" means no scene, script or setting of the project names the file. In the passing project
  `tally.gd`, which names the autoload `Score` and the global class `CrateKind`, is also loaded by nothing, so only the
  scripts step reads it.

## The fixtures against the engine

Each was run by the pinned engine itself at the base, without the extension, outside the sandbox, in one temp home:
import, then `--export-pack`, then each committed script loaded in the same folder by a main loop script given the
paths, from its `_initialize`, once the import's class cache and the project's autoloads are in place.

- The small project prints no error line in any of the three.
- With `tools/stray.gd` added, import and export exit 0 with no error line and write a package; only the loads report
  `res://tools/stray.gd:7`, a parse error.
- The passing project prints no error line in any of the three. Loaded before the autoloads exist, from the main
  loop's `_init` or one by one with `--check-only`, `tally.gd` fails at `res://tally.gd:5`: `Identifier not found:
  Score`.
- The enabled plug-in calls only `EditorPlugin`'s own methods. It loads with no error line in both of those orders,
  as one that calls the editor's interface singleton also did.

## How it runs

Build the workspaces once, then:

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/5965-redraft-scripts --testTimeout=1800000 --hookTimeout=600000
```

Each file makes its own temp home, as the first draft's do. Without the pinned engine in `~/.deepbuild/fetched`, or
off macOS, every test stops with an error that starts `BLOCKED:`.
