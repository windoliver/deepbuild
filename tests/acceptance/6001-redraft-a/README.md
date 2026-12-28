# Acceptance tests for #6001, criterion 6: on #1069's levels the jumper plays as the merge base's does

Written blind for one criterion of issue #6001 ("Moving hazards for the jumper"), ID `#6001.b7067404`:

> On #1069's fixture levels, which declare no `hazards`, the jumper's tracks equal the merge base's byte for byte and
> it plays no copy

The job saw only the issue (no comments), the design sections it links and the base commit `03dd57e006`. No
implementation existed. It read no other checkout, branch, pull request or GitHub page. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft (design: Dogfooding).

## What was read

- The issue, as the job was handed it.
- `node scripts/design-section.mjs --issue 6001 --all`, which printed Check input: playtest: the jumper; Check input:
  playtest: the bots; Play interface `game.play@1`; Logic: preview; and Check input: playtest. Also
  `docs/technical-design.md` (Dogfooding), AGENTS.md and GLOSSARY.md.
- At the base, for call shapes only:
  - `tests/acceptance/1069`: README, fixtures, helpers, stage, ac2, ac3 and ac4, `lane.json` and `twins.json`.
  - `tests/acceptance/184/helpers.ts`: `driveBin`, `Replica`, `blocked`, `tempDir`.
  - `tests/acceptance/556/helpers.ts`: `Pool`, `openHub`, `pieceOf`.
  - `tests/acceptance/939/helpers.ts`: `none`.
  - The `twins/<name>/lines.json` form from `tests/acceptance/1832/README.md`, and other suites' line twins.
  - `tests/acceptance/2888/ac6-unedited.test.ts` and `307/helpers.ts`, for how a suite names the merge base.
  - `tests/acceptance/4370-redraft-amended`.
  - `crates/deep-logic/src/jumper.rs`, `play.rs` (the play reply) and `lib.rs`.
  - `crates/deep-replica/Cargo.toml` and `src/drive/play.rs`.
  - `crates/deep-show/build.rs`, which lays the player sets from git objects.
  - `scripts/lanes-lists.mjs` (lane files), `proof-change.mjs` (`criterionId`), `wait-ratchet.mjs` and
    `comment-ratchet.mjs`.

## Run them

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree
git fetch origin main                                                  # origin/main names the merge base
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/6001-redraft-a --testTimeout=1080000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6001-redraft-a/tsconfig.json
```

One file, `tracks.test.ts`, with two tests. `lane.json` makes the folder run alone, because it starts a hub and
`deep-drive` replicas and builds into `target/`.

- **Gate.** The replica runs on macOS only, as #1069's does. Off macOS, both tests fail `INCONCLUSIVE:` (from #184's
  `macOnly`) and never pass.
- **BLOCKED.** These fail `BLOCKED:`: cargo or git that can't run; no `origin/main`; a merge base that doesn't build.
- **No real waiting.** A second of play is 60 of its steps.

## How the merge base's tracks are obtained (this test's choice)

- **The merge base** is `git merge-base HEAD origin/main` in this checkout.
- **Its replica.** The test builds the merge base's own `deep-drive` (`cargo build --locked -p deep-replica --bin
  deep-drive --features env-plants`, the same build #184's `driveBin('debug')` makes) and starts it as a second
  replica. It builds in a clone, with its own target, in `target/acceptance-6001-base/` (*mine*):
  - The clone is `checkout/`: a `git clone --shared --no-checkout` of this repository's common git folder, checked out
    detached at the merge base. It shares the object store, so `deep-show`'s build finds the player sets the way this
    checkout's build does. It changes nothing in this repository.
  - The target is `target/`. When the folder is first made on macOS, its `debug/.fingerprint`, `debug/build` and
    `debug/deps` are seeded with `cp -cR` (APFS clones) from this checkout's `target/debug`. This happens before the
    checkout, so every source file of the clone is newer than every seeded output: cargo rebuilds each workspace crate
    and reuses only the registry crates.
  - Both persist between runs. A later run checks out the new merge base in the same clone, so only the files that
    changed get new times. Deleting `target/acceptance-6001-base` starts the folder over.
- **One check that the base build isn't stale.** If this checkout's `crates/deep-logic` or `crates/deep-replica`
  differ from the merge base's, the merge base's binary must not hash the same as this checkout's.
- **The comparison.** The playtest runs on this checkout through the hub, as #1069's suite runs it. Every jumper run's
  play call, as the playtest extension sent it to the replica (`piece` resolved to its body), is sent unchanged to the
  merge base's replica. The merge base's jumper ignores parameters it doesn't know. Two things must be equal:
  - the reply's `track`, the replica's hash of the recorded track;
  - every recorded entry, each serialized from the reply as JSON, in order and in number.

## The levels and runs

All are #1069's fixtures (`tests/acceptance/1069/fixtures.ts`), played through #1069's stage. That stage uses the same
piece, the same `courseInput`, 20 runs, seed 1069, 720 steps and the stuck rule.

- The gap course, jitter 0.
- The gap course again at jitter 15 (`JITTER`, #1069's), so the press delays drawn from the run's seed are compared
  too.
- The wide course (10.0 m gap, which #1069 plays only as a graph): the jumper finds no route there.
- The take-off course (0.2 m span, air 0), played by the real jumper.

None declares `hazards`. That is 80 runs. Each run's bot is `{jumper: {to: [the course's regions], skill: {jitter}}}`.

## The surface

The issue and design name: the jumper `{jumper: {to, every, skill, near, wait, budget}}`, the side form without
`hazards`, the playtest, a run's track, and the throwaway copies. They leave open where a run's count of copies is
read. **Names marked *mine* are this job's inventions**:

- **`copies`** (*mine*), in the replica's `play` reply (`deep-drive`, `{"call": "play", …}`): the number of throwaway
  copies of the piece's logic state that the run's bot played during the run. It is a whole number, and `0` when it
  played none.
- **`target/acceptance-6001-base/`** (*mine*): the merge base's clone and target, above.
- **`presses-a-step-late`** (*mine*): the planted twin, below.

## Criterion to tests

| Test | What it holds |
|---|---|
| `#6001.b7067404 … every jumper run's track equals the merge base's jumper's track for the same play call byte for byte` | For all 80 runs, the merge base's replica answers the same call `ok`, with the same `track` and the same entries |
| `#6001.b7067404 … the jumper plays no copy: every run's play reports copies 0` | For all 80 runs, the run's play reply holds `copies: 0` |

## Wrong programs

| Twin | What it is, and how the test fails on it |
|---|---|
| `presses-a-step-late` (`twins/presses-a-step-late/lines.json`) | The tracks test's twin. It edits one line of `crates/deep-logic/src/jumper.rs`, `self.press_at = Some(k + self.delay(k));` → `Some(k + 1 + self.delay(k))`. The result is a jumper that waits one step before every jump press on a level with no hazard, as a jumper that timed every link would. On the gap course, each run's first jump entry comes one step later than the merge base's. The test fails at `none(...)` for the criterion's reason, naming `the gap course run <i>`, the two track hashes and the first entry that differs. The press still falls within the coyote window, so the runs still cross. |

The twin is written against a base line, because no implementation existed. If the change rewrites that line, the
before lane reads the twin `BLOCKED`, naming `crates/deep-logic/src/jumper.rs`. It never reads a pass.

The copies test has no twin, because its wrong program (a jumper that plays copies on a level with no hazard) is code
that doesn't exist at the base. The merge base is its wrong program: it reports no `copies`.

## At the base (expected; not run by this job)

- **The tracks test passes on the merge base itself.** This checkout is then the merge base, so the two replicas play
  the same program and the source check is skipped. Its proof is the twin above. On a base without `origin/main` it
  fails `BLOCKED: git merge-base HEAD origin/main names no commit`.
- **The copies test fails at its assertion on the base.** No play reply has `copies`, so the list holds 80 lines such
  as `the gap course run 0: copies undefined`.

Not run here: everything. By the job's rules no cargo, vitest, replica or hub ran on this machine. The only checks
run were `tsc` over the folder, the comment ratchet, the wait ratchet and the twins lint. No reading of the suite's
time exists. The cold first run is a seeded rebuild of the workspace crates `deep-drive` links. Later runs rebuild
only what changed between merge bases.

## Not covered

- Levels with `hazards`, and the copy budget and its counts per link, which belong to the issue's other criteria.
- 120 Hz, which #1069's fixtures don't play.
- #1069's piece variants: the jump-dead piece and the twin whose rows are listed from step 1.
