# Acceptance tests for #5519: the engine's Camera3D as a perspective camera with a fixed horizontal or vertical field of view

Written first, blind, from issue #5519 (its scope, three acceptance criteria with the table of four positions, its
proof line and its oracle line), the design sections it links and base commit `b12478e071` ("Merge pull request #5521
…"). No implementation existed and none was read. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5519, live, and #5539, which it names for the recipe names (open at the base; see "Names" below).
- `node scripts/design-section.mjs --issue 5519`: Pack (a published version never changes; an input a recipe can't
  honor is refused by name at `items/<id>/params/<word>`, never dropped; a census row per parameter of a mapped name),
  Recipe (expanded at check into derived items `<instance>.<step>`; `fw` and `fh`), Camera `camera@1` (`fov` across the
  wider side; `near`, `far`; `target` with `position`), Units and axes (metres, right-handed, +Y up).
- `AGENTS.md`, its Proof section above all.
- At the base, for folder shape and call shapes only: `tests/acceptance/433/` (helpers.ts, transforms.test.ts's camera
  check), `tests/acceptance/2054/` (helpers, fixture, lane file), `tests/acceptance/2890/` (`deep_kinds` `word`,
  `install_pack`, the census); `packs/godot-1.1.0`; `crates/deep-show/src/familiar.rs` (twins of a pack's manifest,
  applied at install through the scenario's `planted`), `packs.rs` (`install_pack` rows per `id@version`), `main.rs`
  (the call list), `extended.rs`, `lengths.rs`, `scene3d.rs`, `probe.rs` (no call answers where a world point lands in
  px on the CPU); `crates/deep-canvas/src/document/packs/{expand.rs,refused.rs,aliases.rs}` (`fw`, `fh`; `refuses`);
  `crates/deep-canvas-scene3d/src/scene.rs` (`Camera::project`, `near`, `far`); `scripts/fetch-lock.mjs`,
  `scripts/fetch-lock.json`, `scripts/census.mjs`, `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs`
  (`lane.json`).
- The engine's release `4.5-stable` on GitHub, metadata only: the tag is commit
  `876b290332ec6f2e6d173d08162a02aa7e6ca46d`; the assets' sizes and SHA-256 digests below.

## Criteria to tests

| Criterion | Tests | Planted twins |
|---|---|---|
| AC1 `#5519.e513954f` (90° at the origin, (1, 1, −4) m, the four positions within 0.5 px, the optical axis centred) | framing.test.ts: the alias and the four positions | `camera_fov_across_wider` fails exactly the landscape KEEP_HEIGHT and portrait KEEP_WIDTH cases |
| AC2 `#5519.a8af1c52` (only the viewport aspect: the landmark against the pinned engine within 0.5 px; near and far read back; translation keeps the frame positions) | defaults.test.ts: the landmark against the engine (BLOCKED until the engine is fetched); the planes and the translated frame | `camera_position_dropped` fails the translated frame, naming position; `camera_planes_auto` fails the read back, naming near and far |
| AC3 `#5519.f6e75436` (an orthographic projection and a nonzero horizontal offset each refused by input name; the previous version expands its existing examples unchanged) | refusals.test.ts: the two refusals; 1.1.0's examples beside 1.2.0 | `camera_offset_dropped` fails, naming h_offset; `range_word_dropped` (#2054's, already in deep-show; at the base its twin of 1.1.0 is refused at install by the pack check's field.effect on omni_range and spot_range, and the test takes either outcome) fails, naming point_r8 and spot_r8 |

Each test title starts with its criterion's ID, the first 8 hex digits of SHA-256 of the checkbox text, trimmed and
whitespace collapsed, recomputed from the live issue. `twins.json` maps the same IDs to the twins.

## The surface under test

What the coordinator's brief fixed, used as given:

- `packs/godot-1.2.0`, `pack.json` `"name": "godot"`, `"version": "1.2.0"`, installed in the scenario's `packs` as
  `{id: "deepbuild/godot", dir: "<repo>/packs/godot-1.2.0"}` and named `"deepbuild/godot@1.2.0"` in a document's
  `packs`. It keeps 1.1.0's three recipes and adds the kind `godot.camera_3d@1` with the alias `Camera3D`.
- An instance expands to one derived `camera@1`, `<instance>.camera`. Inputs: `fov` (deg, default 75), `keep_aspect`
  (`"KEEP_HEIGHT"` default, or `"KEEP_WIDTH"`), `near` (m, 0.05), `far` (m, 4000), `position` (vec3, m, [0, 0, 0]), and
  `projection`, `h_offset`, `v_offset`, which take only the engine's perspective value and 0.
- "The declared viewport" is the document's `size`, read by the recipe as `fw` and `fh`.
- Refusals are issues at `items/<id>/params/<word>`, the instance not drawn (#433's `refusalProblems`).

What these tests invent, each the smallest the criteria need:

1. **The document's camera is the derived one.** Each document of framing.test.ts and defaults.test.ts holds one
   instance `shot` of `godot.camera_3d@1` and names `"camera": "shot.camera"` in its envelope; the check accepts a
   derived item there.
2. **The value forms.** `keep_aspect` is the engine's constant name as text, `"KEEP_HEIGHT"` or `"KEEP_WIDTH"`.
   `projection` is the engine's constant name as text too: `"PROJECTION_PERSPECTIVE"` is the only value taken, and
   `"PROJECTION_ORTHOGONAL"` is refused at `items/<id>/params/projection`. `h_offset: 0.5` is refused at
   `items/<id>/params/h_offset`.
3. **A new deep-show call, `projected`.** `{"call": "projected", "doc": "<doc ID>", "t": "0s", "points": [[x, y, z], …]}`
   answers `{"camera": "<the document's camera item ID>", "size": [w, h], "points": [[px, py] | null, …]}`: each world
   point in metres through the document's own camera as scene3d evaluates it at `t`
   (`deep_canvas_scene3d::scene::Camera::project`), in px of the frame at the document's `size`, x right and y down from
   the top left, one entry per point in order, `null` for a point behind a perspective eye. A document it can't
   evaluate answers `{"code": …}`, as `geometry` does. Nothing else is read from it.
4. **Four planted names** in deep-show's pack twins (`crates/deep-show/src/familiar.rs`'s `PLANTED`, reached through
   the scenario's `planted`), each a twin of `godot.camera_3d@1` in the installed manifest:
   - `camera_fov_across_wider`: the derived camera's `fov` is the instance's `fov` as written, across the wider side,
     whatever `keep_aspect` and the frame say. At 90° it puts (1, 1, −4) m at (1000, 250) on 1600 × 900 and (650, 600)
     on 900 × 1600 for either `keep_aspect`.
   - `camera_position_dropped`: the derived camera stands at the origin whatever `position` says (its look and field
     of view unchanged).
   - `camera_planes_auto`: the derived camera writes no `near` and no `far`, leaving our automatic planes.
   - `camera_offset_dropped`: `h_offset` takes any number and is drawn as 0; nothing is refused at
     `items/<id>/params/h_offset`.
   `range_word_dropped` is #2054's and exists at the base. Its test needs `packs/godot-1.2.0` beside 1.1.0, then
   holds only the expansions: 1.1.0 refused at install or installed with its range word dropped, its light examples
   don't expand as at the base.
5. **The engine's pin rows.** `scripts/fetch-lock.json` gains one row per engine build, its `url`, `sha256` and `size`
   exactly as below (the test refuses any other pin), a `path` of the implementer's choosing and the credit line
   "Godot Engine contributors (github.com/godotengine/godot), MIT License". Their URLs name a release by its exact
   version, not a commit, so `scripts/fetch-lock.mjs lint` must accept a release of `godotengine/godot` by its exact
   version, as it accepts Node's and Git for Windows':
   - `https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_macos.universal.zip`,
     `abb7cabe99fead0bd63ce03bd8c611734b2941f9b90051e8e3b5c6691527954d`, 159601985 bytes
   - `https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_linux.x86_64.zip`,
     `c7316e1fd782ad276a4d985a7673b5976eaaa8d90561a2bea5289210dc53e9ba`, 69032926 bytes

## The oracle

`engine.ts` and `engine/oracle.gd`. The test asks `node scripts/fetch-lock.mjs fetch <url>` for this machine's build
(macOS universal, or Linux x86_64; anything else is BLOCKED). That reaches the network only with
`DEEP_FETCH_NETWORK=1`, so the first fetch is the owner's call, and the cache, `~/.deepbuild/fetched/<path>`, is
outside the checkout. With the zip in the cache at its pin, the test unzips it into its own temporary folder and runs
the engine headless against a throwaway project (`config_version=5` and `oracle.gd`) with `HOME` set to a folder of
the test's own: `--headless --path <project> --script res://oracle.gd -- <cases.json> <seen.json>`. The script adds
one `SubViewport` per case at the stated size to the running tree, a default `Camera3D` in it with only the case's
written words set, and on the first processed frame writes `unproject_position` of each point, the viewport's size,
the camera's `fov`, `keep_aspect`, `near` and `far`, and `Engine.get_version_info()` (the engine revision's `hash`
among them). The test prints that record, requires version 4.5.0 stable and the stated viewport sizes, and holds ours
to the engine's positions within 0.5 px. With no row, no fetch, no unzip or no observations it fails `BLOCKED: …;
this is not a pass`. The API listing pinned in #2890 names the words; the executable sets the numbers.

## Fixture

`fixtures/previous.json`: 1.1.0's existing examples, copied from `tests/acceptance/433/fixtures/tool-words.json` (ac2,
the engine's three) and `tests/acceptance/2054/fixtures/light-range.json` (ac1's four, ac3's same pairs), and what
each expanded to at the base, recorded once by a probe (not committed) through the base's deep-show with only
`packs/godot-1.1.0` installed, read from the `deep_show` reply's `expansions`, keys sorted. A second run at the base
expanded the same. Copied, not read live, so #5539's redraft of those fixtures can't move this comparison.

## Names

The issue says to use #5539's recipe names, which hadn't landed at the base; the brief names `godot` 1.2.0. If #5539
lands first, the mechanical migration it describes applies to this suite as to #433's and #2054's: the pack ID, folder,
recipe prefix and pins change, versions and inputs don't.

## Not tested here

The census rows the scope asks for (mapped, refused and open properties of `Camera3D`) have no criterion of their own;
`node scripts/census.mjs --check` checks them.

## Run them

```sh
npm ci
scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5519 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5519/tsconfig.json
```

Each file builds `deep-show` itself (#433's `useShow`, `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`), so the
suite runs alone (`lane.json`). Every test is CPU only. The engine test also needs `unzip`, the fetch-lock row and the
engine in the cache; to fetch it once, with the owner's OK: `DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch
<url>`. `BASE-FAILURE.txt` holds the run at the base.
