# Acceptance tests for #4215: a render-back and a deep_query build no presentation

Written first, blind, from issue #4215 (its body, Scope, four acceptance criteria and Proof), the design section it links
(`docs/canvas-primitives.md`, Render-back), `docs/technical-design.md` (Dogfooding), `AGENTS.md` (Proof) and the base commit
`0c4a8e6a2` (`origin/main`). No implementation of #4215 was seen. The implementing agent doesn't edit these files; a dispute goes
to a blind redraft of this job.

Criterion IDs (`scripts/proof-change.mjs`, `criterionId`): AC1 `#4215.cde4b4d2`, AC2 `#4215.d56504e8`, AC3 `#4215.c08bd2fe`,
AC4 `#4215.9d6dc037`. Every test's name starts with its criterion's tag.

## The surface

The canvas core is `deep-show canvas` (`crates/deep-show/src/canvas_side.rs`), driven as the hub drives it: one JSON line in
(`{"world": …}` or `{"call": …}`), one answer line out, `{ok, reply, presented, held}` (`core.mjs`, `openSide`). The binary is
`DEEP_BIN_DIR`'s or this checkout's `target/debug/deep-show`, built by `../3262/side.mjs`'s `showBinary`. AC4's hub test reaches
the hub through `deep mcp`, with #806's own helpers (`../806/helpers.ts`, `../806/figure.ts`).

## Counting rasterizations (AC1)

The core exposes no count of rasterizations: its `count` call (`Call::Count`) counts only `piece_checks` and `compiles`, and no
such count is invented here. What the core does with each writer layer's picture is named by the design and the code: it is kept
in the evidence store by its hash (`presented.layers[].picture`), written only when the file is missing. So the test reads the
picture hashes a whole revision presented, one per document on the panel, removes those files from the core's evidence store,
sends the render-back (or the `deep_query`), and counts the pictures written again. The render-back's own snapshot hashes are left
out of the count. On the merge base each is rasterized again, one per document on the panel (4 of 4).

## The timed reading (AC2)

`ac2-service.test.ts` is the lane's timed file. It sets up the panel by showing every document while its panel is hidden, then
sends a world with all of them on the main panel, so the setup itself doesn't rasterize a picture per document per show. It then
times five render-backs of document 1 with 1 and with 256 documents on the panel, and compares the medians (at most 1.5 times).
Each reading is printed with its 1-, 5- and 15-minute load and the machine's thermal state (`pmset -g therm` on macOS, the
thermal zones on Linux).

## Comparing with the merge base (AC3)

`fixtures/base-replies.json` holds the replies the merge base gave, recorded by `record-base.mjs` on a build of the base commit
(it names the commit it was recorded at). `replies.mjs` plays each scenario on a `deep-show canvas` of its own: #393's and #384's
scenarios as #806's suite plays them and #806's two-session figure scenario (`../3262/scenarios.ts`, `TRANSCRIPTS`), and #2896's
1,000-row document read page by page by `next` (rows at two caps, `refs_to`) and rendered back. After each scenario it renders back
and queries every document a session showed, at the last revision it made. For every `render_back` and `deep_query` answer it keeps
the call, outcome, code, rev, issues, snapshot hashes and rows (`rows`, `next`, `visible`, `hidden`, `cut`); the test asserts each
scenario's list equals the base's. On the base this test passes, as it must; the planted core `twins/core-cuts-a-row` (one row
cut from every reply that has rows) fails it.

Re-record only on the merge base, never on a change: `node tests/acceptance/4215/record-base.mjs` from the checkout's root (it
loads the scenarios through vite, as vitest does, since #806's helpers are TypeScript importing `.js` paths).

## Planted programs

`twins.json`: AC3 to `core-cuts-a-row`; AC4 to `core-drops-presented`, a core whose answer drops `presented` from every revision
(`hub.presented_revision(doc)` replaced by `None` in `answer`). AC4's tests pass on the base and fail on that twin: the core's
answer to a whole revision and a patch carries no `presented`, and the hub records no revision (#806's `expectRecorded`).
On the Spark the hub test is BLOCKED at the stand-in's SessionStart, as #806's own hub tests are there (BASE-FAILURE.txt); it needs
a machine where #806's suite runs.

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/4215
```

Each test makes its folders under `/tmp/dh4215-*` and stops only the processes it started, by PID.

## Redraft

`twins/core-cuts-a-row/lines.json` was redrafted blind: its edit found `query::set_room(None);` followed by
`let Some(mut drawn) = drawn else {`, and after main moved `crates/deep-show/src/canvas_side.rs` new lines sit between the two, so
the edit matched nowhere and the proof lane couldn't plant it. The redraft finds `query::set_room(None);` followed by the
`if let (Call::Show(show), Some(doc)) = (&parsed, &doc) {` line, once in the file, and puts the same wrong program there: the
reply's `rows`, when it has them, lose their last row. The twin's name and `twins.json` are unchanged. Read for it: issue #4215,
its design sections (`scripts/design-section.mjs --issue 4215`), this folder (`README.md`, `ac3-replies.test.ts`, `replies.mjs`,
`core.mjs`, `twins.json`, `twins/`) and `canvas_side.rs` as the change holds it, not its history or any other change to the core.
