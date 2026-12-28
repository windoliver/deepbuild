# Acceptance tests for #900: find in a piece: a match transform that ranks a set's rows by a typed query or a pick, and a camera goto to the picked row

Written first, blind, from issue #900 (its Scope, its Fields, its eight acceptance criteria, its Proof line and its
Depends on), the design sections it links and those they lean on, and the base commit `f96670c4b` ("Merge pull request
#4160"), by a job that never saw an implementation; none existed, and no other worktree, branch, pull request or stash
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Lean: one file per criterion, one test per part of a criterion and one per planted wrong program the Proof line names,
each test's name carrying its criterion's ID. The test files carry no comments (ADR 0001); this README says what they
do.

## What was read

- The issue (`gh issue view 900`) and its dependencies #397, #542, #539, #543 and #297 (closed and merged at the base),
  for what they already built.
- `node scripts/design-section.mjs --issue 900`: Films and figures on the canvas; Scale and encode `scale@1`,
  `axis@1`, `legend@1` (the `match` transform's line, `standing` beside it); Mark set and columns `marks@1`; Control:
  text; Control: picks on rows and grid focus; Camera `camera@1`: goto and edge pan. `docs/technical-design.md`:
  Dogfooding, Tests written first. AGENTS.md and GLOSSARY.md.
- At the base, only for surfaces and conventions: `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes.mjs`
  (`aloneReasons`, a lane file's `why`), `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`); `crates/deep-show`
  (`main.rs`'s `eval` fields, `frames.rs`'s `eval` reply and `data_hash`, `track_call.rs`'s `load`, `hub/call.rs`'s
  scenario); `crates/deep-canvas` (`draw.rs` and `session.rs`: `camera.goto` on a viewer point control, its ease and
  reduced-motion cut, in the core's own session only); `crates/deep-canvas-marks/src/modules.rs` (the race board: a
  `standing` transform, `scale@1` items, `rows_of`, `str` columns as JSON lists); the suites `297/`, `539/`, `542/`
  (this suite's model: `deep-show run`, typing and Enter, a pick entry, `logic`, the taste call), `534/` and `1181/`
  (budgets judged by `judgeLimit`), `538-redraft-ac8/` (release builds for a timing), `467/helpers.ts` (PNGs).
- Probed once at the base with a scratch scenario, not kept: the fixture document with its `match` transforms taken
  out presents; Tab focuses `q`; typing "chang" and Enter appends `{control: "q", value: "chang", writer: "you"}`; a
  click at Changsha's panel point appends `{control: "pick", value: {set: 0, key: [1014, 0]}}`; the camera stays at
  (480, 300) after it. With the transforms in, `deep_show` refuses the document, `bad_transform`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and `fixtures.ts`.

## What the base already does, and these tests don't credit

A text control commits typed text on Enter (#542); a pick control on a set's rows writes one entry with the row's key
(#539); `track` loads a recorded track (#1164); `eval` evaluates a frame with its `data_hash` (#222); `logic` steps a
document's logic items on its track (#539) and a logic item reading a text control gets its slot as #542 lays it.
`camera.goto` exists in the core's own session (`deep-canvas session`) for a viewer point control; `deep-show`'s app
camera doesn't move on any goto, and takes a goto naming a pick control without refusing it. None of the issue's
behaviour exists: `match` is refused at check (`bad_transform`), so no set ranks, filters or announces; `eval` has no
`rows`; the scenario has no `reduced_motion`; none of the three planted names. Every test fails at the base;
`BASE-FAILURE.txt` is the run.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/900 --no-file-parallelism --testTimeout=600000
npx tsc --noEmit -p tests/acceptance/900          # type check (exits 0)
rm -rf tests/acceptance/900/node_modules           # vitest's cache after a --root run
```

Each file builds `deep-show` once, in `beforeAll` (`cargo build --locked --bin deep-show`, the default set), honoring
`CARGO_TARGET_DIR`, with the pinned toolchain's folder (or Homebrew's rustup) first on PATH when it is there, and copies
it to a temporary folder. `ac07-budget.test.ts` also builds `--release`, only after its guard passes. Every test passes
its own timeout of an hour, the build two. Evidence stores are temporary and deleted; only `ac08-taste.test.ts` writes
outside them, its pictures to `docs/evidence/900/`. Imports: Node built-ins, vitest, `../467/helpers.ts`'s PNG reader
and writers, and `../542/programs.ts`'s `echoProgram`, `ECHO_WRITES` and `wordsToBytes` (read only; it assembles with
#544's assembler into `target/acceptance-542-wat/`). No process is started but `cargo`, the assembler, `deep-show run`
and `deep-show screen`, each waited for; none is stopped by name or port.

**The lane.** `lane.json` runs the folder alone (`shared: the screen`: the taste file draws the app's window; every file
builds with cargo) and names `ac07-budget.test.ts` as timed.

**Gates.** No cargo is `BLOCKED:`. `screen` off macOS is `INCONCLUSIVE:`. Criterion 7 is `INCONCLUSIVE:` unless the
judge reads PASS or FAIL. Criterion 8 is `INCONCLUSIVE:` until its taste call is recorded. None is a pass.

## The surface under test

As #297's, #539's and #542's suites do, everything goes through `deep-show run` (one JSON scenario on stdin, one answer
line `{"ok": true, "replies": [...]}`, one reply per call): the agent's session, a process table, a 480 × 300 px panel
per document, the scope's virtual clock (`{refresh_hz: 120, lead: 2 ms, check: 0.5 ms}`, each call at its `at`), a
display, and `planted` or `reduced_motion` where a test sets one; criterion 8 also through `deep-show screen`. Times are
flicks (705,600,000 a second; a 60 Hz step is 11,760,000).

| Call | What the tests send | What they read | Whose |
|---|---|---|---|
| `deep_show` | `{session, doc, document, include: ["issues"]}` | `outcome`, error `issues` (`code`, `path`, `ids`, their fields) | #393's |
| `input` | `{type: "key", key: "Tab" \| "Enter"}`, `{type: "text", text}`, `{type: "down" \| "up", pos}` | `state.focus`, `appended` | #383's, #539's, #542's |
| `scope` | `{panel}` | `state.camera` (`target`, `view_width`), `state.rect` | #383's; the goto this issue's |
| `see` | `{panel}` | `tree` (`id`), **`announcements`** (`id`, `text`, **`live`**) | #376's; the count this job's |
| `track` | `{doc, load?}` | `track` | #1164's |
| `eval` | `{doc, t, rows?, data_hash?}` | `outcome`, **`rows`**, `data_hash` | #387's, #222's; `rows` this job's |
| `logic` | `{doc, steps}` | `steps[].arrays["echo.len" \| "echo.head"]` | #539's |
| `deep-show screen` | the scenario with `window: [1512, 982]`, `out`, `t`, `scale` | the PNG at `out` | #1162's |

## Choices

Every name below that the issue or the design doesn't give is this job's choice, the smallest the criteria need; the
implementer builds exactly these, or a dispute goes to a blind redraft.

- **The transform as written.** `transforms: [{match: {query, in, mode, fold: "fold@1", top, empty, into: "rank"}}]`
  on a `marks@1` set, every field written out (the issue's Fields). `query` is a control ID or, for criterion 6's
  refusal, the logic array path `echo.head`.
- **`eval`'s `rows`.** `{call: "eval", doc, t, rows: {<set ID>: [<column>…]}}` answers `rows: {<set ID>: [{key,
  <column>: value, …}]}`: one object for each row the set draws at t, after its transforms (a row a `match` filters out
  or cuts past `top` is not listed), with `key` the row's key column value (an integer here) and each named column's
  evaluated value at t. The tests ask for `rank` on `places` and `place` on `card`, and order the rows by `rank`
  themselves. Every other reply field is as at the base.
- **The rank column.** `rank` holds 1 for the first drawn row, then 2, 3 … in rank order, as `standing` counts (its rows
  past `top` slide to `top` + 1). The tests require the drawn rows' ranks to be exactly 1 to n.
- **The set's order key** (the issue's "then by the set's order key"): the fixture's rows are written in the order
  they rank in, with keys out of that order and names out of alphabetical order, so the expected lists hold whether the
  order key is the data's row order or a column; no two rows tie on band, column and row, so "then by key" never
  decides.
- **The `aliases` cell** holds a row's aliases in one string, separated by a space ("Chang'an 长安"). The fold drops
  the space, and the fixture is built so every expected list is the same whether a cell is matched whole after folding
  or alias by alias: every alias that starts with "chang" is its cell's first, and no "c…chang" spans two aliases.
- **A pick as a query.** `card`'s `match: {query: "pick", in: ["place"], mode: "exact"}` compares the pick entry's
  `key[0]` with the integer column `place`, which holds each row's place key.
- **`camera.goto` on a pick**: the control `jump: {class: "viewer", role: "button", verb: "camera.goto", goto: {to:
  "pick", ease: 0.4}}`, as the base writes a goto, with `to` naming the pick control. A new pick entry eases the app's
  camera target to the picked row's evaluated center, read by `scope`'s `state.camera.target`; a point row's center is
  its `(x, y)`.
- **Reduced motion in the app**: the scenario's `reduced_motion: true` is the system's Reduce Motion for the run; the
  app's camera cuts every goto under it.
- **The result count's announcement**: one entry of `see`'s `announcements` per settled query, `{t, id: <the set's
  ID>, text, live: "polite"}`, whose text's first integer is the number of rows the set draws, made once the query has
  held for the quiet interval, which is at most 2 s (the tests read `see` 2 s after the commit). A row a match doesn't
  draw is never a `tree` node or an announcement (`places#<key>`).
- **"Typed as five entries on the input track"** (criteria 1 and 3): the entries are loaded with `track`'s `load`,
  `{t, seq, control: "q", value, writer: "you"}`, at steps 30, 60, … (one entry holds the field's whole content, and the
  design doesn't say whether a field keeps its text after a commit). Criteria 2, 4, 5, 6 and 8 type "chang" and Enter.
- **"At each entry's flick"**: `eval` at exactly the entry's `t`; an entry stamped at t is read at t.
- **Refused at check, naming the match**: `deep_show` answers other than `presented`, with an error whose `ids`, fields
  or `path` (`items/places/…`) name `places` and whose `path` holds `query` or whose fields hold `echo.head`; the same
  document with `query: "q"` beside it is presented.

### Planted twins

Each is the Proof line's wrong program, reachable only through the scenario's `planted`, and changes nothing else; any
other value stays `bad_input`. `twins.json` maps each criterion's ID to its twin.

| Name | Criterion | The wrong program | The test fails it, naming |
|---|---|---|---|
| `fold_keeps_punctuation` | 1 | fold@1 drops white space but keeps apostrophes, hyphens, dashes and middle dots | the query "changan", which finds no row |
| `rank_by_name` | 2 | the match sorts the rows it keeps by their first `in` column, folded, alone: no bands, no matched column, no order key | the query "chang" and its order (Changchun first, where the fixture ranks Changzhou) |
| `match_query_through_logic` | 6 | the check lets a match's `query` name a logic array, read through the logic module | the match `places`, presented with `echo.head` as its query |

## Fixtures

`fixtures.ts`. Every document is a figure with a transport: a 960 × 600 u page shown whole in a 480 × 300 px panel (a
2D orthographic camera, target (480, 300), `view_width` 960: 2 u a px), 6 s at 60 fps, `requires: {modules: {input}}`
(and `logic` with `echo`). Controls: `q`, a one-line text control (`max_bytes` 64); `pick`, `{kind: "press", class:
"document", verb: "pick", role: "grid", rows: ["places"]}`; `jump`, the goto.

- **`places`**: 30 point rows (size 16 u), key `id` (i32), `x`, `y` (f32), `name_en`, `name_zh`, `aliases` (str), and
  `match {query: "q", in: [name_en, name_zh, aliases], mode, top: 16, empty: none}` (prefix and top 3 where criterion 2
  says). Row i's key is 1000 + (11 i mod 30) and its point (60 + 140 (i mod 6), 60 + 90 ⌊i / 6⌋). The rows, in order:
  Xi'an 西安 "Chang'an 长安", Nanchang 南昌, Changzhou 常州, Beijing 北京 "Peking", Changsha 长沙, Wuhan 武汉
  "Wuchang Hankou", Shanghai 上海, Changde 常德, Yichang 宜昌, Guangzhou 广州 "Canton", Changchun 长春, Nanjing 南京
  "Nanking", Chengdu 成都, Chongqing 重庆, Hangzhou 杭州, Suzhou 苏州, Tianjin 天津, Shenyang 沈阳 "Mukden", Harbin
  哈尔滨, Qingdao 青岛 "Tsingtao", Dalian 大连, Kunming 昆明, Lhasa 拉萨, Ürümqi 乌鲁木齐 "Urumqi", Lanzhou 兰州,
  Chancheng 禅城, Fuzhou 福州, Xiamen 厦门 "Amoy", Chaozhou 潮州, Zhengzhou 郑州.
- **`card`**: 120 text rows, 30 places × periods 1990, 2000, 2010, 2020; key `row` = 20000 + 4 i + j, `place` the place's
  key, label "<name> <year>", at (40, 480 + 28 j); `match {query: "pick", in: [place], mode: exact, top: 8}`.
- **`echo`** (criterion 6): #542's `echo` program (reads at 1024; writes `len`, `head` (8 words), `sum`, `request`),
  reading `q`.
- **The taste document** adds `slots` (`scale@1`, domain [1, 16], range [40, 430], `nice: false`), `list` (text rows
  `rows_of: places` at x 820, y from `rank` through `slots`: the ranked results) and `labels` (the places' names at
  their points, `rows_of: places`).
- **The budget documents** (criterion 7): 5,000 rows whose three columns are three of 20 syllables, their Han and two
  of them reversed (`Anbeichang`, `安北长`, `changan`), keys 1 to 5,000, top 8; one matched by `q`, one by a second
  text control `idle` that gets no entry. The track: 100 entries of `q`, each the lower-cased `name_en` of row 49 k mod
  5,000, at steps 2, 4, … 200.

The expected rankings, by the issue's rule (bands exact, prefix, contains; then the first matched column in `in`; then
the row order):

| Query | Mode, top | Ranked |
|---|---|---|
| "changan", "Chang'an", "ＣＨＡＮＧ'ＡＮ", "长安" | contains, 16 | Xi'an |
| "chang" | prefix, 16 | Changzhou, Changsha, Changde, Changchun, Xi'an |
| "chang" | contains, 16 | the five above, then Nanchang, Yichang, Wuhan |
| "chang" | prefix, 3 | Changzhou, Changsha, Changde |
| "c" | contains, 16 | Changzhou, Changsha, Changde, Changchun, Chengdu, Chongqing, Chancheng, Chaozhou, Xi'an, Guangzhou, Nanchang, Yichang, Wuhan |
| "ch" | contains, 16 | as "c" without Guangzhou |
| "cha" | contains, 16 | Changzhou, Changsha, Changde, Changchun, Chancheng, Chaozhou, Xi'an, Nanchang, Yichang, Wuhan |
| "chan" | contains, 16 | as "cha" without Chaozhou |
| "chang" | contains, 16 | as "chan" without Chancheng |

"The second result" for "chang" is Changsha, key 1014, at (620, 60): panel point (310, 30).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`: `#900.` and the first 8 hex digits of the SHA-256 of each
criterion's text, trimmed, white space collapsed, from the live issue. Each test's name starts `AC<n> #900.<id>`. Test
count: 2 + 4 + 2 + 3 + 1 + 4 + 1 + 1 = 18.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#900.c463b712` | `ac01-fold.test.ts` (2) | The four queries as entries of `q`: at each entry's flick `places` draws Xi'an alone, rank 1. `fold_keeps_punctuation`: a failure names the query "changan" |
| 2 | `#900.3ba19106` | `ac02-ranking.test.ts` (4) | "chang" typed and committed: prefix draws exactly the five in order; contains draws those five then the three; prefix with top 3 draws Changzhou, Changsha, Changde, and 2 s later `see` holds one polite announcement of `places` whose count is 3, and no node or announcement names Changchun's or Xi'an's row. `rank_by_name`: a failure names the query "chang" and its order |
| 3 | `#900.5f0a111a` | `ac03-seek-equals-play.test.ts` (2) | The five entries at steps 30 to 150: at each flick the drawn rows' ranks are the table's, 1 to n. A run that evaluates every sixth frame from 0 to step 90 and one that evaluates step 150 then step 90 give at step 90 the same `rows` and the same `data_hash` |
| 4 | `#900.6cf0f8c4` | `ac04-pick-and-goto.test.ts` (3) | The click on Changsha appends exactly `{control: pick, value: {set: 0, key: [1014, 0]}, writer: you}`, and the track holds it. The camera's target starts more than 0.5 px from Changsha, is between start and Changsha (more than 0.5 px from each) 200 ms after the release, and within 0.5 px of (620, 60) 450 ms after it. With `reduced_motion` it is within 0.5 px 20 ms after the release |
| 5 | `#900.c1bc9912` | `ac05-card.test.ts` (1) | After that pick, `card` draws exactly rows 20016 to 20019, each `place` 1014 |
| 6 | `#900.fa41ce74` | `ac06-logic-reads-bytes.test.ts` (4) | With `echo` reading `q`, "chang" committed: the step at or after the commit's stamp reads `len` 5 and `head` 05 00 00 00 63 68 61 6e 67 and zeros to 32 bytes, every other step `len` 0. At the entry's flick `places` ranks the contains list, a step before it draws nothing, and the seeks back to both equal what playing gave (`rows` and `data_hash`). The document whose query is `echo.head` is refused, an error naming `places` and the query, while the one whose query is `q` presents. `match_query_through_logic`: a failure names `places` and `echo.head` |
| 7 | `#900.10b92785` | `ac07-budget.test.ts` (1) | Guard, on any machine: at the last entry the ranked set draws rows, each holding the query in one of its three columns, and the idle set draws none. Then on a release build, a warm-up and five runs, each (wall time of the ranked set's run − the idle set's) / 100 entries, judged by `judgeLimit` against 1 ms: PASS passes, FAIL fails, anything else is `INCONCLUSIVE:` with the readings and the loads |
| 8 | `#900.76102d4f` | `ac08-taste.test.ts` (1) | The check run (below) checks its scenario by replies, writes the four pictures and prints their SHA-256s, then reads `TASTE.json`: none, or a call on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly these passes. It judges no picture |

**The budget's comparison with the merge base.** The base has no `match` transform, so no document ranks there. The
work the base does with these rows is a set that draws them and ranks nothing, which on the change is the idle set: the
same 5,000 rows, the same track and the same frames, with a match whose query never gets an entry. The reading is the
difference, per entry. One reading is taken whatever the machine's load, and recorded with it (AGENTS.md: a budget is
best effort under load).

## The taste call

`ac08-taste.test.ts` is the check run. The taste document in the reference window (1512 × 982 points, the panel
1512 × 945 across its top, which shows the page whole), one scenario: presented; Tab; "c", "h", "a", "n", "g" typed one
event each; Enter; 600 ms; a click on Changsha. Through `deep-show screen` (#1162), after prefixes of it, into
`docs/evidence/900/`:

- `find-chang.png`: the find box with "chang" typed, 300 ms after the last letter, at 2×;
- `results-chang.png`: the ranked results, 600 ms after Enter, at 2×;
- `card-picked.png`: the card for Changsha, 700 ms after the click (after the 0.4 s goto), at 2×;
- `type-pick-goto.apng`: the recording at 1×, 10 frames a second: the window 50 ms after the scope, Tab, each letter
  and Enter, then 0, 100, 200, 300 and 400 ms after the click's release (the goto).

Each is re-encoded so the same pixels give the same bytes, and each SHA-256 is printed. `tests/acceptance/900/TASTE.json`,
written by whoever records the call after the pictures are attached to the PR and shown in the session: `{"issue": 900,
"criterion": "#900.76102d4f", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {<each
of the four names>: sha256}, "note"?}`. A call stands while this run's four hashes equal the ones it names. No agent
records a call it wasn't given; this job wrote none.

## Not tested, because no criterion reaches it here

`fit: true` framing the row's bounds; `empty: all`; `top` above 16 or its cap of 64; a pick on a set whose key is a
string; focus and hit tests over cut rows beyond the absence of their nodes and announcements; the quiet interval's
length and announcements during typing; NFKC beyond full-width Latin; hyphens, dashes and middle dots by name; a CJK
query that matches by contains; a match over a `rows_of` set's rows other than the taste document's. They are
follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- In the data module: the `match` transform with `fold@1`, its bands and ties, `top`, `empty`, `into`, the query read
  from the input track at t (a text control's last entry or a pick's key), the check's refusal of a logic array as
  `query`, the live region's count; `rows_of` over a matched set.
- In `deep-show`: `eval`'s `rows`; the app camera's `camera.goto` on a pick control on rows, its 0.4 s ease and the
  scenario's `reduced_motion`; `see`'s polite count; the three planted names.

`BASE-FAILURE.txt` is the run at the base.
