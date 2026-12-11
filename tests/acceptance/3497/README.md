# Acceptance tests for #3497: the plain words lane's run reaches every state and every flag

Written first and blind, at base commit `6ce58701fd` (origin/main), from issue #3497, the design's "States people see",
"What a person reads on a plain surface" and "Dogfooding", and the base. The implementing agent does not edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## How to run

On a Mac (the replica draws on macOS only; `onMac()` stops BLOCKED elsewhere), with Node 24 first on `PATH`, `npm ci`
done and `packages/cli/dist` built (the lane prints `deep` from it):

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3497
node node_modules/typescript/bin/tsc -p tests/acceptance/3497/tsconfig.json
```

Set `DA3497_SHOWN=<folder>` to keep each shown run as `<folder>/<name>.txt`; every test prints its run to stdout
either way.

**Five lane runs in all**: one with no plant (`states.test.ts`'s `beforeAll`, shared by its first two tests) and one per
plant (`run-without-invalid`, `run-without-unpushed`, `merge-base-sentences`, `blocked-row-pr`). The lane runs exactly
as `scripts/lanes.mjs` lists it, through `lane()` from `tests/acceptance/1348/helpers.ts` (each command in order from
the repo's root, `DEEP_PLAIN_WORDS_DUMP` naming a fresh file, `DEEP_HUB_PLANT` set or unset). Its first command builds
the replica with cargo, so the folder runs alone (`lane.json`). With the replica already built, a run takes seconds (the
base's took 3 to 7 s in #3496's runs); each test waits at most 18 minutes, inside the folder's 20-minute cap. In a
worktree under `deepbuild-core/.claude/worktrees/` the parent checkout's `.cargo/config.toml` makes `cargo build
--locked` refuse; run the suite in a clone outside it.

## The contract

Everything #1348's and #3496's READMEs set for the lane and its dump holds (`shown` with `surface`, `text` and, on the
page, `row`; `rows`; one output line per failing string holding the string and the plain word). This issue adds:

1. **The run.** The lane's run with no plant draws, on the page (the sidebar's rows), at least one row in each of the
   fifteen states of States people see (`queued`, `working`, `says done`, `PASS`, `sent back`, `BLOCKED`, `INVALID`,
   `INCONCLUSIVE`, `needs you`, `stale`, `quiet`, `stuck`, `flagged`, `finished`, `running`) and at least one row with
   each of the five flags (`interrupted`, `retrying`, `repeating`, `watch-only`, `unpushed`), and the lane exits 0 on
   it. A row in a state shows its word in one of its page strings, as the app draws it in English (the base's
   `rows.rs` puts it in the row's name); a flagged row shows `<flag>:` in one of its page strings (the base draws
   `<code>: <text>`).
2. **The dump** adds two objects beside `shown` and `rows`:

   ```json
   {
     "states": { "queued": ["<row id>", ...], "working": [...], ..., "running": [...] },
     "flags": { "interrupted": ["<row id>", ...], ..., "unpushed": [...] }
   }
   ```

   `states` has a key for every word of the app's own table (`crates/deep-app/src/states.rs` `TABLE`), `flags` one
   for each of the five flags, each a list (empty when no row reached it) of the ids of the rows that reached it. Each id
   is the `row` of the page strings `shown` holds for that row.
3. **The lane fails a state or a flag its run doesn't reach**, exiting non-zero and printing a line that starts with
   `FAIL` and holds the state's word or the flag's code in double quotes, such as `"INVALID"` or `"unpushed"`. It reads
   the states from the app's table, so a state added later can't go undrawn.
4. **Plants, selected by `DEEP_HUB_PLANT`**, in a test build only (the hub's `Plant` list in
   `packages/hub/src/plant.ts`, or the app's `plain::planted` under `env-plants`, whichever program the change makes
   write the row), each changing only what it names; the rest of the run is drawn as without it:
   - `run-without-invalid`: the run holds no INVALID session. The dump's `states.INVALID` is `[]`.
   - `run-without-unpushed`: no row of the run has the unpushed flag. The dump's `flags.unpushed` is `[]`.
   - `merge-base-sentences`: the stale row's sentence and the unpushed flag's words are those the issue quotes from
     main at `e34816f67`: the stale row's why is exactly `its verdict is on a commit that has moved since`, and the
     unpushed flag's text is `<n> commit[s][ on <branch>] on no remote branch`, as `packages/hub/src/status.ts` wrote
     it there. Best planted where the change writes those sentences (`say` and `row-sentences.json`'s `moved_commit` and
     `unpushed_*` templates), so the plant swaps the sentences and nothing else.
   - `blocked-row-pr`: the run's BLOCKED row's own sentence (its why) is exactly `PR #12 is ready for review`.

### How "the merge base's sentences" is read

The issue was read at `e34816f67`, before #3498 reworded the row sentences. At this base `moved_commit` already reads
"its result is for a saved change, and the work has changed since" and the unpushed flag "… saved change(s) …, not
shared yet", so the merge base's own sentences hold no listed word, and a run with them can't fail. AC2 is read as: the
two sentences the issue quotes, drawn by the change's run on its stale row and its unpushed row, fail the lane, each
named with its plain words. The plant `merge-base-sentences` puts them back. The plain words named are read from
`contracts/plain-words.json`: for the stale sentence those of `verdict` and `commit`, for `on no remote branch` that of
`branch`.

### How each run is shown

`show()` prints every planted run, and the shared unplanted one, before any assertion: the lane's exit status, the
dump's `states` and `flags` (or that it holds none), the page strings holding `BLOCKED`, and the lane's whole output.
So:

- AC1's proof, the dump by state and by flag, is `dump-by-state-and-flag`.
- AC2's "that run is shown" is `merge-base-sentences`.
- AC3's "the same plant passes the merge base's lane, whose run draws no BLOCKED row, and that run is shown" is the
  `blocked-row-pr` run of the before lane, which runs this test on the merge base: there the lane draws its two-state
  run, holds no plant of that name, prints no page string holding `BLOCKED` and exits 0, and the test then fails at its
  first assertion. No test asserts that pass on the change's side; running the merge base's lane from the change would
  need a second checkout and a second full cargo build, past the folder's cap.

## Criterion to tests

| Criterion | File, test | Asserts | Fails on |
|---|---|---|---|
| `#3497.d3d5c83b` (AC1) | `states.test.ts`, "the dump holds a row on the page for each of the fifteen words…" | no plant; for each word, the dump's `states` lists a row whose page strings show the word; lane exits 0 | merge base (no `states`); twin `invalid-word-not-drawn` |
| `#3497.d3d5c83b` (AC1) | `states.test.ts`, "the dump holds a row on the page for each of the five flags…" | no plant; for each flag, the dump's `flags` lists a row whose page strings show `<flag>:`; lane exits 0 | merge base (no `flags`); twin `flags-not-drawn` |
| `#3497.d3d5c83b` (AC1) | `states.test.ts`, "a planted run with no INVALID session fails the lane, naming the state" | `run-without-invalid`; `states.INVALID` is `[]`; lane exits non-zero; a `FAIL` line holds `"INVALID"` | merge base (no `states`) |
| `#3497.d3d5c83b` (AC1) | `states.test.ts`, "a planted run with no unpushed row fails the lane, naming the flag" | `run-without-unpushed`; `flags.unpushed` is `[]`; lane exits non-zero; a `FAIL` line holds `"unpushed"` | merge base (no `flags`) |
| `#3497.f25c1bc7` (AC2) | `sentences.test.ts`, "with the merge base's sentences, the run fails…" | `merge-base-sentences`; a stale row's page string holds the stale sentence and an unpushed row's holds `on no remote branch`; lane exits non-zero; for each, an output line holds the sentence and each plain word (`result`, `saved change`; `draft` with the base's list) | merge base (no stale row drawn); twin `lane-judges-no-word` |
| `#3497.2e1e9d2f` (AC3) | `sentences.test.ts`, "a planted BLOCKED row whose own sentence holds "PR" fails the lane…" | `blocked-row-pr`; a BLOCKED row's page string holds `PR #12 is ready for review`; lane exits non-zero; an output line holds it and the plain word for `PR` | merge base (no BLOCKED row: the shown run); twin `lane-judges-no-word` |

Every planted test first checks its plant reached the dump, so a build ignoring the plant fails, never passes.

## Twins (`twins.json`)

Line twins (`twins/<name>/lines.json`, the form `tests/acceptance/1832/README.md` sets). Each `find` is a line present
at the base in code this issue has no need to touch, so it should still be there after the change; if the change does
reword one, its twin reads BLOCKED in the before lane and the implementer asks the redraft job to refresh it.

- `lane-judges-no-word` (AC2, AC3): `crates/deep-replica/src/plain_words.rs`'s `judge` reads listed words in `""`
  instead of each string, so the lane fails no listed word anywhere. The AC2 and AC3 tests fail at the lane's exit
  status (their plants are still drawn).
- `invalid-word-not-drawn` (AC1): `crates/deep-app/src/rows.rs` draws an empty word for an INVALID row. The fifteen
  words test fails: the INVALID row shows no `INVALID`.
- `flags-not-drawn` (AC1): `crates/deep-app/src/rows.rs` draws no flag, in the row's name or its slot. The five flags
  test fails: no row shows `<flag>:`.

The two AC1 plant tests have no twin: what the lane does with a state or flag its run misses is new code, whose lines
can't be seen here. They fail on the merge base, whose dump holds no `states` or `flags`.

## Files

`helpers.ts` (the IDs, the fifteen words and five flags, the plants and sentences, reading the dump, naming lines,
showing a run; the lane run is #1348's), `states.test.ts` (AC1), `sentences.test.ts` (AC2, AC3), `lane.json`,
`twins.json`, `twins/`, `tsconfig.json` (#3496's).
