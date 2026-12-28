# Blind redraft for #2300's fifth criterion: the 17-grapheme row refused at check

Criterion `#2300.9a94a66f`, the part "a `pad` with a 17-grapheme row is refused at check, naming the control and the
row". The first draft's test for it passed on the base commit `fc50244c18`, so it proved nothing (design: Proven on the
base). This redraft was written blind from the issue, `docs/technical-design.md` (Control and input track; Dogfooding;
Proven on the base) and `docs/canvas-primitives.md` (Control; Control: text; Control: picks on rows and grid focus;
Control: actions, key repeat and gamepads; Control: kinds as a registry; Text `text@1`: entries). No other worktree,
branch, pull request or `tests/acceptance/2300*` folder was read.

## Why the first form passed on the base

At the base, `check_controls` (`crates/deep-canvas/src/document/check/check_assemblies.rs`) refuses every control field
it doesn't list as `unknown_field`, with `ids: [<control>]`, path `controls/<control>/pad` and `actual` the whole `pad`
value, so a 17-grapheme row is "refused, naming the control", and its text is in the issue's value, without any row cap.

## What this test adds

The issue's Fields give the cap: each row at most 16 graphemes. So the same `pad` with that row at 16 graphemes must be
taken at check, and only the 17th grapheme makes the refusal. The test shows three documents in one `deep-show run`
scenario, each through the agent's `deep_show` with its issues:

1. the text control `initials` with no `pad`: presented (passes on the base);
2. the same control with `pad: {rows: ["0123456789", "ABCDEFGHIJKLMNOP"]}`: presented with no error (fails on the base
   at this assertion, refused as `unknown_field` at `controls/initials/pad`);
3. the same control with `pad: {rows: ["0123456789", "ABCDEFGHIJKLMNOPQ"]}`: not presented, and an error names the
   control (`ids` holds `initials` or the path is under `controls/initials`) and the row (the path is at `rows/1`, or the
   issue's `actual`, `what` or `path` holds the row's text).

## Choices the issue and design don't give

- The surface: `deep-show run`'s `deep_show` call with `include: ["issues"]`, which runs the document check and the
  input module's text-control check (`hub/revise.rs`), as #542's and #900's suites drive it.
- The document: a figure with a 2D camera, a rect and a transport, in #542's fixture form, with no logic item and no
  entry text, so no font range applies to the rows; ASCII graphemes only.
- The 17-grapheme row is the second row, so naming it by index means `rows/1`.
- "Naming the row" is read as the path at that row or the row's text in the issue; an index only in prose isn't read.

## Run

```sh
npx vitest run --root tests/acceptance/2300-redraft-ac5-b --testTimeout=1800000
npx tsc --noEmit -p tests/acceptance/2300-redraft-ac5-b
```

The file builds `deep-show` once in `beforeAll` (`cargo build --locked --bin deep-show`, honoring `CARGO_TARGET_DIR`),
or takes it from `DEEP_BIN_DIR` when that is set. No twins: the test fails on the base at an assertion.
