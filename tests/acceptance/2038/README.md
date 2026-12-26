# Acceptance tests for #2038: 2D and screen words in the scene recipes

Written first, blind, from issue #2038 (its scope, five acceptance criteria, proof and oracle lines, the class
inventory note and its one comment naming #2890's census), the design sections it links and base commit
`fa4e657bee61ad16d5baf371015b4d6719743aad`. No implementation existed and none was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #2038 and `node scripts/design-section.mjs --issue 2038`: Units and axes (2D in `u`, y down, origin top
  left; degrees in documents), Recipe (derived items `<instance>.<step>`), Auto layout (`layout`, `padding`, `gap`,
  `width`/`height` `fill`, `resize`), Pack (census rows and their closed reasons; a familiar-names recipe states its
  conversions; an input it can't honor is refused by name). `docs/technical-design.md` "How we know version 0 works".
- `AGENTS.md`.
- At the base, for call shapes only: `tests/acceptance/5519/` (folder shape, lane file, twins), `433/helpers.ts`
  (imported: `useShow`, `useDir`, `scenario`, `show`, `runShow`, `derivedOf`, `none`, `failsNaming`), `2890/`
  (census runner), `3032/twins.json`, `408/helpers.ts` (`boundsQuery`, `boundsOf`: `deep_query` `paths`, `at`,
  `values[path][0]`), `674/` (a board document with a declared asset; the evidence store put);
  `crates/deep-show/src/familiar.rs` (planted twins rewrite a pack's manifest, recipes and `census` inlined),
  `crates/deep-show/src/query.rs` (`items/<id>/bounds`), `crates/deep-canvas/src/document/close.rs` (`census_fix`,
  `no_kind`), `packs/{census,refused,aliases}.rs`, `packs/scene_m-1.2.0`, `scripts/census.mjs`,
  `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs`.
- The pinned reference listing, `~/.deepbuild/fetched/scene_m/e83fd0904c13356ed1d4c3d09f8bb9132bdc6b77/gdextension/extension_api.json`,
  for the engine's property and constant names (`position`, `rotation`, `scale`, `texture`, `centered`, `offset`,
  `size`, `size_flags_*` with `SIZE_FILL`/`SIZE_EXPAND_FILL`, `anchors_preset` with `PRESET_FULL_RECT`, `columns`).

## The surface under test

Fixed by the coordinator's brief and used as given:

1. `packs/scene_m-1.3.0`, `pack.json` `name` `scene_m`, `version` `1.3.0`, installed as `{id: "deepbuild/scene_m",
   dir: "<repo>/packs/scene_m-1.3.0"}` and named `deepbuild/scene_m@1.3.0` in a document's `packs`. It keeps 1.2.0's
   four 3D aliases and adds twelve: `Node2D`, `Sprite2D`, `Label`, `Control`, `Panel`, `PanelContainer`,
   `MarginContainer`, `CenterContainer`, `HBoxContainer`, `VBoxContainer`, `GridContainer`, `Button`.
2. A word is written as the item's `kind`, its inputs as params under the engine's property names. With the pack in
   the document's packs it expands like a recipe instance. Installed but not in the document's packs, it gets an
   `unknown_kind` notice at `items/<id>/kind` whose fix names `deepbuild/scene_m@1.3.0`. A census-refused word as a
   kind is an `out_of_range` error at `items/<id>/kind` with fix `deepbuild/scene_m@1.3.0 refuses \`<word>\`:
   <reason>; write <target> instead.` and a close entry `{name, refuses, reason, target}`.
3. Derived items: `<id>.node` `group@1`, `<id>.sprite` `image@1`, `<id>.label` `text@1`, `<id>.frame` `frame@1`
   for the Control words, and for `Button` `<id>.frame` plus `<id>.label` (its `press` control isn't read here).
4. Inputs: px one for one to `u`, radians to degrees, y down in both. `Sprite2D`'s `texture` is an asset sha256 and
   `texture_size` its pixel size (a disclosed departure from "only the inputs the tool requires": the check can't read
   it from the asset), `centered` defaulting to true. Control words take `position`, `size`, `size_flags_*` and
   `anchors_preset`; a later coordinator correction says `Label` takes only `position`, `text`,
   `horizontal_alignment` and the two size flags (no `size`, no `anchors_preset`, each refused by name). No test
   writes either on a Label.
5. Parenting: an item whose `parent` names a word's instance hangs under what it makes; a word under a plain
   `frame@1` hangs under that frame.
6. Reads through `deep-show run`: the `deep_show` reply's `expansions`, `issues`, `notices`; `deep_query`
   `items/<derived id>/bounds` (`[[x0, y0, 0], [x1, y1, 0]]`, the drawn box, rotation included) and the new
   `items/<derived id>/corners` of an `image@1`: four drawn corners `[[x, y], …]`, top-left texel corner, top-right,
   bottom-right, bottom-left, after every transform.
7. `packs/scene_m-1.3.0/census.json` in #2890's shape; `node scripts/census.mjs --check` passes. Mapped rows: the
   four 3D names and the twelve words. `MainLoop`, `Timer`, `VisibleOnScreenEnabler2D`, `HTTPRequest` and
   `MultiplayerSynchronizer` refused, each with a reason and a target; `MainLoop`'s and `Timer`'s targets name a step
   count in a `logic@1` item. The tests read reasons and targets from the census, never their text.

What these tests invent: the board documents (profile `board`, the picture declared in `assets` as `picture` and put
in the scenario's evidence store), item IDs, and the picture: a 64 × 32 RGB PNG written at test time
(`picturePng` in helpers.ts) with a 4 × 4 block of a different color in each corner (red top-left, green top-right,
blue bottom-right, yellow bottom-left) and an asymmetric white L inside, so a reflected or wrongly turned picture with
the same bounds gives other corners.

## Criteria to tests

| Criterion | Tests | Planted twins |
|---|---|---|
| AC1 `#2038.7d380e5b` | sprite.test.ts: `sprite` (Sprite2D 64 × 32, at (100, 50), 1.5708 rad, scale 2, under Node2D `root` at (10, 10)) has bounds x 78..142, y -4..124 within 0.5 u and corners (142, -4), (142, 124), (78, 124), (78, -4); `local` (the same picture at (100, 50), unturned, no parent) has bounds 68..132 × 34..66 and corners in order, the local Sprite2D rectangle centred on its position. oracle.test.ts: BLOCKED (below) | `scene2d_angle_as_written` misses the turned bounds by more than 30 u, naming Sprite2D; `scene2d_top_left_at_position` moves the unturned picture by (32, 16) u, half its size, naming Sprite2D |
| AC2 `#2038.f45c7be2` | column.test.ts: VBoxContainer `column`, size [200, 300], separation 8, no padding, holds Buttons `first`, `middle` (`size_flags_vertical: SIZE_EXPAND_FILL`), `last`; the column frame is 300 u tall, `last` keeps `first`'s hug height h, `middle` is 300 - 2h - 16 within 1 u | `scene2d_expand_dropped` leaves `middle` at h and fails only on it, naming `middle` |
| AC3 `#2038.43ccb841` | anchor.test.ts: Panel `panel` with `PRESET_FULL_RECT` under plain `frame@1` `parent` at (40, 30), 1280 × 720 and then 1920 × 1080: `panel.frame` has the parent's box within 1 u both times | `scene2d_full_rect_fixed` passes the first and fails the second, naming `panel` |
| AC4 `#2038.87ca8e70` | refusals.test.ts: the five refused rows (reason from the closed list, a target; Timer's and MainLoop's name `logic@1` and a step); documents writing `Timer` and `MainLoop` as kinds, the pack in their packs, each refused at `items/<id>/kind` with the row's sentence in the fix, the close entry carrying the row's reason and target, and nothing drawn | `scene2d_timer_target_removed` fails naming Timer (MainLoop unchanged); `scene2d_mainloop_target_removed` fails naming MainLoop (Timer unchanged) |
| AC5 `#2038.c52d04cc` | words.test.ts: the mapped census rows and the aliases are exactly the 16 names and `census.mjs --check` passes with `scene_m@1 maps 16 of`; one document of the 12 words gives 0 `unknown_kind`, no error and each word's derived items with the pack in its packs, and 12 `unknown_kind` notices, one per word at `items/<id>/kind`, each fix naming the pack, with the pack only installed | `scene2d_alias_dropped` gives exactly one `unknown_kind`, at `items/grid/kind`, naming GridContainer |

Each title starts with its criterion's ID as a literal: the first 8 hex digits of SHA-256 of the checkbox text,
trimmed, whitespace collapsed (recomputed from the issue). `twins.json` maps the IDs to the twins.

## Planted twins

Each is a value of the scenario's `planted`, applied by deep-show at install to the manifest of
`deepbuild/scene_m@1.3.0` (recipes and `census` inlined), as `crates/deep-show/src/familiar.rs` does, and reachable
only there. Each must install cleanly.

- `scene2d_angle_as_written`: in `scene_m.sprite_2d@1` and `scene_m.node_2d@1`, the drawn rotation is the
  `rotation` input as written, taken as degrees (the radians-to-degrees conversion removed).
- `scene2d_top_left_at_position`: in `scene_m.sprite_2d@1`, `centered` is ignored and the picture's top-left texel
  corner is put at `position` (plus `offset`), as if `centered` were false.
- `scene2d_expand_dropped`: in every Control word recipe, `size_flags_horizontal`/`size_flags_vertical`
  `SIZE_EXPAND_FILL` is accepted and drawn as `SIZE_FILL`: the derived frame keeps hug along its container's axis,
  no `fill`.
- `scene2d_full_rect_fixed`: in every Control word recipe, `PRESET_FULL_RECT` gives the derived frame a fixed
  width 1280 u and height 720 u at its parent's top-left, with no `resize`.
- `scene2d_timer_target_removed`: the census `names` row of `Timer` loses its `target`; state and reason kept.
- `scene2d_mainloop_target_removed`: the same for `MainLoop`.
- `scene2d_alias_dropped`: the alias `GridContainer` is removed from `aliases`, its census `names` row becomes
  `{name: "GridContainer", state: "open"}` and each of its mapped `params` rows becomes `open` (so the pack check
  still accepts the pack); its recipe stays.

## The oracle

The issue's oracle (upstream tests pinned by commit for 1 of 5 criteria) lives at `doneright/oracles/issues/2038.md`
in DeepBuildAI/deepbuild, branch doneright. `gh api` answered 404 to this account, once, when the suite was drafted.
The page doesn't say here which criterion it covers; oracle.test.ts is tagged AC1, the criterion the issue's sprite
control note speaks of (the local Sprite2D rectangle), a guess. It always fails reading `BLOCKED: …; this is not a
pass` with one unblock ask: read access to that page, or the page pasted, so a blind redraft can add the pinned tests
and their runner. It never passes.

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2038 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2038/tsconfig.json
```

Each deep-show file builds `deep-show` itself (#433's `useShow`, `cargo build --locked --bin deep-show
--no-default-features --features full`), so the folder runs alone (`lane.json`). Every test is CPU only. The census
test needs the engine listing cached at its pin (`node scripts/fetch-lock.mjs fetch`, network only with the owner's
OK). `BASE-FAILURE.txt` is a placeholder: the coordinator produces the base run elsewhere.
