# Acceptance tests for #6001, criterion 6: on #1069's levels the jumper plays as it did, with no copy

A blind redraft job wrote this folder. It covers one criterion of issue #6001 ("Moving hazards for the jumper"). Its
inputs were the issue (body only, no comments), the design sections the issue links, and the base commit
`03dd57e006`. The design sections were printed with `node scripts/design-section.mjs --issue 6001 --all`: Check
input: playtest: the jumper; the bots; Play interface `game.play@1`; Logic: preview; Check input: playtest. The job
also read `docs/technical-design.md` (Dogfooding) and AGENTS.md. No implementation existed. The job read no other
checkout, branch, pull request or GitHub page. The implementing agent doesn't edit these files. A dispute goes to a
blind redraft (design: Dogfooding).

| ID | Criterion |
|---|---|
| `#6001.b7067404` | On #1069's fixture levels, which declare no `hazards`, the jumper's tracks equal the merge base's byte for byte and it plays no copy |

## What was read at the base, for call shapes only

- `tests/acceptance/1069/`: README, `fixtures.ts`, `helpers.ts`, `stage.ts`, `ac2`, `ac3`, `ac4`, `lane.json` and
  `twins.json`. These hold #1069's fixture levels and the playtest input it plays them with.
- `tests/acceptance/184/helpers.ts`: `Replica`, `driveBin`, `blocked`, `macOnly` and `none`.
- `tests/acceptance/556/helpers.ts`: `Pool`, `openHub` and `pieceOf`.
- `tests/acceptance/190/helpers.ts`: `baseBin`, which builds at the merge base from `git merge-base HEAD main`.
- `tests/acceptance/1832/README.md`: the line form of a twin.
- `crates/deep-logic/src/jumper.rs`: the jumper's press delay, `Jumper::delay`.
- `crates/deep-logic/src/play.rs`: the play reply's `track` (the SHA-256 of the entries' JSON bytes) and `entries`.
- `crates/deep-replica/src/deep_drive.rs`: `deep-drive` runs on macOS only.
- `crates/deep-show/build.rs`: it reads the player bytes from git, so a build needs a git checkout, not an archive.
- `packages/checks/playtest/run.ts`: the play call the playtest makes for a run.

## Run it

```sh
npm ci && npm run build --workspaces                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/6001-redraft-b --testTimeout=1200000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6001-redraft-b/tsconfig.json
```

The suite has one file, `no-hazards.test.ts`, with two tests. It builds:

- `deep-drive` with `env-plants` from this checkout, through #184's `driveBin` (by way of #1069's `stage`). This is
  the build #1069's and #556's suites use, so its cache is usually warm.
- `deep-drive` with the same arguments at the merge base, into `target/acceptance-6001b-base`. This honors
  `CARGO_TARGET_DIR`. The first run there is a cold build, and later runs are warm.
- #416's assembler and `deep-logic`, as #1069's helpers build them for its piece.

`lane.json` sets the folder alone. It starts a hub with the playtest extension (`packages/checks/playtest`) and four
`deep-drive` replicas: two at the change and two at the merge base. Nothing waits real time.

**Gates.**

- Off macOS, `deep-drive` exits, and #1069's `stage` fails the suite `INCONCLUSIVE:` first. It never passes there.
  The issue's "Runs on: Spark" can't hold for this criterion until the replica plays on Linux.
- If cargo or git can't run, the merge base can't be found, or `deep-drive` doesn't build at the merge base, the test
  fails `BLOCKED:`, naming the cause.

## How the merge base's tracks are obtained (decided here)

1. Take the merge base from `git merge-base HEAD main`, run in this checkout.
2. Check it out in a shared clone at a fixed path, `$TMPDIR/deepbuild-6001b-base-<sha256(checkout path), 8 hex>`:
   `git clone --shared --no-checkout <this checkout's git common dir>`, then `git checkout --force --detach <rev>`.
   - It is a clone, so `crates/deep-show/build.rs` can still read the player bytes from git.
   - The path is fixed, so the base target stays warm between runs.
   - It is outside the checkout, so the checkout's `.cargo/config.toml` doesn't apply to it.
   - The clone stays after the run. Delete the folder to reclaim the space.
3. Build `deep-drive` there with `cargo build --locked -p deep-replica --bin deep-drive --features env-plants`, with
   `CARGO_TARGET_DIR=target/acceptance-6001b-base`.

Next, the change's playtest plays #1069's levels through the hub, with #1069's input. Each jumper run's play call is
then played again, as the change's playtest sent it, on that base `deep-drive`. The only difference is that the
piece's body is put back in. Both replicas play the same seed, bot, span, play interface and piece, so the base reply
is the merge base's track for that run.

"Byte for byte" is read two ways, and both must hold:

- the two `track` hashes are equal, and each is the SHA-256 of the entries' serialized bytes;
- the parsed `entries` are equal.

A difference names the level, the run, its seed, both hashes, the entry counts and the first entry that differs.

## The levels (#1069's fixtures, as #1069's suite plays them)

Each level plays 20 runs at seed 1069 (run i's seed is hash(1069, i)) over a span of 720 steps at 60 Hz:

- **The gap course at jitter 0**: `courseInput` with its three regions, the stuck rule and three goals (#1069's
  criterion 2).
- **The gap course at jitter 15**: goal `gap` alone, no stuck rule (#1069's criterion 3).
- **The take-off course** (#1069's criterion 4).
- **The wide course**: #1069 used it for the graph only.

On the take-off and wide courses the jumper's graph has no link to the region. It writes no entry at the change or at
the merge base, so their tracks hold no entries. Only the gap courses must show entries written by the bot, which
guards against a jumper that doesn't play at all.

## The surface, and the names that are mine

The issue names the jumper's tracks, its copies, the merge base and #1069's levels. It doesn't name where a run shows
its copies. **The names below are mine.** Each is the smallest these tests need, and the implementer builds exactly
these, or a dispute goes to a blind redraft:

- **`copies`** (*mine*): a field of the replica's `play` reply whenever its bot is the jumper. It is a list with one
  item for each link before which the jumper played copies: `{step, link, count}`.
  - `step`: the step it started the link.
  - `link`: the link's index in the jumper's graph (`jump_graph`'s `links`).
  - `count`: the copies it played for that link.
  - The list is `[]` when the jumper played no copy. A play with no `copies` field doesn't pass: nothing missing
    passes.
  - Criterion 4's "naming the link and the count" reads naturally from the same items, but this suite doesn't test
    that.
- **`waits-a-step-each-jump`** (*mine*): the planted twin, below.
- **The fixed base path** `$TMPDIR/deepbuild-6001b-base-<8 hex>` and the target `target/acceptance-6001b-base`
  (*mine*).

## Tests

| Test | What it holds | On the base (`03dd57e006`, or any merge base) |
|---|---|---|
| `#6001.b7067404 on the gap course at jitter 0 and 15, the take-off course and the wide course, each of the jumper's 20 runs records a track equal byte for byte to the one the merge base's replica records from the same run` | Each of the 80 jumper runs at the change, played by the playtest through the hub, records the track that the merge base's `deep-drive` records from the same play call. Every gap-course run holds entries from the bot. | **Passes.** The change is the merge base, so both builds are one tree. Its proof is the twin. |
| `#6001.b7067404 on the gap course at jitter 0 and 15, the take-off course and the wide course, the jumper plays no copy in any of its 20 runs: each run's play lists its copies, and the list is empty` | Each of the 80 jumper runs' replies at the change holds `copies: []`. | **Fails** at its `none` assertion for every run: `its play lists no copies (copies is undefined; the reply holds ok, roamer, steps, …)`. The base reports no copies. |

## Planted twin

`twins.json` names one twin under `#6001.b7067404`: `twins/waits-a-step-each-jump/lines.json`, in #1832's line form.

- **The edit.** It changes one line of `crates/deep-logic/src/jumper.rs`, the end of `Jumper::delay`:
  `(h64(&bytes) % (self.jitter + 1)) as i64` becomes `... as i64 + 1`.
- **Why it is a wrong program.** On a level with no hazards, this jumper waits one step before starting each jump
  link, as a jumper that timed every link would. Its press still falls inside the 7-step coyote window, so its runs
  still cross. Only its track changes.
- **Expected failure.** The first test fails at its `none` assertion, for the criterion's own reason. Every run of
  both gap courses reads `its track … differs from the merge base's …, first at entry k`, and entry k is the jump
  press, one step later at the change. The take-off and wide courses still match, since they hold no entries.
- **Does it apply?** The edited line is in the jumper's press timing, which the issue's scope doesn't change. If the
  change rewrites that line anyway, the twin reads `BLOCKED before:` in the lane and has to be redrafted.

No twin can be planted for "plays no copy": in line form it would need lines from a copying jumper that doesn't exist
yet. The base is that test's wrong program, since it reports no `copies`.

## Checked here, and not run

Run on this machine: `tsc --noEmit -p tests/acceptance/6001-redraft-b/tsconfig.json` (passes),
`node scripts/comment-ratchet.mjs` (PASS) and `node scripts/wait-ratchet.mjs` (PASS). `node scripts/twins-lint.mjs`
lists only other suites' whole-file twins. Its file listing doesn't reach this untracked folder.

Not run, by this job's rules:

- vitest on this suite, so no test has passed or failed here;
- any cargo build;
- the twin;
- the base failure. A coordinator takes that reading.

Not timed: how long the cold build at the merge base takes.
