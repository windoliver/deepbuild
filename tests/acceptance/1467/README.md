# Acceptance tests for #1467: ⌘K forgives typos and finds initials, and an exact name stays first

Written first and blind, at base commit `f96670c4b` (Merge pull request #4160, `origin/main`), from issue #1467 (updatedAt
2026-12-01T09:36:30Z: its problem, Scope, six acceptance criteria, Proof, Not in scope and Depends on), the design and the
base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). There is no taste criterion, so no `TASTE.json`.

## What was read

- Issue #1467.
- The design: The primitives, defined, Keymap, placement, window ("⌘K keeps an exact name first and ranks the rest by word
  prefix, initials in order and a few typos, with recent use breaking ties only for a query of one character; scripts
  written without spaces between words keep substring matching and never fuzz"), Numbers version 0 has to hold (five runs
  after a warm-up, the margin, the merge-base comparison) and Dogfooding.
- At the base, read only: `crates/deep-app/src/commands.rs` (`Entry`, `entries`, `rank`, `read_recency`, the palette's
  `ranked` and `choose`), `crates/deep-app/src/lib.rs`, `crates/deep-replica/src/drive/{mod,plant,opener}.rs` (what a
  replica's ⌘K lists, its recency list), `Cargo.toml` and `crates/deep-app/Cargo.toml` (profiles, patches), the suites
  `366` (`ac6-rank.test.ts`, `drive.ts`, `judges.ts`, README, BASE-FAILURE.txt), `2024` (`budget.test.ts`, `lane.json`),
  `884`, `1462`, `1468`, `1551` (`timingProblem`, `inconclusive`), `1994` and `2044` (a reader built with rustc against a
  crate's library), `scripts/proof-change.mjs` (criterion IDs), `scripts/lanes.mjs` and `scripts/lanes-lists.mjs`
  (`lane.json`), `GLOSSARY.md`.

## What the base does

`deep_app::commands::rank(query, entries, recent)` puts each entry in a class by its lowercased name: the exact name,
then names starting with the query, then names with a word starting with it, then names holding it; within a class the
most recently used first, then registration order. So "sesions", "rn" and "cha sho" find nothing (no name holds them),
"rea" over Read and Read Now with Read Now recently used lists Read Now first (recency inside the prefix class), and
"sasionz" and "z" find only names that hold them.

## The surface

The issue says ranking is a pure function and names ⌘K's ranking. The tests call the real
`deep_app::commands::rank(&str, &[Entry], &[String]) -> Vec<&Entry>` at its base signature, over
`Entry::Command { name, action }` entries in registration order, with the recency list given newest first:

- `ranker.rs`, this suite's one Rust file and no target of any crate, reads lines on stdin (`entry\t<name>`,
  `recent\t<name>`, `rank\t<side>\t<query>`, `time\t<side>\t<query>`) and prints one JSON line per query: the ranked
  names, or one `rank` call's nanoseconds, hit count and first hit. `helpers.ts` builds it as #1994's and #2044's suites
  build their readers, since a target in a manifest would be an edit outside this folder:

  ```sh
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-app --lib --message-format=json \
    --config profile.dev.package.deep-app.opt-level=3 \
    --config profile.dev.package.deep-app.debug-assertions=false \
    --config profile.dev.package.deep-app.overflow-checks=false
  rustc --edition 2021 --crate-name acceptance_1467_ranker -C opt-level=3 -C debuginfo=0 -o <tmp>/ranker \
    -L dependency=<target>/debug/deps -L <each build script's linked path> --extern deep_app=<its .rlib> ranker.rs
  ```

  deep-app is built at opt-level 3, without debug assertions or overflow checks, so the timing reads optimized code as
  the shipped app runs it; its dependencies keep the workspace's dev profile. The same library serves every test.
- **The merge base's rank** is built the same way with `--cfg merge_base`: `helpers.ts` takes `pub fn rank` from
  `git show $(git merge-base HEAD origin/main):crates/deep-app/src/commands.rs` (from its first line to the first `}` at a
  line's start) into a temp file the binary `include!`s beside `deep_app::commands::Entry`. Side `base` ranks with it,
  side `branch` with the crate's. That binary serves `merge-base.test.ts` and `budget.test.ts`; `ranking.test.ts` uses the
  one built without it, so a branch whose `Entry` no longer fits the base's function blocks only those two files.
- A replica (#366's path) is not used for criteria 1 to 3 and 5: its ⌘K also lists the shipped pages, actions and
  preferences, so the issue's four entries are never alone there, and its recency list starts empty and only fills by
  choosing an entry, which runs it. Criterion 4's second half is #366's replica test itself (below).

No comment, label or log line credits a criterion: every check reads the ranked names or the timing.

## How to run

With Node 24.22 first on `PATH`, `node_modules` installed (`npm ci --ignore-scripts`), the pinned toolchain's cargo and
rustc first on `PATH`, from the checkout's root:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1467 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1467/tsconfig.json
```

- `ranking.test.ts`, `merge-base.test.ts` and `budget.test.ts` run on any machine with the toolchain: no window, no GPU,
  no network, no HOME change. `replicas.test.ts` runs #366's `ac6-rank.test.ts` as a child vitest, so it needs what
  #366's README needs for that file (macOS, deep-drive built by that file, Metal).
- Temp folders are `$TMPDIR/dh1467-*`, removed after each file. Each ranker is a child the test waits for; nothing is
  stopped by name or port.
- `lane.json`: alone (every file starts cargo and rustc on the shared target folder), `budget.test.ts` timed,
  `replicas.test.ts` slow.
- Vitest may leave `tests/acceptance/1467/node_modules/.vite/`; delete it before committing.

## Criteria to tests

IDs as `scripts/proof-change.mjs` computes them. A test headed `(wrong program)` runs the wrong program, or feeds the
criterion's judge what the named wrong program lists on that test's entries, and expects the judge to fail it, naming
what the criterion says.

| ID | Criterion (short) | Tests | Wrong programs it fails on |
|---|---|---|---|
| AC1 `#1467.ba7859f5` | over the four, "sesions" lists Open Sessions first and not Open Settings; the merge base lists nothing and fails | `ranking.test.ts` AC1 (1); `merge-base.test.ts` AC1 (the merge base's rank, run) | the merge base (lists nothing); a fuzzy match with no error limit (lists Open Settings too) |
| AC2 `#1467.6fd80eec` | "rn" lists Read Now; "cha sho" lists Changes Shown ahead of Show Changes | `ranking.test.ts` AC2 (1); `merge-base.test.ts` AC2 (run) | the merge base (lists nothing for either); a ranker ignoring word order (Show Changes, the shorter, first) |
| AC3 `#1467.3a64203c` | "sasionz" lists nothing; "z" matches no name without a z | `ranking.test.ts` AC3 (1, with Zoom In listed as the twin) | a ranker allowing three errors in seven code points (lists Open Sessions); one that fuzzes a single character with no first-code-point rule (lists all four) |
| AC4 `#1467.23d4fa01` | each entry first for its exact name; #366's two-replica test still gives one order | `ranking.test.ts` AC4 (1); `replicas.test.ts` (#366's `ac6-rank.test.ts`, unchanged from the merge base, both its tests pass) | a ranker without the exact-name class: "R" goes to the recently used Read, "Read-Now" to Read Now registered first; #366's own `ranks-by-live-recency` plant, which its second test runs |
| AC5 `#1467.f0279fc4` | Read, Read Now, Read Now recent: "r" lists Read Now first, "rea" lists Read first | `ranking.test.ts` AC5 (1); `merge-base.test.ts` AC5 (run) | the merge base (recency inside every class: Read Now first for "rea"); a ranker ignoring recency (Read first for "r") |
| AC6 `#1467.41fa94ba` | 10,000 entries rank within 2 ms of a keystroke on the reference Mac, compared with the merge base | `budget.test.ts` (1) | a ranker over 2 ms on its slowest keystroke in all five runs |

16 tests: 7 run the branch's rank (one of them through #366's test), 3 run the merge base's rank, 6 feed a judge a wrong program's list.

### The entries

- AC1: Open Settings, Open Sessions, Show Changes, Read Now, in that order.
- AC2: those four, then Changes Shown (registered after Show Changes, and one letter longer, so a ranker that ignores word
  order puts Show Changes first by the shorter-name tie).
- AC3: the four, then Zoom In.
- AC4: the four, Changes Shown, Zoom In, Read, Read-Now, R, Open, Stock: Read Now, 打开会话记录, 打开会话, เปิดการตั้งค่า,
  Größe ändern, each asked by its exact name, with the recency list Read, Read Now, Open Sessions, Stock: Read Now,
  打开会话记录 (newest first), so recency and registration order both pull against several exact names.
- AC5: Read, Read Now; recency Read Now.
- AC6: 10,000 names from a seeded generator (`tenThousandEntries`: the four, Changes Shown, then commands of two to four
  words and pages `<Page>: <value>` with Latin, Han, Thai and German words), every keystroke of "sesions", "sasionz", "rn",
  "cha sho", "z", "stock: nv", "打开" and "open sessions" typed one code point at a time (48 keystrokes).

## Readings

- **"Lists X first"** is the first ranked name; **"lists X"** is X anywhere in the list; **"not X"** is X nowhere.
- **"Ahead of Show Changes"** needs both listed, Changes Shown earlier: Show Changes matches both query words by prefix.
- **"Z matches no name without a z"**: every listed name holds a z, case folded. Zoom In listed is the twin that shows
  the query reached the ranker; prefix matching (Scope: a word prefix scores 10) requires it.
- **"Each entry is still first for its exact name"** is judged over AC4's entries, each queried by its name as written.
- **AC6, "within 2 ms of a keystroke ... compared with the merge base"**: a keystroke's cost is one `rank` call on the
  query typed so far, timed inside the process (not the pipe or the drawing). A run types the 48 keystrokes once; its
  reading is its slowest keystroke. One warm-up run, then five, judged by the design's timing rule: PASS when all five are
  at most 2 ms, FAIL when all five are over 2 ms by more than the margin (the larger of 5% and the five runs' spread),
  otherwise INCONCLUSIVE. The limit is absolute. The merge base's rank is timed on the same keystrokes in the same process,
  the two sides alternating first, and printed beside it: that is the comparison. It does not gate, since the issue's
  number is 2 ms and the merge base's substring test does less work for the same keystroke. Off a fit, quiet reference Mac
  (#1551's `timingProblem`: one of the design's three models, mains power, Low Power Mode off, thermal state nominal,
  1-minute load at most half the cores) the result is INCONCLUSIVE with the reading, never PASS. The test also needs the
  branch's rank to list Open Sessions first for "open sessions" among the 10,000, so a ranker that skips the work fails.
- **"#366's two-replica test still gives one order"** is `tests/acceptance/366/ac6-rank.test.ts`, run unchanged (its folder
  must match the merge base) as a child vitest: two tests, both passed.

## Ambiguities, and how they were read

- The Scope's scoring (how word scores add up with base 1,000, prefix versus whole-word edit distance, which code point
  "first or second" compares) is left to the implementation: the tests judge only what the criteria state.
- The scripts without spaces (Han, Hiragana, Katakana, Thai) have no criterion of their own; they appear only as entries
  that must be first for their exact names (AC4) and as AC6 keystrokes.
- The merge base is `git merge-base HEAD origin/main` at test time, read from git's objects; no worktree is made.
- "On the reference Mac" is #1551's gate, as #2024's budget reads it.

## Files

- `ranker.rs`: the program that calls `rank`.
- `helpers.ts`: the builds, the merge base's rank, the ranker's protocol, the ranking table, the 10,000 entries.
- `judges.ts`: one judge per criterion, each returning what is wrong.
- `ranking.test.ts` (AC1 to AC5), `merge-base.test.ts` (AC1, AC2, AC5 on the merge base), `budget.test.ts` (AC6),
  `replicas.test.ts` (AC4, #366's test).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
