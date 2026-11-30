# #2434 criterion 69aba75f, blind redraft (ac1): the carried-patch row names its test the way the lint lists it

#2434's first criterion, `#2434.69aba75f`, is held by `tests/acceptance/2434/ac1-decomposition.test.ts`: two tests of
the decomposition's bits, and a third for two lines of the issue's Scope, "The choice is recorded with its reason" and
"a row in the carried-patch list that names the test below and the upstream release that retires it". That third test
asks that the row's Test cell hold the test file's path and the criterion's ID written out. The carried-patch lint,
which the lint lane runs, takes a Test cell only as a path and a name from that file's own list, and the list keeps a
template's text: it prints `${ID}`, never `#2434.69aba75f`. So no row that names a test of that file passes both. This
redraft keeps the two decomposition tests line for line and the third test's every other demand, and asks of the Test
cell what the lint asks and one thing more: that the named test be one of this file's two decomposition tests.

Written by a fresh run of the blind acceptance job, from the issue, the design, `AGENTS.md`, the base commit and the
frozen first draft. I never read an implementation of #2434, a pull request, a branch, another worktree or any commit
after the base.

## What was read

- Base: `de320cc80` ("Merge pull request #3514 …"), a worktree detached there, read 2026-11-30.
- Issue #2434 as saved for the first job (its Scope and its six criteria; the tag `69aba75f` computed again from the
  criterion's text, with the first job's `ids.mjs`), the first job's brief and this job's.
- `AGENTS.md` (Proof); `docs/technical-design.md`, Dogfooding ("A disputed test goes to a fresh run of that job, with
  the same inputs and the criterion, never the work, the diff or the dispute").
- The frozen first draft, read only: `README.md`, `helpers.ts`, `ac1-decomposition.test.ts`, `lane.json`,
  `tsconfig.json`, `twins.json`, `BASE-FAILURE.txt`.
- For form: `tests/acceptance/3461-redraft-once/REDRAFT.md`, `tests/acceptance/3587-redraft-waits/` (`lane.json`,
  `twins.json`, `BASE-FAILURE.txt`); `scripts/lanes-lists.mjs` (`LANE_FILE`, `redrafted`, `byHand`);
  `scripts/twins-lint.mjs`.
- At the base, for the lint: `scripts/vendor-rebase.mjs` whole; `scripts/lanes.mjs` (the lint lane's commands,
  `testGlobs`); `vitest.config.ts`; `vendor/gpui-pre-apple/upstream/README.md` (Carried patches, its rules and rows);
  `.cargo/config.toml`; `docs/adr/` (each page's `Status:` line).
- vitest 5.0.5 as installed: `node node_modules/vitest/vitest.mjs list --help`; `astParseFile` and
  `isTestFunctionName` in `node_modules/vitest/dist/chunks/index.1TqnEahn.js`; the types of a test's `task`
  (`suite`, `tasks`, `fullTestName`) in `node_modules/vitest/dist/chunks/config.d.QBNYCgFU.d.ts`.
- Also at the base: the exports of `tests/acceptance/2009/`, `2010/` and `2012/helpers.ts`;
  `tests/acceptance/2740/as-on-main.test.ts` (a test that runs `vitest list`); `tests/acceptance/3697/twins/` (a
  `lines.json`); `twinsOf` in `scripts/proof-runs.mjs`; the headers of `scripts/throttle.mjs`,
  `scripts/wait-ratchet.mjs`, `scripts/studied-names.mjs` and `scripts/public-text.mjs`; `GLOSSARY.md`.
- None of the crates.io sources: this test reads none of them.

## What the first draft's test asks, and why no row meets it beside the lint

Each fact with where it was read at the base.

1. **The first draft's demand.** `tests/acceptance/2434/ac1-decomposition.test.ts`, line 67:
   `test?.includes(DECOMPOSITION_TEST) && test.includes(ID)`, with `DECOMPOSITION_TEST`
   `tests/acceptance/2434/ac1-decomposition.test.ts` and `ID` `#2434.69aba75f`. Its README says the same under "The
   choice record (invented form)".
2. **The lint reads the table whole.** `scripts/vendor-rebase.mjs`, `readSection` and `readTable` (lines 143 to 161):
   the table under `## Carried patches`, its columns `Behavior|Issue|Files|Test|Budget|Removal`, each cell trimmed.
3. **The lint takes one form of Test.** `judgeRow` (line 221): the cell must match `` /^`(.+?) › (.+)`$/ `` (line 224),
   or the row has "no test"; the path must exist; and `suiteList(path)` must include the name, or the test "isn't in
   its suite's list" (line 228).
4. **The list is vitest's static one.** `suiteList` (line 191): for a `.test.ts` file it runs
   `node_modules/vitest/vitest.mjs list <path> --json` from the checkout's root (line 196) and writes each name's
   ` > ` as ` › `. `list --help` prints `--staticParse  Parse files statically instead of running them to collect
   tests (default: true)`, and the parser takes a literal's or a template's own source text as the name
   (`astParseFile`, line 1357: `code.slice(messageNode.start + 1, messageNode.end - 1)`), so `${ID}` stays.
5. **Run here.** `node node_modules/vitest/vitest.mjs list tests/acceptance/2434/ac1-decomposition.test.ts --json`
   prints five names. Three are the tests, each as `${ID} the decomposition of 1,000 … › ${ID} …`. Two are no tests:
   `… › DECOMPOSITION_TEST` and `… › ID`, from line 67, since the parser reads a call on anything named `test` as a
   test (`isTestFunctionName`, line 1285). None holds `#2434.69aba75f`.
6. **The lint lane runs it.** `scripts/lanes.mjs`, line 293: `scripts/vendor-rebase.mjs check` is one of the lint
   lane's commands.
7. **Rows at the base name template tests this way.** `vendor/gpui-pre-apple/upstream/README.md`: the row of #503
   (line 47, `${AC[4]}`) and a row of #3232 (line 46, `${ID.live}`), and rows of #1843, #1551, #1431, #499, #177, #124
   and #1482, each `${…}` kept.

So a cell that names a test of the first draft's file is taken by the lint only as one of those five names, and by the
first draft's test only with `#2434.69aba75f` in it: never by both. A check is never changed to finish (AGENTS.md,
Proof), so the test came here.

One cell does pass both, and it shows the first draft's demand was also too loose: a row that names a test of some
other file whose title only quotes the path and the ID. A probe made one in a scratch tree
(`` `tests/quoted.test.ts › a test that only quotes tests/acceptance/2434/ac1-decomposition.test.ts and
#2434.69aba75f` ``): the lint's three readings and the first draft's `includes` both took it. It names another test,
not the test below. This redraft refuses it.

## The Scope lines, and how the test reads them

`ac1-decomposition.test.ts`, third test: `#2434.69aba75f the choice between a carried glamx patch and the backend's
own decomposition is recorded with its reason, and a carried patch has a row naming this file's decomposition test, as
the carried-patch lint lists it, and the upstream release that retires it`.

- **"The choice is recorded with its reason"**: as the first draft, unchanged. Exactly one page of `docs/adr/` has a
  `Status:` line naming `#2434`; it holds the words `carried patch` when `.cargo/config.toml`'s `[patch.crates-io]`
  carries glamx from a folder and `pinned operations` when it doesn't; and it has a `## Why` heading with text.
- **"A row in the carried-patch list"**: as the first draft, unchanged. With glamx carried, exactly one row whose
  Issue is `#2434`, its Files naming a path under the carried folder; with none carried, no `#2434` row.
- **"The upstream release that retires it"**: as the first draft, unchanged. The row's Removal names glamx and a
  release (a version number or the word `release`).
- **"That names the test below"**: redrafted. The row's Test cell is, whole,

  `` `tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts › <name>` ``

  where `<name>` is the name of one of this file's two decomposition tests in the list the lint's own command prints
  for this file. The two cells the test takes, each on one line in the table:

  ```
  `tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts › ${ID} the decomposition of 1,000 seeded symmetric 3 × 3 matrices with off-diagonal terms returns the same bits on the reference Mac, on Linux x86_64 and in wasm32 › ${ID} the 1,000 matrices built from 24-bit integers decompose in the wasm32 build to the bits this Mac returns for the three moments and the nine frame entries, a difference naming the first case`
  `tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts › ${ID} the decomposition of 1,000 seeded symmetric 3 × 3 matrices with off-diagonal terms returns the same bits on the reference Mac, on Linux x86_64 and in wasm32 › ${ID} the 1,000 matrices built from 24-bit integers decompose on Linux x86_64 to the bits this Mac returns for the three moments and the nine frame entries, a difference naming the first case`
  ```

  The lint's three readings take both (run in a probe: the form, the file, the name in the list).

## What the Test cell must hold, and why

Each is a choice the brief left to this job.

1. **Which file: this one.** Once the swap is made this file runs in the first draft's place and the first draft's
   runs by hand only (`redrafted` and `byHand` in `scripts/lanes-lists.mjs`). The test below is then this file's: the
   one the lanes run for the criterion. A row naming the first draft's file would name a test no lane runs, in a file
   whose third test can't pass. The first draft asked for its own file in the same way.
2. **Which test: either decomposition test, never the third.** The criterion below the Scope is the decomposition's
   bits on three targets; the wasm32 test and the Linux x86_64 test hold it, and the Scope names no target, so either
   is the test below. The third test reads three files and decomposes nothing. A row naming it would name the test
   that reads the row, and a carried patch that computed other bits would still pass the test its row names.
3. **How the criterion is told, when the list keeps `${ID}`.** By the file and by the name the test runs under. The
   file holds criterion 1's tests only. The test reads the list with the lint's own command, and takes a listed name
   as a decomposition test's only if, with each `${ID}` read as this file's `ID` (`CRITERIA[1]`, `#2434.69aba75f`), it
   is the full name one of the suite's two other tests runs under, as vitest gives it to the running test
   (`task.suite.tasks`, each `fullTestName`). So the cell can't spell the ID, and the ID is still checked.
4. **The list is read first, in every run, and a list that can't be read is BLOCKED.** Before anything else the test
   reads the list and finds both decomposition tests in it. With fewer it throws `BLOCKED: …`, naming the command and
   what it printed. This is the dispute's own failure made visible: each run proves that a cell the lint takes exists
   for this test to take, and the base run shows it (the test goes on to fail at the page of `docs/adr/`). Its cost:
   where the list can't be read, the test reads BLOCKED even when no patch is carried and no row is asked for. The
   lint fails there too, for every row that names a vitest test.
5. **A timeout of 60 minutes** (`TIMEOUT`, the first test's). The first draft's third test read files and had none;
   this one starts a process, which took 1 to 2 s here and is bounded at 300 s as the lint bounds it. A run without
   `--testTimeout` would give it vitest's 5 s.
6. **The refusal is in the message.** vitest shortens a long string it prints as received, so the assertion's own
   message says why the cell is refused, then the cell, then the two cells both checks take.

## The wrong rows it refuses, and with what words

The message is `the row's Test names one of this file's two decomposition tests, as the carried-patch lint lists it,
yet <why>: <the cell>; the lint and this test both take <the two cells>`. `<file>` below is
`tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts`.

| The row's Test | `<why>` |
|---|---|
| Empty, a dash, a name without its backticks, or words after the name | ``it names no test: the cell is not `<path> › <name>`, the one form the carried-patch lint reads`` |
| A test of the first draft's file | `it names the first draft's file, tests/acceptance/2434/ac1-decomposition.test.ts, which runs by hand only once <file> runs in its place` |
| A test of another criterion: any other file under `tests/acceptance/`, such as `tests/acceptance/2434/ac2-four-goldens.test.ts` | `it names a test of another criterion: <path> is another acceptance test file, and criterion 1's decomposition tests are in <file>` |
| A test anywhere else, such as a unit test of the carried crate | `it names no test of criterion 1's decomposition: <path> is not <file>` |
| This file, with a name its list doesn't hold: the ID written out, the test without its suite, the suite alone, a misspelling | ``it names a test that isn't in its file's list: `node node_modules/vitest/vitest.mjs list <file> --json` prints no such name`` |
| This file's third test, the choice record | `it names no test of criterion 1's decomposition: the name is in <file>'s list but is neither of its two decomposition tests; the file's third test is the choice record's own and decomposes nothing` |

## What it keeps, and what it changes

| First draft | Here | Why |
|---|---|---|
| The wasm32 test and the Linux x86_64 test | The same, line for line: names, ID, calls, judges, expected values, order, timeouts, the native call first | They aren't disputed |
| `decomposedOnThisMac`, `carriedGlamx`, `carriedPatchRows` | The same, line for line | The third test reads the choice and the table as before |
| Imports from `./helpers.ts` | From `../2434/helpers.ts`, with `blocked` and `show` added; the three new functions from this folder's `helpers.ts` | One suite's helpers, used from here |
| `DECOMPOSITION_TEST` is the first draft's file | This file | Choice 1 |
| The page of `docs/adr/`, the row count, Files, Removal | The same assertions, messages and order | Held as firmly |
| Test holds the path and `#2434.69aba75f` | Test is `` `<this file> › <name>` ``, the name in the lint's list and one of the two decomposition tests | The dispute; choices 2 and 3 |
| No list read | The list read first; BLOCKED without both names | Choice 4 |
| No timeout on the third test | `TIMEOUT` | Choice 5 |
| A local named `test` | Named `cell` | The parser lists a call on `test` as a test; this file's list holds its three tests and nothing else |
| The third test's title ends "a row naming this suite's decomposition test and the upstream release that retires it" | "a row naming this file's decomposition test, as the carried-patch lint lists it, and the upstream release that retires it" | It says what is asked |

`helpers.ts` here holds only what the third test needs: `listedByTheLint` (the lint's command and its ` > ` to ` › `),
`listedNamesOfTheOtherTests` (choice 3) and `rowTestRefusal` (the table above). The first draft's README stands for
everything else, the `decompose` call and the choice record's form included, but for one line of "The choice record
(invented form)": the row's Test is as this page says.

## Twin

`twins.json`: `{ "#2434.69aba75f": ["old-decomposition"] }`, the first draft's twin for this criterion: the
decomposition's three calls made by the f32's own methods. The implementer adds
`tests/acceptance/2434-redraft-ac1/twins/old-decomposition/lines.json`, the same wrong lines as under the first
draft's `twins/`. The wasm32 test fails on it, naming the count and the first case. The third test has no twin: at the
base it fails at the page of `docs/adr/`.

## Run it

As the first draft's README says for its file (the reference Mac, `deep-physics` built by the run, the wasm32 module,
and the #1983 lane's linux/amd64 image for the Linux x86_64 test), from the checkout's root:

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/2434-redraft-ac1 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/2434-redraft-ac1/tsconfig.json
rm -rf tests/acceptance/2434-redraft-ac1/node_modules/.vite
```

The third test also runs `node node_modules/vitest/vitest.mjs list tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts --json`
from the checkout's root, which loads the root `vitest.config.ts`. `lane.json` says how the folder runs: alone, its
one file slow.

## What ran, and what didn't

Ran, at the base, on macOS 27.2 arm64, each test run under `node scripts/throttle.mjs test --wait 60`:

- **The file, natively** (`BASE-FAILURE.txt`): 3 of 3 tests fail, each at an assertion, none BLOCKED, no container
  started. The third got past its reading of the list, so both decomposition tests were in it, then failed at the
  page of `docs/adr/`.
- **The type-check**, exit 0, and **the lint's list command** on this file: three names, the three tests.
- **A probe of `rowTestRefusal`** in Node, no test run: the two cells above are taken; fourteen wrong cells are
  refused with the words above; beside each, the lint's three readings of a Test cell (copied from `judgeRow`) and the
  first draft's `includes`.
- **A throwaway guess at the change**, in a scratch tree outside the checkout: a page of `docs/adr/`, a
  `.cargo/config.toml` with and without a `glamx` path, and a carried-patch table with and without a `#2434` row;
  the helpers of #2009, #2010, #2012 and #2434 copied in; this file copied in less its `prebuild();` line, so nothing
  ran cargo; only the third test run (`-t`). It passed with glamx carried and each of the two cells, and with nothing
  carried, the choice recorded as pinned operations and no row. It failed, with the words above, on eight wrong Test
  cells; and, by the first draft's own lines, on no `#2434` row, on two, on a row with nothing carried, and on a page
  that records the other choice. With the file moved so its list came back empty it read BLOCKED. The tree and the
  script that made it are deleted.

Not run:

- **No container leg**, as the first draft: the Linux x86_64 test ran only to its first assertion.
- **Nothing against an implementation**: none exists. The two decomposition tests never got past the base's
  `bad_input`, here as in the first draft's run.
- **`node scripts/vendor-rebase.mjs check` itself**: it reads each pinned release from the network or from a cache
  under the home folder, which this job may not read, and lists every row's suite, cargo's among them. Its reading of
  a Test cell is three lines; they were read and repeated in the probe.
- **The twin**: its lines are the implementer's.

## Open questions

1. **`vendor-rebase.mjs merge` and a `${…}` name.** Read, not run. `runTest` (line 367) runs a row's test by its last
   name as a pattern and keeps the results whose titles join to the cell's name (line 387). vitest matches and reports
   the names tests run under, so a name the list prints with `${ID}` would find nothing and read "ran no test by that
   name". If so it holds for every row of finding 7 too: the base's, and no part of this criterion.
2. **Choice 4's cost**, above: BLOCKED where the list can't be read, a carried patch or not.
3. **Two rows.** A patch that needed both decomposition tests named would need two rows, and the test asks for one,
   as the first draft does.

## At merge

This folder's test carries the same tag as `tests/acceptance/2434/ac1-decomposition.test.ts` and replaces it once the
owner approves the swap; until then the frozen file stands unchanged. The swap is two lines of
`scripts/lanes-lists.mjs`, the owner's:

```js
Object.assign(redrafted, { 'tests/acceptance/2434/ac1-decomposition.test.ts': 'tests/acceptance/2434-redraft-ac1/' });
byHand.push('tests/acceptance/2434/ac1-decomposition.test.ts');
```

## Files

`REDRAFT.md`, `ac1-decomposition.test.ts`, `helpers.ts`, `lane.json`, `tsconfig.json` (the first draft's),
`twins.json`, `BASE-FAILURE.txt`.
