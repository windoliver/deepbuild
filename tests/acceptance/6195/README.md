# Acceptance tests for #6195: lengths in `fw` and `fh` draw as their numbers

Written first, blind, from issue #6195 (What happens, Why, its three acceptance criteria), the design and base commit
`3c7d3b1d73` (main on 2026-12-21), by a job that never saw an implementation. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| Criterion | ID | File |
|---|---|---|
| A `text@1` with `size: "0.2fh"` on an 800 × 400 figure draws the same bytes as one with `size: 80`, live, in render-back and in an exported PNG; a planted drawn form that keeps the literal fails, naming the item | `#6195.aa1bd803` | `text-size.test.ts`, 2 tests |
| The same holds for a rect's `box`, a stroke's `width` and an item's `at/pos`, or the field is refused at check, naming its path; none draws a default silently | `#6195.e820fbad` | `lengths.test.ts`, 4 tests |
| Every gallery piece and golden that writes `fw` or `fh` is listed with its frame before and after | `#6195.21a87c44` | `listing.test.ts`, 2 tests |

## Files

| File | Holds |
|---|---|
| `text-size.test.ts` | criterion `#6195.aa1bd803` and its planted program |
| `lengths.test.ts` | criterion `#6195.e820fbad`, one test per field, and its planted program |
| `listing.test.ts` | criterion `#6195.21a87c44`: the listing against the checkout, and a planted piece |
| `helpers.ts` | the build, the `deep-show run` and `deep-show screen` lines, the figure, the PNG decoder and the judge of two drawings; it imports no other suite |
| `twins.json` | each drawing criterion's ID to its planted program |
| `twins/frame_length_draws_default/lines.json` | the line twin of `#6195.e820fbad` |
| `lane.json` | the folder runs alone: it builds deep-show, exports on the Metal device and draws a window |

## What was read

- Issue #6195, and `node scripts/design-section.mjs --issue 6195` (it links no section).
- `docs/canvas-primitives.md`: Conventions every primitive uses → Units and axes (`fw` and `fh` are a fraction of the
  frame's width or height at design size, converted at check); Item and kind (`at: {pos}`); Text `text@1` (`size: f32,
  u = 13`); Rect `rect@1` (`box: [x, y, w, h], u`); Paint (a stroke's `width`); Render-back; Export.
- At the base, for surfaces and house form only: `tests/acceptance/5838/` (all files), `164/helpers.ts`,
  `1638/helpers.ts` (`eval` with `pixels: true`, `render_back`, the `png_seq` export), `2133/` (`helpers.ts`,
  `render-back.test.ts`, `screen.test.ts`), `5734/helpers.ts` (a still export's `000000.png`), `306/`, `149/units.test.ts`;
  `crates/deep-show/src/` `main.rs` (the `planted` field; an unknown name is answered `bad_input`), `answer.rs` (the
  `screen` line: `out`, `t`, `scale`), `screen.rs`, `window.rs` (`draw`), `frames.rs` (`eval`'s `snapshots`),
  `export.rs` (`parse`: `range: {still: {t}}`), `export/run.rs`; gallery pieces in `crates/deep-show/gallery/` for the
  shapes of `text@1`, `rect@1` and a stroke. `crates/deep-canvas/src/document/expands.rs`'s `drawn` and `check.rs`'s
  `lower` were not read.
- Nothing was run but `node --check`-level checks: the typecheck, `scripts/comment-ratchet.mjs` and
  `scripts/wait-ratchet.mjs`. No cargo, no deep-show.

## The figure and the four surfaces

Every document is `profile: "figure"`, `size: [800, 400]`, shown in panel `p1` at `[0, 0, 800, 400]` by the session
`sess-6195`. For each document, `drawn` (helpers.ts) runs:

1. one `deep-show run` line with four calls: `deep_show` (with `include: ["issues"]`), `eval` at t 0 with
   `pixels: true`, `render_back` of revision 1 at t 0, 800 × 400, and `export` with `video.codec: "png_seq"`,
   `range: {still: {t: 0}}` into a fresh folder. It reads `eval`'s `snapshots[0].sha256`, `render_back`'s
   `snapshots[0].sha256` (outcome `presented`), and the SHA-256 of the export's `000000.png` (outcome `exported`);
2. one `deep-show screen` line with the `deep_show` call alone, `window: [800, 400]`, `t: 0`, `scale: 1`: the live
   window, decoded from its PNG. It is skipped when the show answered an error issue.

A planted test passes its name as the scenario's `planted` on both lines.

**Same bytes.** `eval`, `render_back` and the export are compared by their SHA-256: equal or not. The window is drawn
by GPUI on the GPU, so it is compared by pixels: two windows are the same picture when no pixel differs by more than 8
in any channel (`TOLERANCE`), as #5838's suite compares two runs' windows. A reading where the criterion says "bytes".

## What each test reads

**`#6195.aa1bd803`, `text-size.test.ts`.** The figure holds one `text@1`, `headline` ("Hello", `font: body`, box
720 × 160, at `[40, 120, 0]`), drawn three times: `size: "0.2fh"`, `size: 80` and `size: 13` (the default). The 80
and 13 drawings must be presented with no error and drawn on all four surfaces; if any surface draws them alike, the
test is INCONCLUSIVE (it couldn't tell a size from the default). Then on each surface the `"0.2fh"` drawing must be the
80 drawing. A failure names `text@1 headline`, the surface, and, where the bytes are the 13 drawing's, "the default
size 13". The base fails here: the issue's table has `"0.2fh"` drawn as 13.

- Test 2, the plant: the same judgement with `planted: "drawn_keeps_frame_literal"` on the `"0.2fh"` drawing (a drawn
  form that keeps the literal, so the size reads as a string and takes the default) must fail and name
  `text@1 headline`. The base answers the name `bad_input`, which fails at the line's `ok`.

**`#6195.e820fbad`, `lengths.test.ts`.** The figure holds three `rect@1`s: `panel` (filled, `box`), `edge` (a stroke
of `width` around `[560, 60, 200, 280]`) and `spot` (a 40 × 40 square placed by `at.pos`). The reference has every
length a number: box `[100, 100, 400, 200]`, width `12.5`, pos `[50, 325, 0]`. One test per field writes that one
field in `fw` and `fh`, the rest as numbers:

| Field | Path | Written | Equals |
|---|---|---|---|
| a rect's `box` | `items/panel/params/box` | `["0.125fw", "0.25fh", "0.5fw", "0.5fh"]` | `[100, 100, 400, 200]` |
| a stroke's `width` | `items/edge/params/paint/stroke/width` | `"0.015625fw"` | `12.5` |
| an item's `at/pos` | `items/spot/at/pos` | `["0.0625fw", "0.8125fh", 0]` | `[50, 325, 0]` |

The fractions are powers of two, so each product is exact in binary. A field passes either way the criterion allows:
the `deep_show` reply carries an issue of severity `error` whose `path` is the field's path or under it (a leading `/`
ignored), the refusal at check; or the show is presented with no error and all four surfaces draw what the reference
draws. Anything else fails, naming the item and the path: a default drawn with no issue, an error at another path, a
surface that draws nothing.

- Test 4, the plant: `planted: "frame_length_draws_default"` (each `fw` or `fh` length draws its field's default and
  no check issue is raised) must fail for each of the three fields, naming its item and path. On the base it answers
  `bad_input`.

**`#6195.21a87c44`, `listing.test.ts`: read by a check, in part.** The implementer adds
**`docs/evidence/6195/fw-fh-frames.json`**, `{"pieces": [{"path", "before", "after"}]}`: `path` a repo path, `before`
and `after` the file names of two PNG frames beside the listing (in `docs/evidence/6195/`), the piece's frame on the
base and with the change. The test lists the checkout's tracked gallery pieces (files under a `gallery/` folder) and
goldens (files under a `golden/` or `goldens/` folder, or named `*.golden.*`), outside this folder and the listing's,
and finds those whose text holds a quoted `fw` or `fh` literal (`"0.2fh"`, `"1/300fw"`, `"0.5 fh"`). The listing must
name exactly those, and each named frame must exist and be a PNG. At the base none was found, so a listing with
`"pieces": []` passes once it exists; the base fails because it doesn't.

- Test 2, the plant: the same judgement with a planted piece, `crates/deep-show/gallery/planted_6195_fh.json` writing
  `"0.2fh"`, added to what the checkout holds must fail naming that piece. It reads the real listing first, so it fails
  on the base too.
- **By hand:** that each `before` frame is the piece's frame at the base and each `after` frame its frame with the
  change, and that they show what the change did to it. The check reads only that both exist and are PNGs.

## Planted programs

| Name | The wrong program | Fails |
|---|---|---|
| `drawn_keeps_frame_literal` | the drawn form keeps an `fw` or `fh` literal as written, so the drawing reads a string and takes the field's default, as the base does | `text-size.test.ts` test 2, naming `text@1 headline` |
| `frame_length_draws_default` | an `fw` or `fh` length in a rect's `box`, a stroke's `width` or an item's `at/pos` draws the field's default, and the check raises no issue for it | `lengths.test.ts` test 4, naming each path |

Reachable through the scenario's `planted`; the base answers an unknown name `bad_input`. The base refuses a `box`
and an `at/pos` written in `fw` and `fh` at check (`out_of_range` at the field's path), so those two tests pass there,
and `frame_length_draws_default` is also a line twin, `twins/frame_length_draws_default/lines.json`: it lets the
check pass a `box` param (`form_issue` in `crates/deep-canvas/src/document/check.rs`) and an `at` vector (`check_at` in
`document/check/item_fields.rs`) that holds an `fw` or `fh` literal, and `lower_frame_literals`
(`crates/deep-canvas/src/grammar/unit.rs`) leaves a list's literals as written, so a box or a position written in `fw`
and `fh` reaches the drawing unconverted, and `four` (`crates/deep-canvas-marks/src/scene.rs`) reads a box's string
entries as 0, so the rect draws as an empty box with no issue where the drawing would refuse it (`bad_doc` from
`marks2d.frame` at `items/panel/params/box`, as the base does). **The box row's limit:** the test takes any error issue
naming the field's path as the refusal, so a program that refuses the box only while drawing passes it; the twin is
sized against that, and a head that refuses a string box somewhere else than these four lines passes on the twin.
Its `find` lines are the base's; a change that rewrites them leaves the twin unapplied (`BLOCKED before:`). `twins.json` maps each
drawing criterion's ID to its program. Criterion `#6195.21a87c44` has no program: its listing judge is planted with a
piece in the test itself.

## Run them

On macOS (the export draws on the Metal device; `deep-show screen` is macOS only):

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/6195 --testTimeout=1200000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6195/tsconfig.json
```

- **Build.** `cargo build --locked -p deep-show --bin deep-show`, run once by each of `text-size.test.ts` and
  `lengths.test.ts` and copied to a temporary folder. With no cargo, or off macOS, a drawing test is `BLOCKED:`.
- **GPU and window.** `unsupported_platform` or `gpu_unavailable` in an answer makes a test `BLOCKED:`, never a pass.
- **Runs.** `text-size.test.ts`: 3 documents, each one `run` and one `screen` line, plus 1 planted document (2 lines);
  `lengths.test.ts`: 4 documents and 3 planted ones, 2 lines each. Drawings are kept per file, so a document is drawn
  once. `listing.test.ts` runs only `git ls-files`. Temporary folders are deleted.

## Not run

No test here has run: no implementation exists, and the machine rule kept deep-show off this Mac. There is no
`BASE-FAILURE.txt`; the implementer's first Mac run at the base writes it. Expected there: `text-size.test.ts` test 1
fails with `"0.2fh"` drawn as the default 13 on every surface; `lengths.test.ts` tests 1 to 3 fail with each field drawn
otherwise than its number and no issue naming its path; both planted tests fail at `bad_input`; both
`listing.test.ts` tests fail at the missing `docs/evidence/6195/fw-fh-frames.json`.
