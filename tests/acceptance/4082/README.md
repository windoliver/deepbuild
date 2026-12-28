# Acceptance tests for #4082: a wrapped label that fits its box is cut with an ellipsis

Written first, from issue #4082 (its report, its Expected line and its two acceptance criteria) and base commit
`eebfcf019` ("Merge pull request #4088 …", main; the job was briefed with `f3a568730`, an ancestor whose
`crates/deep-text` and `crates/deep-text-lines` are byte-identical to it; only `crates/deep-text-gpui`'s manifest and
17 lines of its `lib.rs` differ), by a job that never saw an implementation; none
existed. The issue links no design section (`node scripts/design-section.mjs --issue 4082` prints none). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #4082: the quoted text, "shaped at width 488 with no line limit" with a default `Label`, which reads
  `ellipsized: true` on 3 lines at the base; Where (`crates/deep-text/src/shape.rs`, `fits`); Expected ("wraps onto as
  many lines as it needs. It is cut with an ellipsis only where one unbreakable run is wider than the box"); criteria
  `#4082.b4bf1d6d` and `#4082.60aa6582`, their IDs computed from the live text as `scripts/proof-change.mjs`'s
  `criterionId` computes them.
- At the base, for surfaces only: `crates/deep-text/src/shape.rs` (`Spec::label`, `Shaper::shape`, `fits`, `Shaped`),
  `crates/deep-text/src/cache.rs` (`Planted`, `plant`), `crates/deep-text-lines/src/main.rs` (the `deep-text` binary:
  `shape`, `--planted <name>`, `read_spec`), `crates/deep-text-gpui/src/lib.rs` (`Label`, `Label::new`, `shape`),
  `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (`lane.json`), and as conventions `tests/acceptance/856/`,
  `390/`, `1430/`, `3625/` and `3799/`.
- Not seen: any other branch, worktree, pull request, stash or issue comment.

## The surface under test

`deep-text shape` (crates/deep-text-lines), JSON lines on stdin, one reply per line, built with
`cargo build --locked --bin deep-text` and run from `target/debug/`. An input `{text, box: {w}}` with no `max_lines`
builds exactly `Spec::label(text)` with `width: Some(w)`: the body role's family, 13 px, weight 400, line height
`None`, start-aligned, no line limit, not bound, not masked. That is the spec `deep_text_gpui::Label::new(text)` with
`width` set hands to the same `Shaper::shape`, so the binary sees the behavior the issue reports with nothing between
it and `shape.rs`. It is the smallest surface outside the crate that reads `shape`'s result; a Rust test would need a
`[[test]]` entry in a crate manifest, outside this folder. Each input asks `run: true`, so the reply carries the run's
line count beside `shown` and `width`.

The binary's reply has no `ellipsized` field; `shown` is the text as drawn, which `shape` sets to the cut with its `…`
whenever it ellipsizes, so a run that shows the text exactly as written was not ellipsized.

## The plant the implementer adds (AC1)

`cuts_wrapped_label`, selected as the existing plants are: `deep-text shape --planted cuts_wrapped_label`, setting a new
`Planted::CutsWrappedLabel` through `cache::plant`. The wrong program is the shaper as at the base: a label with a
width and no line limit whose wrapped run measures wider than its box, as the base measures and breaks it, is read as
overflowing (`run.width > width + 0.01`) and cut with an ellipsis, so the issue's text shows "…" after "a message's
headers". It must cut the issue's text at width 488; if it doesn't, the plant test fails ("the check found nothing
wrong"). At the base the binary refuses the name (`{"ok":false,"code":"bad_input"}`, exit 2).

## The tests

| Criterion | File, test | Asserts | Wrong program it fails on |
|---|---|---|---|
| `#4082.b4bf1d6d` | `ac1-wrapped-label.test.ts`, "the issue's text at width 488 with no line limit is not ellipsized and shows every word" | the issue's text at `box.w` 488 shows no `…`, every word in order, exactly as written, on at least ceil(unwrapped width / 488) lines (the same text with no box gives the unwrapped width), so a run that stays on one line past its box doesn't pass | the base, which cuts it (BASE-FAILURE.txt); a shaper that drops wrapping to avoid the cut |
| `#4082.b4bf1d6d` | `ac1-wrapped-label.test.ts`, "the planted shaper cuts_wrapped_label … fails the check, naming the text" | the same check, run on `--planted cuts_wrapped_label`'s replies, finds failures and every failure quotes the whole text | a plant that doesn't cut the text; a check that doesn't name it; the base, which has no such plant |
| `#4082.60aa6582` | `ac2-wide-word.test.ts`, "a one-word label wider than its box of 120 px is cut to fit with an ellipsis" | `Pneumonoultramicroscopicsilicovolcanoconiosis` is wider than 120 px alone; at `box.w` 120 it shows the word's start and `…`, no wider than 120 px | a fix that never cuts a label with no line limit; one that wraps a too-wide word whole |
| `#4082.60aa6582` | `ac2-wide-word.test.ts`, "the wide-word check fails on the same word drawn whole, uncut, naming the word" | the check, run on that word with `overflow: mask` (drawn whole, never cut), finds failures naming the word | a check that passes an uncut word |

## Readings where the issue leaves a choice

- "Shows every word": every whitespace-separated word of the text in order in `shown`, and `shown` equal to the text.
- "A label whose one word is wider than its box": a label of a single word, wider than its box.
- "As today": cut to the longest start of the word whose run, with `…`, fits the box's width, as `shape` cuts at the
  base; the line count isn't asserted.
- The run's own width at 488 isn't asserted: the issue doesn't say which wrapped line measured wide, and a fix may
  change how a line's width is read.

## Run them

```sh
npm ci                          # once, if node_modules is missing
npm run build --workspaces      # once, if packages/*/dist is missing: vitest.config.ts imports them
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH \
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease npx vitest run --root . tests/acceptance/4082 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4082/tsconfig.json   # type-check (exits 0)
```

Each file first builds `target/debug/deep-text` (a no-op once built) and fails all its tests with cargo's error if the
build fails. `lane.json` runs the folder alone (`binary`: a sibling's cargo build rewrites that binary); no file is
timed or slow. Once built, the folder runs in about a second.

## On the base

See BASE-FAILURE.txt: both AC1 tests fail for the expected reason (the text is ellipsized and loses its last words; the
plant doesn't exist), and both AC2 tests pass.
