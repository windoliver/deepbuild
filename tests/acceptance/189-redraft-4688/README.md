# #189: the budgets criterion, redrafted blind under #4609

This folder proves one criterion of #189, **#189.9badbff7**: "Budgets, on the reference Mac in the local preflight,
compared with the merge base: opening a save of 48 written pages of a 32 MiB memory takes under 50 ms; logic.layout
over one fixture save and 60 steps under 2 s; re-deriving the lab's 1,800-step save under 5 s; a migration of 32 MiB
under 1 s; and a piece without saves gains no work per frame". It is judged by the timing rule of #4609: a run counts
by the cores the machine left idle over it, never by the one-minute load.

## What I read

The issue's body, #4609's body and the criterion; `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we
know version 0 works) and `docs/parallel-proof.md`; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`fingerprint`); the logic module's runner `crates/deep-logic` (its JSON-lines calls `check`, `bake`, `open_save`,
`layout`, `view` and `frame`, and `saves.rs`, `saves/layout.rs`, `checks/layout.rs`, `piece.rs` for the save file,
the state layout, logic.layout and migrations); `crates/deep-show` (`run`, the `logic` and `open_save` calls, and
`physics/saves.rs` for the app's saves of a document with worlds and the re-derivation); and, for conventions only,
the suites `tests/acceptance/534`, `182`, `1920`, `1830-redraft-4609`, `4609` and `1832` (the line form of a twin).

## How to run it

```
npx vitest run tests/acceptance/189-redraft-4688
```

The folder builds what it drives from this checkout before its tests: `cargo build --locked --bin deep-logic`, then
`cargo build --locked -p deep-show --bin deep-show` and `cargo build --locked -p deep-show --bin deep-show --features
test-physics-rapier-patch-drift`, each copied out of `target/debug` as it is built. Its four tests run in one file,
one after another, so no build or other test of the folder runs while one is timed. It runs alone (`lane.json`).

## The surfaces

- **The dungeon** (`programs.ts`, `budgets.test.ts`): one logic item, assembled here as WebAssembly bytes, with a
  32 MiB memory (512 pages), its state layout `{"name":"dungeon","version":1}` at its immutable global `layout_at`, and
  the writes `request`, `gold`, `floor`, `dealt` and `roster` (12 i32). Step k writes an i32 into page (k mod 47) + 1,
  so after step 46 pages 1 to 47 hold a nonzero byte, and page 0 holds the layout bytes and the write region: 48 written
  pages. It writes 1 into `request` at step 1,799, so `deep-logic`'s `bake` of 1,801 steps saves slot 1 at step 1,800.
  The setup checks the save holds a 32 MiB memory as 48 pages, reading the save file's state as `saves.rs` lays it out.
  The damage fix is the same program with `dealt` = 3k instead of 2k and the same layout bytes. The grown program has a
  48 MiB memory and the layout `{"name":"dungeon","version":2}`, and declares a migration from the save's layout,
  content and module set (read from the save's header) by a migration program that copies the old memory and globals
  into the new block.
- **The lab** (`lab.ts`): a scene with a world `lab` (a floor and a character body `hero` standing on it, 60 Hz) and a
  logic item `keeper` at 60 Hz that reads `lab.hero.grounded` and writes 1 into `request` at step 1,799. `deep-show run`
  of the full set presents it and runs its `logic` call for 1,801 steps with a saves folder, which writes slot 1's save
  at step 1,800 with the world's state and the input track. The build with `test-physics-rapier-patch-drift`, whose
  physics implementation differs (so its runtime digest differs) with the same layout, content and module set, opens
  that save with `open_save`, which re-derives it.

## Expected values and how each is read

| Leg | Limit | The reading of one run |
|---|---|---|
| Opening the dungeon's save, under the program that wrote it | 50 ms | `open_save`'s `open_ns`, the mean over the opens in the run (at least 3, and until the run has lasted 300 ms); each must open `straight` |
| logic.layout, the damage fix against the save, `steps` 60, `same` [roster, gold, floor] | 2,000 ms | the wall time of the `layout` call, the mean over the calls in the run (until 300 ms); each must read PASS |
| Migrating the 32 MiB save to the 48 MiB layout | 1,000 ms | `open_save`'s `migration.ns`, the mean over the opens in the run (each from a fresh folder holding only the old save, until 300 ms); each must open via `migration` |
| Re-deriving the lab's step-1,800 save | 5,000 ms | `open_save`'s `rederive_ns` in the drift build, one `deep-show run` a run, each from a fresh copy of the saves folder; it must open `rederived` |
| A piece without saves, per frame | no work | 120 frames (`play: true`) of a `view` of the dungeon without `saves`: every frame's `saves_ns` is 0, and the frames step it |

Each timed leg is one warm-up run, not judged, then five runs, each passed to `judgeLimit` with `limit`, `runs`,
`fingerprint()`, `loads` (the one-minute load at each run's start and end) and `idle` (`idleSince(idleMark())` over
each run). Every run lasts well over 100 ms: the logic legs repeat their operation inside one run until it has lasted
300 ms and divide, and a re-derivation run is a whole `deep-show run` process.

**The load is pinned.** `helpers.ts` plants the one-minute load at the core count plus 7.25 in the test's own process
(`os.loadavg`, then `syncBuiltinESMExports`) before `scripts/benchmark.mjs` is imported, unless the load it reads is
already above the cores. `os.cpus()` stays the machine's, so `idle` is real. A judge that decides by the load reads
every run loaded; one that decides by `idle` does not.

**Verdicts.** PASS passes. FAIL fails. INCONCLUSIVE fails the test when every run left a core or more idle and the
machine is a fit reference Mac; otherwise it skips, with a message that starts `INCONCLUSIVE`. Whether the machine is
fit is asked of `judgeLimit` itself: five runs of 0 against a limit of 1, with this machine's fingerprint, the runs'
own `idle` readings and a load of 0 for each, so the question is about the machine alone. Off macOS the tests skip
`INCONCLUSIVE` before building anything, since no other host is a reference Mac.

## The wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` so it reads a run as loaded when its
one-minute load at start or end is at or above the core count, and ignores `idle`. Under it each test's runs read
INCONCLUSIVE beside the planted load while the fitness question (a load of 0) still reads PASS, so on a fit reference
Mac with idle cores each test fails at its own `expect` on the verdict.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The export holds main after #189 landed, so there is no merge base without
  saves to build here. Each budget is judged as an absolute limit on this checkout by `judgeLimit`, as the brief
  asks. "Gains no work per frame" is read as the logic module's own count of the time it spends on saves in a frame,
  `saves_ns`, which is 0 on every frame of a piece without saves.
- **Opening** is timed by the logic module's own `open_ns`: finding the slot's save, reading it back whole, checking
  its binding, and loading its pages into fresh instances. Checking the piece and playing on are not opening.
- **A migration** is timed by its own `migration.ns`: writing the old block, running `migrate` under its budget, and
  reading the new block. Checking the piece and writing the new save are not the migration.
- **logic.layout** is timed from outside as the whole check, since it is a check's cost.
- **Re-deriving** is timed by `rederive_ns`, from the open's start until the re-derived save is written, which
  includes replaying the save's track from step 0 headless.
- **The lab's logic** reads the world but writes only its save request, so its state replays the same under the drift
  build and the re-derivation opens the new save rather than stopping at the notice.

## What this suite does not prove

- That these budgets hold against a build from before #189: no such build is timed.
- The 600 steps after the re-derivation, the notice's text, and the other criteria of #189: they are not this
  criterion's.
- A remap table: the migration timed here moves memory and globals but takes no remap table.
