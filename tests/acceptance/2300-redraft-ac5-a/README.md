# Redraft for #2300's fifth criterion: a pad row past 16 graphemes refused at check

A blind redraft of one part of criterion #2300.9a94a66f, the fifth:

> At the reference window and at a 390 px wide view, every cell of an 8-row, 16-grapheme grid lies inside the safe area
> and no two cells overlap, read from the evaluated boxes; a `pad` with a 17-grapheme row is refused at check, naming
> the control and the row. Each of the first criterion's moves announces the grapheme it lands on

This folder tests only "a `pad` with a 17-grapheme row is refused at check, naming the control and the row". The first
draft's test for that part passed on the base, so it proved nothing (design: Dogfooding, Proven on the base). This
redraft must fail on the base at an assertion and pass on a correct implementation.

## What was read

- Issue #2300: its Scope, its Fields (`pad: {rows: [string] ≤ 8 | copy key}`, each row at most 16 graphemes) and its
  criteria.
- `docs/technical-design.md`: Control and input track; Dogfooding (Proven on the base).
- `docs/canvas-primitives.md`: Control; Control: text; Control: picks on rows and grid focus; Control: actions, key
  repeat and gamepads; Control: kinds as a registry; Text `text@1`: entries.
- At the base `fc50244c18`, only to learn surfaces and conventions: `crates/deep-show` (`main.rs`'s scenario and
  `deep_show` call, `hub.rs` and `hub/reply.rs`'s outcomes, `hub/revise.rs`'s check phases);
  `crates/deep-canvas/src/document/check/check_assemblies.rs` (`check_controls`, `CONTROL_FIELDS`);
  `crates/deep-canvas/src/document/mod.rs` (an issue's JSON); `crates/deep-canvas-input/src/text.rs` (the text
  control's check); `scripts/proof-binaries.mjs`, `scripts/alone-lint.mjs`, the comment and wait ratchets; the suites
  `297/`, `542/` and `900/` (the `deep_show` scenario, a text control's fixture), `307/` and `2372-redraft-b/`
  (`DEEP_BIN_DIR`).

No other worktree, branch, pull request or session folder was read, and nothing under `tests/acceptance/2300*` but this
folder.

## The surface

`deep-show run` (#393: one JSON scenario on stdin, one answer line `{"ok": true, "replies": [...]}`), the binary that
holds the document check and the text control, driven as #297's and #542's suites drive it. The test presents three
documents with the agent's `deep_show` (`include: ["issues"]`) and reads each reply's `outcome` and `issues` (`code`,
`severity`, `ids`, `path`, `actual`, `what`). Each panel is the reference window, 1512 × 982.

The three documents are one figure with one text control, `initials` (`kind: text`, class document, role `textbox`,
`text: {max_bytes: 256, lines: one}`):

1. with no `pad`;
2. with `pad: {rows}`, 8 rows of 16 graphemes, 128 distinct Latin letters and digits;
3. the same `pad` with row 5 (counting from 0) holding a 17th grapheme, Ą (U+0104).

## What it asserts

- Document 1 is presented with no error (the fixture is sound).
- Document 2 is presented with no error: 8 rows of 16 graphemes are inside the Fields' caps, and the criterion's own
  first part says that grid fits both views.
- Document 3 is refused at check (an outcome other than `presented`). Among the errors it raises that document 2 doesn't
  (compared by code and path), one names the control and the row.

## Choices the issue and the design don't give

- **Naming the control**: the error's `ids` hold `initials`, its `control` is `initials`, or its path has the segment
  `initials`.
- **Naming the row**: the error's path has `rows/5`, its `row` is 5 or the row's string, or its text holds the
  17-grapheme row's string and no other row's. Row indexes count from 0, as a document path does. An error that quotes
  the whole `pad` doesn't name a row.
- **The row is new to the 17-grapheme document**: an error the 16-grapheme document raises too doesn't count. Without
  that, a check that refuses every `pad` would pass.
- **Refused at check**: `deep_show`'s outcome isn't `presented`, as #297's suite reads it. The base answers `refused`.
- **The graphemes**: A to Z, a to z, 0 to 9, U+00C0 to U+00FF without × and ÷, U+0100 to U+0103 (Ā ā Ă ă): 128 in all; then Ą (U+0104) as the 17th. All are
  letters or digits, one code point and one grapheme each, so no font or input-method rule bears on them. The grid's
  size is the criterion's own, 8 by 16.
- Either of the issue's two refusals passes this test, the 16-grapheme cap or a grid that doesn't fit the view, as long
  as it names the control and the row.

## Why it fails on the base

At the base, `check_controls` refuses every control field missing from `CONTROL_FIELDS`, and `pad` is missing. So
documents 2 and 3 both get `unknown_field` with ids `["initials"]`, path `controls/initials/pad` and the whole `pad` as
`actual`. The test fails at its assertion that document 2 is presented. Past that point it would still fail, because
document 3 raises no error with a code and path that document 2 lacks. The first draft passed on the base because base's
`unknown_field` already names the control, and its `actual` quotes every row.

## Run it

```sh
npx vitest run --root tests/acceptance/2300-redraft-ac5-a --testTimeout=1800000
npx tsc --noEmit -p tests/acceptance/2300-redraft-ac5-a
```

The file builds `deep-show` once in `beforeAll` (`cargo build --locked --bin deep-show`, the default features), honoring
`CARGO_TARGET_DIR`, and copies it to a temporary folder. When `DEEP_BIN_DIR` is set, it runs `$DEEP_BIN_DIR/deep-show`
and builds nothing. If cargo can't run, the result is `BLOCKED`, never a pass. It starts only `cargo` and `deep-show
run`, and waits for each. Its evidence store and binary copy are temporary and deleted afterwards. There are no twins,
because the test fails on the base, and no `lane.json`, because the binary comes from `DEEP_BIN_DIR` when the run
supplies one.

## Redraft after the base run

The first base run of this folder failed at the fixture's own check ("8 rows of 16 graphemes": the last row held 14),
not on the feature: the grapheme list held 126, not 128. It now adds U+0102 and U+0103 to the grid and takes U+0104 as
the 17th grapheme. Counted with Node's `Intl.Segmenter`: 128 distinct, 8 rows of 16, and row 5 of the long pad 17.
