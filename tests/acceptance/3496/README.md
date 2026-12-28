# Acceptance tests for #3496: what `deep` prints with no arguments, read by the plain words lane

Written first and blind, at base commit `1dd40ad06` (origin/main), from issue #3496, the design's "What a person reads on
a plain surface" and "States people see", and the base. The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## How to run

With Node 24 first on `PATH` and `npm ci` done:

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3496
node node_modules/typescript/bin/tsc -p tests/acceptance/3496/tsconfig.json
```

Four lane runs in all: one with no plant (`deep.test.ts`, shared by its two tests) and one per plant (`plants.test.ts`).
The lane runs as `scripts/lanes.mjs` lists it, through `lane()` from `tests/acceptance/1348/helpers.ts` (each command in
order from the repo's root, `DEEP_PLAIN_WORDS_DUMP` naming a fresh file, `DEEP_HUB_PLANT` set or unset). Its first
command builds the replica with cargo, so the folder runs alone (`lane.json`). In a worktree under
`deepbuild-core/.claude/worktrees/` the parent checkout's `.cargo/config.toml` makes that `cargo build --locked` refuse
to run; run the suite in a clone outside it.

## The contract

Everything #1348's README sets for the lane and its dump holds. The word list need only give a plain word for `PR` and
`repo`: #1348's helper checks words main has since changed, so these tests read the list themselves. This issue adds:

1. **The surface `deep`.** The dump's `shown` holds every line `deep` with no arguments prints on the lane's fixture run,
   as `{ "surface": "deep", "text": "<line>" }` (a string holding several lines is read line by line), read from what
   the real `deep` printed, not from a copy of the rows it prints. Its print ends on the count, `1 ask needs you` or
   `<n> asks need you`, which the tests look for. The lane judges these lines as it judges the other four plain
   surfaces.
2. **The surface `deep status`.** The dump also holds every line `deep status` prints on that run, as
   `{ "surface": "deep status", "text": "<line>" }`. It is detail: the lane never fails it, whatever it holds. The tests
   read it only to see that a plant there was drawn.
3. **The headings.** Bare `deep` prints `no project` where the base prints `no repo`, and `<n> quiet, by project: …`
   where it prints `<n> quiet, by repo: …` (`packages/hub/src/list.ts` at the base).
4. **The fixture run** must hold a session with no project that isn't quiet, and a quiet session, so bare `deep` prints
   both headings. The base's `crates/deep-replica/fixtures/plain-words.events.jsonl` holds neither (both of its sessions
   are in `shop` and at work); the implementer adds them. Without them the AC3 tests fail.
5. **Plants, selected by `DEEP_HUB_PLANT`**, in the program that prints the line (the CLI's `listText` in
   `packages/hub/src/list.ts`, beside its other plants), listed where the hub's plants are listed, and read only in a
   test build:
   - `deep-line-pr`: bare `deep` prints one more line, exactly `PR #12 is ready for review`, as its own line before the
     count. `deep status` is unchanged. A wrong program.
   - `status-line-pr`: `deep status` prints that same line, exactly, as its own line; bare `deep` is unchanged. Not a
     wrong program: `deep status` is detail.
   - `deep-repo-headings`: bare `deep` prints the base's headings, exactly `no repo` over rows with no project and
     `<n> quiet, by repo: …` for the quiet rows, where it would print the `project` ones. A wrong program.

## Criterion to tests

| Criterion | Test | Fails on |
|---|---|---|
| `#3496.b9f4eb9d` (AC1) | `deep.test.ts`, "the dump holds each line bare deep prints…": no plant; the dump holds lines on `deep`, one of them the count, and the lane exits 0 | the base's lane, which reads four surfaces (no `deep` string); twin `lane-reads-four`; twin `deep-says-repo` (a listed word on `deep`) |
| `#3496.cb9b02c0` (AC2) | `plants.test.ts`, "a planted bare deep line holding "PR" fails the lane…": `deep-line-pr`; the line is on `deep`, the lane exits non-zero, and an output line holds the string and the list's plain word for `PR` | a lane that doesn't judge `deep`; a build that ignores the plant |
| `#3496.cb9b02c0` (AC2) | `plants.test.ts`, "the same "PR" line in what deep status prints passes the lane": `status-line-pr`; the line is on `deep status`, not on `deep`, and the lane exits 0 | a lane that judges `deep status`; a build that ignores the plant |
| `#3496.a5f0b83b` (AC3) | `deep.test.ts`, "bare deep's headings say project…": no plant; no `deep` line holds `no repo` or `quiet, by repo`, one is `no project`, one is `<n> quiet, by project: …`, and the lane exits 0 | the base's `list.ts` (twin `deep-says-repo`); a fixture run with neither heading |
| `#3496.a5f0b83b` (AC3) | `plants.test.ts`, "the merge base's headings … fail the lane, each named with "project"": `deep-repo-headings`; both old headings on `deep`, the lane exits non-zero, and for each an output line holds it and `project` | a lane that doesn't judge `deep`; a build that ignores the plant |

Every plant test first checks its plant reached the dump, so a build ignoring the plant fails, never passes.

## Twins (`twins.json`)

Line twins (`twins/<name>/lines.json`, the form `tests/acceptance/1832/README.md` sets). `deep-says-repo` finds the line the
change picks its heading word in, refreshed from the change. Otherwise each `find` is the base line
with the smallest edit this issue asks for, as the change is most likely to hold it, and each `wrong` is the base line.
The change can't be seen here, so a `find` the change words differently reads BLOCKED in the before lane; the
implementer then asks the redraft job to refresh it.

- `deep-says-repo` (AC1, AC3): `packages/hub/src/list.ts` prints `no repo` and `<n> quiet, by repo: …` again where the
  change prints `no project` and `<n> quiet, by project: …`. AC1's test fails on it (a listed word on `deep` fails the
  lane), and AC3's fixture test fails (an old heading on `deep`).
- `lane-reads-four` (AC2, AC3): `crates/deep-replica/src/plain_words.rs`'s `PLAIN` lists the four surfaces again, so
  the lane dumps `deep` but never judges it. The `deep-line-pr` and `deep-repo-headings` tests fail on it (the lane
  passes their planted lines).

No twin is given for the `status-line-pr` test (a lane that judges `deep status`): which line would do that can't be
guessed from the base. Its plant check fails on the base.

## Not covered

`deep doctor` and `--help` staying outside the lane (no criterion names them), and a stack trace on `deep` (#1348's
criteria hold traces for the lane's other surfaces).

## Files

`helpers.ts` (the IDs, the surfaces, the word list, reading and naming lines; the lane run is #1348's), `deep.test.ts`,
`plants.test.ts`, `lane.json`, `twins.json`, `twins/`, `tsconfig.json` (#1348's), `BASE-FAILURE.txt`.
