# Acceptance tests for #3499: the levels in plain words

A card says a task starts again and never another attempt, a milestone reads as its own title, and the plain list can
hold a word that stays on detail views.

Written first and blind, at base commit `acee732048` (origin/main), from issue #3499, the design and the base, before any
implementation. The implementing agent does not edit these files (AGENTS.md, Proof), except `TASTE.json`, which records
the taste call; a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3499 (its text, Scope, five criteria and Proof), and for their edges only #3472, #1348, #3495, #3498, #3412 and
  #1096.
- `docs/technical-design.md`: States people see, What a person reads on a plain surface (above all "The words for the
  levels"), Decided for plain surfaces, Wrong programs, Dogfooding. `docs/parallel-proof.md` sections 5 to 7. `AGENTS.md`,
  `CONTRIBUTING.md`, `GLOSSARY.md`.
- At the base: `contracts/plain-words.json`, `crates/deep-replica/src/plain_words.rs` (the lane), `crates/deep-app/src/`
  `plain.rs`, `kinds.rs` and `question.rs` (the batched taste card's rows), `crates/deep-app/copy/en.json`,
  `scripts/lanes.mjs`, `scripts/taste.mjs`, `scripts/plain-states-check.mjs`, and the suites `1348`, `3497` and `3498`.

## What the base does

- **The list has one shape**: `{"words": {"<word>": "<plain word>"}}`, 20 words. No entry says a word stays on detail
  views. Nothing checks the list's own form.
- **The batched taste card** draws each call as one row, its lines joined by ` · `; Send back's line is
  `question.back_sends`, `{0} · {1}`, with `kinds.attempts`, "starts another attempt", for a change that hasn't landed.
- **The lane's run draws no batched taste card**: its card is the one the run's first open ask opens, and its fixture holds
  no taste ask. So nothing on a plain surface says attempt, and the lane couldn't fail it if it did.
- **#1348's suite already fails at the base**: its `words()` wants `landed` to read `finished`, and #3418 changed it to
  `added to the project` (commit `83b492e542`). See Disputes.

## How to run

On a Mac (the replica draws on macOS only; `onMac()` stops BLOCKED elsewhere), with Node 24 first on `PATH`, `npm ci` done
and `packages/cli/dist` built (the lane prints `deep` from it), in a clone outside `deepbuild-core/.claude/worktrees/`
(the parent's `.cargo/config.toml` makes `cargo build --locked` refuse there):

```sh
DA3499_SHOWN=<a folder to keep> NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3499 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3499/tsconfig.json
```

- **Six lane runs**: two in `card.test.ts`'s `beforeAll` (the plant `merge-base-taste-card`, then no plant), one per test
  of `plants.test.ts`. The lane runs as `scripts/lanes.mjs` lists it, through `lane()` of `tests/acceptance/1348/helpers.ts`.
  Its first command builds the replica with cargo, so the folder runs alone (`lane.json`). Once built, a run takes
  seconds; each test waits at most 18 minutes, inside the folder's 20-minute cap.
- `list.test.ts` needs no build: it runs the list's check and git. On its own:
  `NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3499 list.test.ts`.
- `DA3499_SHOWN` keeps each shown run as `<name>.txt` and AC5's `before.txt` and `after.txt`; without it they go to
  `$TMPDIR/da3499-shown`. Every run is also printed.
- Vitest writes `tests/acceptance/3499/node_modules/` under `--root`; delete it before committing.

## The contract

Everything #1348's README sets for the lane, its dump (`shown` with `surface`, `text`, `row`) and `DEEP_HUB_PLANT` holds.
This issue adds:

1. **The list** `contracts/plain-words.json` gains a second object beside `words`:
   `"detail_only": {"<word>": "<what a plain surface says instead>"}`, holding at least `attempt`, `milestone` and `epic`,
   each a non-empty string. `words` keeps its shape (every value a non-empty plain word), so #1348's, #3497's and #3498's
   readers are untouched.
2. **The lane** fails a `detail_only` word on a plain surface (`card`, `page`, `notification`, `end_notice`, `deep`), as it
   fails a listed word: exit non-zero, and one output line holding the string verbatim and that word's `detail_only`
   text verbatim. On every other surface it passes.
3. **The lane's run draws the batched taste card** on the `card` surface, with a call whose change hasn't landed, so its
   Send back line is drawn.
4. **The list's check**: `node scripts/plain-words-check.mjs [--list <file>]` reads the list (`contracts/plain-words.json`
   when no `--list`), exits 0 when every entry of `words` has a plain word and every entry of `detail_only` has what to
   say instead, and otherwise exits 1 with a line holding `FAIL` and the word in double quotes. The lint lane runs it as
   `[process.execPath, 'scripts/plain-words-check.mjs']`.
5. **Plants**, selected by `DEEP_HUB_PLANT` in the lane's test build only (`plain::planted`, under `env-plants`), each
   changing only what it names:
   - `merge-base-taste-card`: the batched taste card's Send back line for a change that hasn't landed says the merge
     base's words, `starts another attempt`, in place of the change's. Nothing else on the card changes.
   - `page-line-attempt`: the page shows one more line, exactly `attempt 2 started`.
   - `session-page-line-attempt`: a session's page shows that same line.
   - `card-line-milestone`: the card shows one more line, exactly `Milestone: Version 1`.
   - `card-line-version`: the card shows one more line, exactly `Version 1`.
6. **The taste record**: `tests/acceptance/3499/TASTE.json`, as #3498's: `verdict` (`reads_right` or `reads_wrong`),
   `who`, `when`, `maker` (as `scripts/taste.mjs lane` wants), and `files` with the SHA-256 of `before.txt` and
   `after.txt` exactly as one run of `card.test.ts` printed them. It ships with `verdict: null`, which reads INCONCLUSIVE.

### How "on the merge base" and "before and after" are read

Running the merge base's lane beside the change's needs a second checkout and a second cargo build, past the folder's
cap, and the merge base's lane has no `attempt` on its list. So AC1's "on the merge base, with attempt on the list" is the
change's lane, with its list, drawing the card with the merge base's words (`merge-base-taste-card`), as #3497's
`merge-base-sentences` does. Before is the card string holding `starts another attempt` in that run; after is each card
string of the run with no plant that the planted run doesn't draw, which is the reworded line, since the plant changes
nothing else. Both runs are shown.

## Criterion to tests

| Criterion | File, test | Asserts | Fails on |
|---|---|---|---|
| `#3499.9cbe0244` (AC1) | `card.test.ts`, "with attempt on the list, the merge base's…" | `list()` holds `detail_only.attempt`; the planted run's card holds `starts another attempt`, the lane exits non-zero, and an output line names each such string with `detail_only.attempt`; the run with no plant has a new card line, holding no word of `words` or `detail_only`, no card string with the old words, and exits 0 | merge base (no `detail_only`, no batched taste card in the run); twin `plain-surfaces-unjudged` |
| `#3499.a7c95d0f` (AC2) | `plants.test.ts`, "a planted page line holding "attempt 2"…" | `page-line-attempt`; a page string holds the line; the lane exits non-zero; an output line holds that page string | merge base (no `detail_only`, no plant); twin `plain-surfaces-unjudged` |
| `#3499.a7c95d0f` (AC2) | `plants.test.ts`, "the same line on a session's page passes" | `session-page-line-attempt`; a session page string holds the line, no plain surface does, and the lane exits 0 | merge base (no `detail_only`, no plant); twin `session-page-judged` |
| `#3499.ad6c4f05` (AC3) | `plants.test.ts`, "a planted card line "Milestone: Version 1"…" | `card-line-milestone`; a card string holds the line; the lane exits non-zero; an output line names that string with `detail_only.milestone` | merge base (no `detail_only`, no plant); twin `plain-surfaces-unjudged` |
| `#3499.ad6c4f05` (AC3) | `plants.test.ts`, ""Version 1" alone on the card passes" | `card-line-version`; a card string holds `Version 1`, no plain string says milestone, and the lane exits 0 | merge base (no `detail_only`, no plant) |
| `#3499.92e8d4c4` (AC4) | `list.test.ts` | the check passes the shipped list; `issue`, `landed`, `verdict`, `session` read as at the merge base; every `words` value is a plain word; `tests/acceptance/1348` has no diff from the merge base; the lint lane runs the check; a planted `handoff` with an empty value, in `words` and then in `detail_only`, makes it exit 1 with a FAIL line naming `"handoff"` | merge base (no check script) |
| `#3499.80a200f6` (AC5) | `card.test.ts`, "the card's line before and after is shown…" | writes `before.txt` and `after.txt`, prints them and their SHA-256; reads `TASTE.json`: missing, `verdict` null, no `who` or `when`, or other files' hashes is INCONCLUSIVE (a failure, never a pass); `reads_wrong` fails; `reads_right` on these two files passes | merge base (no before line); `TASTE.json` as shipped |

Every planted test first checks its plant reached the dump, so a build ignoring the plant fails, never passes.

## Twins (`twins.json`)

Line twins (`twins/<name>/lines.json`). Each `find` is the lane's list of plain surfaces in
`crates/deep-replica/src/plain_words.rs`, a line this change has no need to touch. If the change does reword it, the twin
reads BLOCKED in the before lane and the implementer asks the redraft job to refresh it.

- `plain-surfaces-unjudged` (AC1, AC2, AC3): the lane judges only `deep`'s print, so the planted card and page lines pass.
  The AC1, AC2 page and AC3 milestone tests fail at the lane's exit status.
- `session-page-judged` (AC2): the lane judges a session's page as plain. The AC2 session page test fails at its exit 0.

AC4 and AC5 rely on the merge base failing: the list's check is new code, and AC5 is a recorded call. The AC3 "Version 1"
test relies on the merge base too.

## The taste call (AC5)

After one run of `card.test.ts` with `DA3499_SHOWN` set, a person (or the agent on the owner's delegation, with `maker`
saying so) looks at `before.txt` and `after.txt` there and records in `tests/acceptance/3499/TASTE.json`: `verdict`,
`who`, `when`, `maker`, a `note`, and `files` holding the two SHA-256 the run printed. Until then the AC5 test reads
INCONCLUSIVE. A later run that draws other words reads INCONCLUSIVE again, since the hashes differ.

## Disputes and assumptions a redraft may revisit

1. **#1348's suite at the base.** AC4 says #1348's suite passes unchanged, but at the base it fails `words()` on
   `landed`, which #3418 moved to `added to the project` after the issue was read (at `e34816f67` it read `finished`). This
   suite reads "keep their plain words" as unchanged from the merge base and "#1348's suite unchanged" as no diff in its
   folder. It does not run #1348's suite: four lane runs of up to 45 minutes each, past this folder's cap, and its result
   is the same failure on the base and the change. Whether `landed` goes back to `finished` or #1348's suite is redrafted
   is the owner's call, outside this issue.
2. **The list's shape and the check's name are this suite's choice**; the issue names neither.
3. **Not asserted**, as no criterion says so: that check, goal and run stay off the list; the Index's words; what words
   the card says in place of attempt (that is AC5's taste call).

## Files

`helpers.ts` (IDs, pinned names, the list, the lane run through #1348's `lane()`, the check, shown runs, the taste
reading), `card.test.ts` (AC1, AC5), `plants.test.ts` (AC2, AC3), `list.test.ts` (AC4), `TASTE.json`, `twins.json`,
`twins/`, `lane.json`, `tsconfig.json`. No `BASE-FAILURE.txt`: the base run is not yet made; run the command above at the
base on a Mac through the coordinator.
