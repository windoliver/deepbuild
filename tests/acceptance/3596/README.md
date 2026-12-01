# Blind acceptance tests for #3596: a good first setup doesn't read as broken

Written blind by the job that sees only the issue, the design and the base commit, `91f756592`. No fix existed when
these were written and none was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What this job read

- #3596 whole, and the two design sections it links, "How it installs" and "Hooks are evidence, not a state machine"
  (`node scripts/design-section.mjs --issue 3596 --all`), AGENTS.md and GLOSSARY.md.
- At the base, as surfaces only: `packages/hub/src/{doctor,canvas-doctor,service,setup,plant,paths}.ts` and
  `packages/cli/src/main.ts` (where the doctor looks for the canvas binaries and the login service's file, how a
  planted program is selected, when the first command sets up, what `deep --help` prints), and the suites whose helpers
  are imported unchanged: `tests/acceptance/26/`, `806/`, `2898/`, `668/`, and `668-redraft-1713/`, `1334/`, `140/view/`
  for form.

## Files

| File | Criterion | Imports |
|---|---|---|
| `ac1-canvas-not-checked.test.ts` | AC1 `#3596.7f33b7ec` | #806's home and hub |
| `ac2-canvas-fails.test.ts` | AC2 `#3596.8908dd07` | #2898's `callsWorld` (a hub whose record holds a `doc.patched`), #806's home and hub |
| `ac3-service-warns.test.ts` | AC3 `#3596.043917ae` | #26's home and environment |
| `ac4-service-fails.test.ts` | AC4 `#3596.5b3043ec` | #26's home and environment |
| `ac5-first-command.test.ts` | AC5 `#3596.52b5aa54` | #668's home, checkout, `deep`, snapshots |
| `ac6-exit.test.ts` | AC6 `#3596.12a6dd91` | #668's home, checkout, `deep` |
| `helpers.ts` | the checks each file shares | #26's `run` and `childEnv` |
| `fixtures/launcher.mjs` | the service manager's stand-in behind `DEEP_HUB_LAUNCHER` | |
| `lane.json` | alone, binary | |

AC7 `#3596.5f29e34f` has no file here. Its proof is `tests/acceptance/668-redraft-1713/` passing, both tests, with its
planted doctor `not-checked-exits-0` no longer INCONCLUSIVE. That suite was written for this criterion's words and
nothing here repeats it.

Every test runs the built CLI (`packages/cli/dist/main.js`) with `HOME` in a folder of its own under `/tmp`, reads
`deep doctor --json`, `deep --help`, `deep status`, `deep setup` and `deep setup --undo`, and stops what it started by
PID.

## How each criterion is read

1. **AC1.** A hub started in a fresh home, its record read through `events.read` and holding no `doc.patched`; the
   canvas target (the seam below) an empty folder. `canvas.gpu`, `canvas.headless` and `canvas.verdict` must each be
   listed once with code `not_checked` and level `skip`, and a fix that holds a `cargo build ...` command in backticks.
2. **AC2.** Three readings. (a) #2898's world, whose first session draws a document with `deep_show`, so the record
   holds a `doc.patched`; the target empty: `canvas.gpu` must fail naming `deep-gpu`, `canvas.headless` must fail naming
   `deep-canvas-render`, and `canvas.verdict` must fail. (b) No `doc.patched`, the target holding `debug/deep-gpu`
   only: `canvas.headless` fails naming `deep-canvas-render`, `canvas.verdict` fails. (c) The target holding
   `debug/deep-canvas-render` only: `canvas.gpu` fails naming `deep-gpu`, `canvas.verdict` fails. "Naming the binary"
   is read on the item's evidence. The built binary is a stand-in that reads its input and exits 1, so its own item's
   reading is not judged.
3. **AC3.** No `~/.deepbuild/versions`. The login service's file, written as the base's service code writes it (the
   plist on macOS, the systemd user unit elsewhere), runs `node <checkout>/packages/cli/dist/main.js hub run`, where
   `<checkout>` is a git repository with one commit made under the test's folder. `hub.service` must be listed once at
   level `warn`, its evidence must hold "the hub runs from this checkout; moving or deleting the folder stops it"
   word for word, and its fix must name at least one `deep` command, each one listed by `deep --help` run in the same
   home. A command in backticks is read with its second word (`deep hub promote` is listed only if a `deep hub` usage
   line holds `promote`); a `deep <word>` outside backticks is read by its first word.
4. **AC4.** `~/.deepbuild/versions/<commit>/` with `bin/deep` and `build.json`, and `versions/current` linked to it.
   With the service running the checkout's CLI, `hub.service` must be at level `fail` with a fix read as in AC3. With
   the service running `~/.deepbuild/versions/current/bin/deep hub run`, it must be at level `ok`.
5. **AC5.** Two homes of #668's, each with the launcher stand-in.
   - *Neither record, no `claude-hooks.json`*: `~/.deepbuild` made by hand, empty. The first `deep status` in the
     fixture checkout must leave `setup-finished.json` and `claude-hooks.json`, DeepBuild's PreToolUse entry in
     `~/.claude/settings.json`, a call to the launcher, and a hub answering. Then `deep setup --undo` must exit 0 and
     leave neither setup record and no `claude-hooks.json`, and the next `deep status` must set up again, read the same
     way.
   - *`claude-hooks.json` there*: `deep setup` (exit 0, else BLOCKED), its hub stopped by PID, and
     `setup-finished.json` removed by hand, which leaves setup's own `claude-hooks.json`. `deep status` must write
     neither setup record, make no call to `launcher`, `launchctl` or `systemctl` (each stand-in logs its calls), and
     change no file of setup's. "A file of setup's" is every path under the home but `.cache`, sockets, PID, lock and
     log files, and whatever sits two or more levels under `~/.deepbuild` (the record, evidence, wiki, logs).
6. **AC6.** `deep setup` in #668's checkout (exit 0, else BLOCKED), the hub answering, the target empty.
   `deep doctor --json` must read the three canvas items as AC1 does and `hub.service` at level `warn`; an item other
   than those failing makes the test INCONCLUSIVE, naming it, never a pass; otherwise the exit must be 3. A second run
   with the target holding `debug/deep-gpu` only must hold a failed item beside one not checked (else INCONCLUSIVE),
   and both runs' exits must be the rule's: 1 with a failed item, else 3 with one of code `not_checked`, else 0,
   whatever warns. `docs/technical-design.md` must hold, in one paragraph, that `deep doctor` exits 1 when an item
   failed, else 3 when one wasn't (or not) checked, else 0, and in it the words "a warning changes neither".

## Planted wrong programs the implementer adds

Each is selected as the others are, `DEEP_HUB_PLANT=<name>` read through `packages/hub/src/plant.ts`, set on the
`deep` command the test runs (the hub a test started earlier runs without it). A name `plant.ts` doesn't list makes the
command throw "names no planted program", which each planted test reports as BLOCKED, as at the base.

| Plant | What the planted program does | Test it must fail |
|---|---|---|
| `canvas-missing-never-fails` | The doctor never fails a missing canvas binary: `canvas.gpu` for a missing `deep-gpu` and `canvas.headless` for a missing `deep-canvas-render` read `not_checked` at level `skip` whatever the record holds and whether or not the other binary is built, and `canvas.verdict` follows them as it does for the right doctor. | AC2's planted test: in each of the three readings the check must report "`<item>` must fail" for each missing binary's item. |
| `service-never-fails` | The doctor's `hub.service` never reads `fail`: where the right doctor fails it, with a promoted build the service doesn't run, it warns as it does while no build was promoted. | AC4's planted test: the check must report "hub.service must fail". |
| `first-command-sets-up-over-hooks` | The first `deep` command sets up whenever neither setup record is there, with `~/.deepbuild/claude-hooks.json` there too: it runs setup's steps as in a home with nothing. | AC5's planted test: with `claude-hooks.json` there, the check must report a setup record written, the login service called or a file of setup's changed "over claude-hooks.json". |

## The seam these tests need: `DEEP_DOCTOR_CANVAS_TARGET`

At the base the doctor looks for `deep-gpu` and `deep-canvas-render` only under the `target/` of the checkout its own
module sits in (`packages/hub/src/canvas-doctor.ts`, `built`: the newer of `target/release/<binary>` and
`target/debug/<binary>`). No surface arranges "neither built" or "one built" there without deleting or moving a
developer's real builds, which these tests never do, and a copy of the checkout's built packages was judged too
fragile (15 modules read files beside the checkout, and setup reads `target/debug/deep-hook`).

So the tests set a variable only tests set, beside the existing `DEEP_DOCTOR_CANVAS_FAULT`:

- `DEEP_DOCTOR_CANVAS_TARGET=<folder>`: the doctor's canvas items look for `<folder>/release/<binary>` and
  `<folder>/debug/<binary>` in place of the checkout's `target/`, for both binaries, and for "is either built" too.
  Unset, nothing changes.

It must reach the doctor only. The hub's canvas core (`deep-show`) keeps reading the checkout's `target/`, which AC2's
first reading needs to draw its document. At the base the variable is read by nothing, so the canvas readings there are
the real `target/`'s.

The record's `doc.patched` needs no seam: AC2 gets a real one through #2898's world.

## How to run

As `tests/acceptance/668-redraft-1713/` and `tests/acceptance/2898/` are run, after the builds they name:

```sh
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
cargo build --locked -q --bin deep-show
npx vitest run --root tests/acceptance/3596 --no-file-parallelism
```

`deep-hook` is what setup's entries and #2898's world run; `deep-show` is the canvas core AC2's document is drawn
with. Neither `deep-gpu` nor `deep-canvas-render` needs building. It starts no agent and spends nothing. Folders go
under `/tmp/dh668-*`, `/tmp/dh806-*` and `/tmp/dh26-*`; the real `~/.deepbuild`, `~/.claude`, the service manager and
the checkout's `target/` are never written by a test (cargo writes `target/` in the build step). `lane.json` names no
slow or timed file: no run of these files has been recorded, and none reads a clock.

## What this job was unsure of

- **The build command.** AC1 accepts any `cargo build ...` command in backticks as "the build command", since the
  issue doesn't say whether one command builds both binaries.
- **Where "says" is read.** AC3 reads the sentence in `hub.service`'s evidence, word for word and unbroken. A doctor
  that puts it in the fix, or puts a path inside it, fails.
- **A checkout under `/tmp`.** AC3's and AC4's checkout is a git repository under the test's temporary folder, as
  #1334's doctor test has it. The base reads it as a checkout, since it looks for `.git` before it asks whether the
  path is temporary. #3596's Decision needed asks whether a program in a temporary folder or a worktree should fail
  regardless; if the owner says it should, AC3 as written can't pass and needs a redraft, and AC6, like
  `668-redraft-1713`, can pass only from a plain checkout, since `deep setup` there writes a service that runs this
  checkout's CLI.
- **`deep hub promote` in `deep --help`.** The issue says `deep --help` doesn't list it, and the base's usage list
  holds a `deep hub promote <build folder>` line. The tests read whatever `deep --help` prints in the run, so they hold
  either way, and AC4 may pass at the base on its right-doctor test.
- **AC2 at the base** passes or fails with what the developer's real `target/` holds, since the seam isn't read there;
  The three planted tests are BLOCKED at the base, where `plant.ts` lists none of the three names.
- **Exit 0.** No run here reaches exit 0: with no app running `app.notifications` reads not checked, so the rule's last
  row is judged only if a run ever holds no failed and no unchecked item. The base's exit also counts the code
  `statusline_shadowed` as not checked; these tests count `not_checked` only, as `668-redraft-1713` does.
- **What a first command that runs no setup may write.** AC5 holds every top-level file of `~/.deepbuild` and
  everything else under the home unchanged across that `deep status`. If the right `deep status` writes a file of its
  own there with no hub running, that reading is too strict.
- **Linux.** #668's home was written for macOS, where its `launchctl` stand-in starts the hub. AC5 and AC6 use the
  `DEEP_HUB_LAUNCHER` seam with `fixtures/launcher.mjs` instead, which starts the service definition's program on
  either platform and records its PID where #668's cleanup stops it. Nothing else of #668's home was checked on Linux.
- **#1455's AC4 and #2121's sync tests**, which the issue's Decision needed names, are not redrafted here.
