# Blind redraft of #1550's probes after #4382

#4382 retires gpui-kit and gpui-pre and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is
GPUI-shaped. #1550's two probes (`../1550/probe.rs` and `../1550/redraft/probe.rs`) import `gpui_kit` by crate name, so
they can't build once it's gone. #1550's criteria still stand. This folder holds the two probes again, reaching chrome's
text system through surfaces that outlive #4382. The TypeScript tests that drive them (`../1550/helpers.ts`,
`wrap.test.ts`, `shown.test.ts`, `redraft/`) stay as they are: they build the probes by their example names, which don't
change.

It was written by a redraft job that saw only #1550's issue, #4382's issue, #4382's blind acceptance README
(`41bdab42b:tests/acceptance/4382/README.md`) and the base commit, origin/main `66ea68178`. No implementation of #4382
was read. The implementer doesn't edit these files.

## What was read

- #1550's issue body (five criteria) and its suite at the base: `../1550/README.md`, `probe.rs`, `helpers.ts` (the
  probe's build and run), `TASTE.json`, `tsconfig.json`; `../1550/redraft/REDRAFT.md`, `DISPUTE.md`, `probe.rs`,
  `helpers.ts` (the rows probe's build and run).
- #4382's issue body and its acceptance README.
- Base code the probes reach: `crates/deep-replica/Cargo.toml` (the two `[[example]]` entries),
  `deep_replica::headless_context` in `crates/deep-replica/src/lib.rs`, and gpui-pre's
  `HeadlessAppContext::text_system`, `TextSystem` (`new`, `resolve_font`, `layout_width`, `line_wrapper`),
  `LineWrapper::wrap_line`, `WindowTextSystem` (`new`, `layout_line`, `shape_text`) and `WrappedLine`
  (`wrap_boundaries`, `runs`) in `vendor/gpui-pre/src/`.
- For form: `tests/acceptance/1425-redraft-4375/`.

## Old test → new test → criterion

Each probe judges nothing; the tests in `../1550/` judge what it answers. Both probes answer the same JSON-line calls as
before, at the same font (`.SystemUIFont`, 12 px).

| Old | New | Criterion |
|---|---|---|
| `../1550/probe.rs` (`acceptance_1550_probe`): `wrap` on routes `wrap_line` and `shape_text`, and `measure` | `probe.rs` here, same example name, same calls and answers | C1 `#1550.1699487d`, C2 `#1550.575d9695`, C3 `#1550.8fc59257`, C4 `#1550.996d9be7` (with C3's and C4's planted twins, which `../1550/helpers.ts` feeds the probe's advances) |
| `../1550/redraft/probe.rs` (`acceptance_1550_redraft_probe`): `rows` | `rows_probe.rs` here, same example name, same call and answer | C1, C3 as `../1550/redraft/REDRAFT.md` reads `shape_text`'s rows (with C3's planted allow-list twin) |
| The text system from `gpui_kit::platform::current_platform(true).text_system()` | the replica's own: `deep_replica::headless_context().text_system()`. At the base that is the same platform text system (`headless_context` builds its app from `current_platform(true).text_system()`) | C1–C4 |
| `gpui_kit::{font, px, IndentAdjustment, LineFragment, SharedString, TextRun, TextSystem, WindowTextSystem}` | `deep_shell::ui::{…}`, the same names | C1–C4 |
| The probes' `//!` and `///` comments | none: AGENTS.md's no-comments rule. What they said is here and in `../1550/README.md` | — |
| `../1550/wrap.test.ts`, `../1550/redraft/wrap.test.ts`, `helpers.ts` (both) | unchanged | C1–C4 |
| `../1550/shown.test.ts` | unchanged: it drives the replica through `deep-drive`, which names no gpui-kit item | C5 `#1550.54f5f264` |

No criterion is left without a counterpart.

## The surface the implementer provides

Existing, used as it is: `deep_replica::headless_context()`, returning the replica's headless app, kept alive for the
probe's run.

The `deep_shell::ui` names the probes use, with GPUI's signatures (the base's gpui-pre is the reference):

- `HeadlessAppContext::text_system(&self) -> &Arc<TextSystem>` (the type `deep_replica::headless_context` returns);
- `TextSystem::resolve_font(&self, &Font) -> FontId`, `TextSystem::layout_width(&self, FontId, Pixels, char) -> Pixels`,
  `TextSystem::line_wrapper(self: &Arc<Self>, Font, Pixels) -> impl DerefMut<Target = LineWrapper>`;
- `LineWrapper::wrap_line(&mut self, &[LineFragment], Pixels, IndentAdjustment) -> impl Iterator<Item = Boundary>`,
  `Boundary.ix` the byte where a later line starts; `LineFragment::text(&str)`; `IndentAdjustment::NoIndent`;
- `WindowTextSystem::new(Arc<TextSystem>)`, `WindowTextSystem::layout_line(&self, &str, Pixels, &[TextRun], Option<Pixels>)`
  whose result has `.width: Pixels`, and `WindowTextSystem::shape_text(&self, SharedString, Pixels, &[TextRun],
  Option<Pixels>, Option<usize>) -> Result<SmallVec<[WrappedLine; 1]>>`;
- `WrappedLine::wrap_boundaries() -> &[WrapBoundary]` (`run_ix`, `glyph_ix`) and `WrappedLine::runs() -> &[ShapedRun]`
  (`glyphs[k].index`, a byte of the text);
- `font(&str) -> Font`, `px(f32) -> Pixels`, `f32::from(Pixels)`, `SharedString: From<String>`, `TextRun { len, font,
  ..Default::default() }`.

`wrap_line` and `shape_text` are the two routes `../1550/README.md` ("The surface, and why") names chrome text wrapping
by. If after #4382 chrome wraps through one route only, both routes may be that one, as long as each answers the probe's
call.

`crates/deep-replica/Cargo.toml`: the two `[[example]]` entries (they are examples, not `[[test]]` targets, at the base)
keep their names and point at the files here, so each probe runs in the first draft's place. The tests in
`tests/acceptance/1550/` then run exactly as they are, with no diff from the base, as #4382's AC6 requires: same target
names, same `cargo build` arguments, same stdin/stdout JSON-line protocol and answer shapes. No harness or required
features (the tests build with `--features env-plants`, as before):

```toml
# Issue #1550: the probe its acceptance tests run chrome's wrapper through (tests/acceptance/1550-redraft-4382/README.md).
[[example]]
name = "acceptance_1550_probe"
path = "../../tests/acceptance/1550-redraft-4382/probe.rs"

# Issue #1550's redraft of C1 and C3: shape_text's rows as the glyphs each draws (tests/acceptance/1550-redraft-4382/README.md).
[[example]]
name = "acceptance_1550_redraft_probe"
path = "../../tests/acceptance/1550-redraft-4382/rows_probe.rs"
```

`deep-shell` must be a dependency of `deep-replica` (the probes name `deep_shell::ui`), as it will be once #4382 rewires
the replica onto it. `../1550/probe.rs` and `../1550/redraft/probe.rs` then have no target and stay as the first drafts.

`lane.json` here marks the folder alone, as `scripts/lanes-lists.mjs` marks `tests/acceptance/1550/`. It holds no test
file, so it names no slow or timed file; `tests/acceptance/1550/wrap.test.ts` stays in `slow` and the folder stays in
`alone`, where they are.

## Run them

```sh
export PATH=$HOME/.cargo/bin:$PATH
npm ci                                                     # once
npx tsc -p tests/acceptance/1550/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/1550 --no-file-parallelism --testTimeout=600000
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/1550/redraft --no-file-parallelism --testTimeout=600000
```

The tests build each probe with `cargo build --locked -p deep-replica --features env-plants --example <name>`. To build
the probes alone:

```sh
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo build --locked -p deep-replica --features env-plants \
  --example acceptance_1550_probe --example acceptance_1550_redraft_probe
```

## Base run

See `BASE-FAILURE.txt`: the two `[[example]]` paths were pointed here for the run and put back after. The build fails
because `deep_shell` doesn't exist at the base, so every test in `../1550/wrap.test.ts` and `../1550/redraft/wrap.test.ts`
would fail `BLOCKED` with cargo's words. `shown.test.ts` doesn't build the probes.

## What a reviewer may revisit

- The text system now comes from `deep_replica::headless_context()` rather than `current_platform(true)`. At the base
  they are the same object's source; after #4382 the replica's is the one chrome draws with in a check run.
- The font stays `.SystemUIFont` at 12 px, the card's at the base. If #4382 changes the card's font, the font is the
  card's, and `FAMILY` and `SIZE` are the values to change by a redraft.
- `shown.test.ts`'s pictures will change with the renderer, so `../1550/TASTE.json`'s call, made on the base's
  pictures, no longer matches and C5 reads `INCONCLUSIVE` until a new call is recorded. That is C5 working as written.
- If `deep_shell::ui` has no `LineWrapper` (one text stack, one route), the `wrap_line` route has no counterpart and
  `../1550/helpers.ts`'s route list is the part to redraft.
