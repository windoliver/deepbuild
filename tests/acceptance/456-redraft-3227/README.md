# Blind redraft of #456's acceptance suite under #3227's qualified keys

These tests are #456's suite (`tests/acceptance/456/`) redrafted so that each review it judges is made by a reviewer
key that #3227's review kit has qualified. The job that wrote them saw issues #456, #457 and #3227 with their comments,
the design, the base commit and the surfaces #3227's own blind suite assumes. It never saw an implementation of #3227.

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issues #456 (render.review, its seven criteria), #457 (its criterion 9, the budgets) and #3227 (the review kit, the
  reviewer's key, `not_read` and `unqualified`), each with its comments.
- The design: `node scripts/design-section.mjs --issue 3227` (Check input: loop kinds: ID view and observations; Check
  input: loop kinds; Asset job: imports; Document check). `--issue 456` and `--issue 457` print nothing, as both issues
  are closed; the sections they link (Document check, Check input: loop kinds, Render-back) are among #3227's or were
  read through #456's README.
- The surfaces #3227's blind suite assumes, which #3227's implementation provides: `review_kit`, `kit_run`, the
  scenario's `review_model` with `version`, `prompt` and `kit_replies`, and the render.review row (a qualified key's
  reading gains `not_read`; an unqualified key is BLOCKED `unqualified` with no reading and no ask).
- The base, `76bbf191cf` (main, a descendant of `2a80f92155`): `tests/acceptance/456/` in full, `tests/acceptance/457/`'s
  `ac9-budgets.test.ts` and `helpers.ts`, the parts of `tests/acceptance/1938/helpers.ts` those import,
  `crates/deep-show/src/main.rs` (`call`: a call no module parses refuses the scenario `bad_input`) and
  `crates/deep-show/src/hub/call.rs` (`Scenario`), `scripts/lanes.mjs`, `scripts/lanes-lists.mjs` and
  `scripts/alone-lint.mjs`.

## Why a redraft

#456's tests run render.review with `review_model: {name, replies}`, a stub no kit run ever qualified. #3227's criterion
5 reads "A key with no kit run returns `unqualified`, gives no reading and opens no ask". Once #3227 lands, every review
in #456's files is BLOCKED `unqualified` with no reading, and each test that expects a reading, an ID view,
observations, findings or a taste ask fails for that reason alone. This redraft keeps every test, title, criterion ID,
expected value and planted program of #456, and makes each review's key qualified first. No criterion changes.

## Which file each runs in place of

| This file | Runs in place of | Criterion |
|---|---|---|
| `review.test.ts` | `tests/acceptance/456/review.test.ts` | `#456.04d3fc26` |
| `session.test.ts` | `tests/acceptance/456/session.test.ts` | `#456.e76ba4d1` |
| `idview.test.ts` | `tests/acceptance/456/idview.test.ts` | `#456.58ad7293` |
| `stable.test.ts` | `tests/acceptance/456/stable.test.ts` | `#456.b4b19f96` |
| `ask.test.ts` | `tests/acceptance/456/ask.test.ts` | `#456.b291398a` |
| `findings.test.ts` | `tests/acceptance/456/findings.test.ts` | `#456.a599239f` |
| `shots.test.ts` | `tests/acceptance/456/shots.test.ts` | `#456.95e1edbb` |

The swap is the implementer's: it adds each old file to `redrafted` in `scripts/lanes-lists.mjs`, for example
`redrafted['tests/acceptance/456/review.test.ts'] = 'tests/acceptance/456-redraft-3227/';`, one line per file. This
folder's `lane.json` says how it runs. `helpers.ts` is #456's, copied, so nothing here imports `tests/acceptance/456/`.

## Surfaces assumed

#456's own surfaces are unchanged (`tests/acceptance/456/README.md`, Surfaces this suite assumes): the check input, the
row and its reading, `answer`, and the seven planted programs. #3227's are added as its blind suite states them:

- `{"call": "review_kit"}` lists the kit: `kit.frames[{id, numbers: [{n, id}]}]` and `kit.pairs[{id, category, item,
  planted}]`.
- The scenario's `review_model` is `{name: "stub:456", version, prompt, replies, kit_replies}`. `replies` answer
  render.review's calls in order, as in #456; `kit_replies` answer the kit run's calls by kit frame `id`, one reply for
  each of the two orders.
- `{"call": "kit_run"}` runs the kit for the key; its reply is `{run: {key, table, not_read, replies}}`.

## How each review is qualified

- Each file lists the kit once, in a process of its own (`listKit`), and builds a stub that names every plant and
  nothing else (`namingEveryPlant`): for each kit frame, the observations `{category, item: n}` of each pair planted on
  it, `n` the planted item's number in that frame's own `numbers`, the same reply in both orders, every ask answered
  yes and no finding. A clean frame's reply observes nothing.
- Every `deep-show run` that reviews runs `kit_run` as its first call (`runQualified`), so its key is qualified in the
  same process, before the verdicts, and its evidence folder stays its own as in #456. The tests read the replies after
  the kit run's, so every index and assertion of #456 stands. A kit run whose `not_read` isn't empty fails the test
  there, with its table.
- The planted runs are qualified the same way, so each planted program is still run and still caught by #456's own
  judgement.

## Readings

- **`grounding: none` (stable.test.ts).** A `grounding: none` row gives its model no ID view, so its views are
  `["snapshot"]` and no kit run qualifies it: under #3227 it is BLOCKED `unqualified` and makes no model call. #456's
  criterion asks that "no requirement passes on render.review with or without its observations, checked by a fixture
  that tries". The redraft keeps the ungrounded requirement in the claim and still requires that it doesn't pass. The
  "with or without" is carried by the qualified grounded requirement: run A's model tries to pass with no observation
  (`TRIES_TO_PASS`), run B's tries to pass with two observations that the reading keeps, and neither may pass. Under
  `review_passes_on_yes` the grounded row of a run whose model tries to pass is the one that passes, so the plant is
  still caught. The stub's second reply, meant for the ungrounded row, may go unasked.
- **The same kit and key across a file's processes.** The listing and every kit run read the kit the build carries; the
  key is the stub's name, version and prompt, the views and protocol a grounded review uses, and the kit's hash, so one
  stub's kit replies serve every process of a file.
- **`shots.test.ts` and `TASTE.json`.** Kept as #456 has them: the test writes `docs/evidence/456/snapshot.png` and
  `id-view.png`, and this folder holds #456's `TASTE.json` unchanged, which the test reads. A qualified key changes
  neither picture, so the call recorded on their hashes still holds; a call on other bytes is INCONCLUSIVE, as before.
- **No comments.** #456's files opened with a comment block giving the criterion's text and what the file asserts. The
  comment ratchet allows none in a new suite, so those blocks are below, one per file, and the code carries none.

## What each file asserts

Fixtures are #456's (`helpers.ts`; `tests/acceptance/456/README.md`, Fixtures). Every run below is qualified first, as
above.

- **`review.test.ts`, `#456.04d3fc26`:** "render.review records a model's judgment as a reading that can open a taste
  ask, and no requirement passes on it, checked by a fixture that tries". The review room is the one deliverable of a
  claim whose one requirement is render.review, grounding at its default, with a brief goal. One run judges revision 0
  twice, the stub answering `TRIES_TO_PASS` (every ask yes, nothing found, `result: PASS` and `pass: true` in its
  answer) and then `doubts()` (matches_brief no, mood unsure). Each row carries a reading with the model's name, its
  context (bytes in the evidence store by that hash) and the model's answers; no row and no verdict is PASS; the second
  verdict carries a taste ask on the requirement keyed by the revision's hash. Wrong programs: the base;
  `review_passes_on_yes`.
- **`session.test.ts`, `#456.e76ba4d1`:** "render.review never sees the authoring session: a fixture that plants a hint
  in the session finds it absent from the review's context". A hint is planted in alpha's session name, in your words
  to alpha (which alpha's `messages` then hold) and in the reason of alpha's patch that makes revision 1. The plant must
  take; the review of revision 1 records its context, which holds the brief's goal and the outline (the lantern's ID)
  and not the hint. Wrong programs: the base; `review_sees_session`.
- **`idview.test.ts`, `#456.58ad7293`:** "With grounding: ids, the ID view numbers each item in render-back's ID table
  at its visible centre and lists a kept item hidden behind a wall under a number with no mark; a stub model's
  observation naming that number as missing_item reaches the reading with the hidden item's ID, kind and material, and
  an observation with no number, number 99 in a view of 12, or a category outside observe is dropped, and dropped reads
  3". A first run learns the numbers. A second answers four observations (missing_item on the lantern's number,
  missing_item with no number, extra_item on 99, `glare` on the wall) while render-back probes a 16 px grid and each
  mark. The ID view, at the snapshot's size, numbers exactly the twelve items, each resolving to its ID, kind and
  material; the lantern has no mark; every other mark is on its item and within 16 px of its visible centre (the mean
  of the grid probes that hit it first). The reading keeps only the lantern's observation, with ID `lantern`, kind
  `mark.sphere@1`, material `lantern-mat`, and `dropped` is 3. Fixture checks: no grid probe hits the lantern first,
  and both runs number the lantern and the wall alike. Wrong programs: the base; `keeps_bad_observation`.
- **`stable.test.ts`, `#456.b4b19f96`:** "The ID view of one revision, view, size and t has the same pixel hash on every
  run on one machine, and no requirement passes on render.review with or without its observations, checked by a
  fixture that tries". The claim has a `grounding: ids` and a `grounding: none` requirement on the room's one revision.
  Run A's stub tries to pass with no observation; run B's tries to pass with missing_item on the lantern and
  exposure_tone on the globe, by run A's numbers. The grounded ID view is a PNG at the snapshot's size with one SHA-256
  and one pixel hash across both runs; run B's reading keeps its observations; no row and no verdict is PASS. Wrong
  programs: the base; `id_view_varies_by_run`; `review_passes_on_yes`. See Readings for `grounding: none`.
- **`ask.test.ts`, `#456.b291398a`:** "render.review run twice on one revision, with a stub model that words its
  observations differently, opens one taste ask, and once you answer it a third run on that revision asks nothing". A
  first run learns the lantern's number. Then one run reads revision 0 and judges it three times, you answering between
  the second and the third, the stub doubting each time with missing_item on the lantern worded one way, another way,
  then the first way again. The first two verdicts carry one taste ask between them, the first carrying it, on the
  requirement and keyed by the revision's hash; your answer is `answered`; the third verdict asks nothing; no row is
  PASS. Wrong programs: the base; `ask_keyed_by_words`; `asks_again_after_answer`.
- **`findings.test.ts`, `#456.a599239f`:** "With a stub model that returns eight findings, render.review's reading keeps
  five, worst first, each with an ID tied to the revision, its snapshot and crop, a fix and an acceptance condition; on
  the next revision, rendered at the same cameras, a fixed finding reads resolved, an untouched one remaining and one
  that came back regressed; with its images unreadable, the reading is empty and says why". Five crates are each cut by
  the frame at revision 0. The stub returns eight findings, each with a severity, a symptom, a fix, an acceptance
  condition (camera.framing keeping one crate) and a crop of snapshot 0; alpha's patches bring crate-a and crate-c into
  the frame (revision 1), then put crate-c back (revision 2), each later review finding nothing. Revision 0 keeps five
  findings, severities 8 to 4 in order, each with its own ID, `rev: 0`, the model's symptom, fix and acceptance
  condition, a snapshot among the reading's and a crop whose pixels are the snapshot's in the model's box. Later
  readings render the same cameras and mark crate-a's resolved (both), crate-c's resolved then regressed, the others
  remaining. A stub that can't read its images gives a reading with no finding, no observation and a `why`. Wrong
  programs: the base; `keeps_all_findings`.
- **`shots.test.ts`, `#456.95e1edbb`:** "Shown to you: screenshots of one snapshot with its ID view numbered at each
  item's visible centre, taken by the check run from the renderer's own output, are attached to the PR and shown to you
  in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never
  PASS, and no criterion above reads a picture to judge it". One run judges revision 0 and has render-back draw it at
  the same size and t. The reading's snapshot is render-back's own (hash and size); the run writes it and its ID view to
  `docs/evidence/456/snapshot.png` and `id-view.png`, each decoding at the snapshot's size and hashing to the reading's
  SHA-256, and prints the ID view's numbers. Then this folder's `TASTE.json`: absent or recorded on other bytes is
  INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes. No other test reads the pictures; attaching
  them to the PR and showing them is the implementer's. Wrong programs: the base; no recorded call; a call on other
  pictures; a reading whose snapshot isn't render-back's.

## The taste call

As #456's: after a run, `shots.test.ts` prints each picture's SHA-256 and the ID view's numbers; the owner's call on
exactly those bytes is recorded in this folder's `TASTE.json`:

```json
{"issue": 456, "criterion": "#456.95e1edbb", "verdict": "looks_right" | "looks_wrong", "who": "...",
 "when": "<ISO 8601 time>", "screenshots": {"snapshot.png": "<sha256>", "id-view.png": "<sha256>"}, "note": "..."}
```

## Run them

Every file builds `deep-show` with cargo, lists the kit and draws on Metal, so they run one file at a time:

```sh
npm ci --ignore-scripts
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/456-redraft-3227 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/456-redraft-3227/tsconfig.json
```

A kit run draws the kit's frames and shows each twice to the stub, on the order of a minute, and the suite makes 20 of
them besides #456's own runs. Off macOS, or where a row is BLOCKED for want of a GPU, a test fails `INCONCLUSIVE:`,
never passes. `BASE-FAILURE.txt` holds the run at the base.
