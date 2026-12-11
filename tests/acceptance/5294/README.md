# Acceptance tests for #5294: the canvas, the 3D status layer and the show draw each status mark's dark value in dark

Written first and blind, at base commit `535c7eaf1a` (origin/main), from issue #5294 (What's left, two acceptance
criteria), #1593 (which it follows), the design (`docs/technical-design.md`: Look `look@1`, The status-color rule,
Dogfooding; `docs/canvas-primitives.md`: Look `look@1`, Status binding, the document's `look: {asset, theme}`) and the
base, before any implementation. The issue links no design section. The implementing agent does not edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Read this first.** No test here ran as a test at the base: the suite waited twice for a 30-minute throttle grant and
got none, so every criterion is INCONCLUSIVE as a run. `BASE-FAILURE.txt` holds what the base gives instead: a probe
under `scripts/lease` that called `helpers.ts`'s own draws, plant and judges on the base's binaries. By it each of the
four tests fails at the base for its criterion's reason. Run the suite at the base once a grant comes.

## What was read at the base

- `crates/deep-canvas-marks/src/look.rs` (`Status {colors, dark}`, `in_theme`, `nearest_pair`, `status_map`,
  `resolve_in` and its `themed` filter on `Refusal::StatusPair`), `looks/*.json`, `src/modules.rs` (the palette op,
  the text module's status op, `status_drawing`) and `src/modules/looks.rs` (`pack_looks`, which resolves a pack's look
  `WhereStatusShows`).
- `crates/deep-marks-render` (`deep-canvas-render look` and `render`; `macos.rs` draws status marks through
  `scene::status_marks`, which reads `status.colors`, whatever `view.theme` is).
- `crates/deep-gpu-layer/src/status.rs` (`theme_of`, `themed`, `layer`, `strokes`, all reading `status.colors`) and
  `view3d_args.rs` (packs installed through the pack check).
- `crates/deep-show` (`hub.rs` `install_pack`, `pixels.rs`'s `prepare(..., &hub.look.light, hub.look.status, ...)`,
  `frames.rs`'s snapshots, `geometry.rs`'s read of the document's `look.theme`), `crates/deep-marks-raster`
  (`snapshot entry`: `marks` and `legend` with colors).
- The suites `1593`, `1003`, `382`, `388`, `392`, `463`.

## How to run

On macOS, from the repo root, with `node_modules` installed (`npm ci --ignore-scripts`):

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5294 --testTimeout=600000 dark    # AC1
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5294 --testTimeout=600000 pairs   # AC2
node node_modules/typescript/bin/tsc -p tests/acceptance/5294/tsconfig.json
```

Each file builds what it uses once per process with `cargo build --locked --bin <name>` (`CARGO_INCREMENTAL=0`,
`CARGO_PROFILE_DEV_DEBUG=0`, `CARGO_TARGET_DIR` honored) and copies it to a temp folder: `dark.test.ts` builds
`deep-canvas-render`, `deep-gpu` and `deep-show`; `pairs.test.ts` builds `deep-canvas-render` and `deep-show`. Build
them first under `scripts/lease` on a loaded machine. `render` draws with GPUI's offscreen Metal renderer and `view3d`
with the GPU layer, so `dark.test.ts` runs on macOS only. Vitest writes `node_modules/.vite/` under `--root`; delete it.

## Criterion to tests

IDs are `#5294.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`).

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| AC1 a document drawn in dark draws each status mark in its state's dark value, in the canvas, the 3D status layer and the show; a planted caller that reads `colors` in dark fails, naming it | `#5294.9de9c04c` | `dark.test.ts`: all nine states' marks, and every legend entry, drawn in dark by each caller, each the clean look's dark value; then each caller under the plant fails, every failure naming it | the base (all three callers draw `colors`: every mark and legend entry its light value; and no caller knows the plant, so each planted run answers `bad_input`); `status_colors_in_dark` in each caller |
| AC2 every look the guard resolves everywhere keeps every two states `min_distance` apart in each theme, packs' looks included; a planted pack look with a pair under it is refused, naming the pair | `#5294.6bcaa7a9` | `pairs.test.ts`: every pair of states in each theme of every shipped look and every pack look; the planted math look refused at pack check, an issue at `looks/math` naming exactly its pair | the base (all 31 pack looks keep the old map, five pairs under 0.10 in each theme; the pack check resolves `WhereStatusShows`, where the pair rule never binds, so it admits the plant) |

## Surface choices

The issue names the callers, `Status::colors`, `Status::in_theme`, the guard, `min_distance` and the packs' looks, but
no input, report field or plant name. Where it leaves one open this suite pins the smallest use of what the base
already has. These are this job's choices; the implementation must meet them.

1. **The expected values.** The clean look as the guard answers it (`deep-canvas-render look` `{"look": "clean"}`): a
   state's value in a theme is `themes.<theme>.status.<state>` when given, else `status.<state>` (as `status_map` reads
   it at the base, and #1593's suite pins). Colors compare as exact 8-bit `#rrggbb`. Every one of the nine states must
   have a mark; each legend entry present is held to its state's dark value too.
2. **The canvas** is `deep-canvas-render render` (macOS), as #392 pins it, with #392's ask line
   (`tests/acceptance/392/fixtures/ask-line.json`: nine status bindings, one per state), `"look": "clean"`,
   `"view": {"zoom": 1, "theme": "dark"}` and `states` giving each binding's source its state (the binding ID
   `s-<state>`). It reads the answer's `marks[].{state, color}` and `legend[].{state, color}`.
3. **The 3D status layer** is `deep-gpu run`'s `view3d` call with `"theme": "dark"`, as #382 pins it: #382's film
   (`film(id, {binding: true})`: one status binding on the lamp's badge) drawn nine times in one scenario, once per
   state (`states: {<the verdict>: state}`), at 480 × 360, under #382's `look3` with data roles lamp `#f0dc78`, block
   `#20c0b0`, crate `#4080ff`, floor `#acacac` (each at least 0.12 OKLab from every status value in both themes) and the
   clean look's status values written as `status` (light) and `themes.light.status` / `themes.dark.status`. It reads
   each reply's `status.marks[].{state, color}` and `status.legend[].{state, color}`; a reply with a `code` is a failure.
4. **The show** is `deep-show run` with one `deep_show` call (#388's `scenario` and `show(document, true)`: issues and
   a render-back snapshot at the document's size) of the ask line with `"look": {"theme": "dark"}` (the document
   envelope's `look.theme`, which the base already reads in `geometry.rs`), and the scenario's `record` giving each
   source `{"session": null, "state": <its state>}`. The ask line goes in without `layers`, each item's `layer` and
   `budget`, which the show's check refuses in a payload ("the layer and its writer come from the connection") or
   reads as another class name. It reads `snapshots[0].marks[].{state, color}` and
   `snapshots[0].legend[].{state, color}`; the show's look is the shipped clean look.
5. **The plant (AC1)** is one name, `status_colors_in_dark`, through each caller's existing plant channel:
   `"planted": "status_colors_in_dark"` on `deep-canvas-render render`'s input line, `deep-gpu run --planted
   status_colors_in_dark`, and `"planted": "status_colors_in_dark"` in `deep-show run`'s scenario. Under it, that
   caller draws its status marks (and legend) from `Status::colors` in dark, as the base does, and nothing else
   changes. The test asks each planted run to draw, to fail the judge, and every failure to name that caller (each
   failure line starts `the canvas: `, `the 3D status layer: ` or `the show: `).
6. **Every look (AC2)** is each shipped look the guard lists (`{"list": "shipped"}`, each answered `{"look": id}`; a
   refusal is a failure naming it), each entry of `looks` in every `packs/*/pack.json` and each
   `packs/*/looks/*.json`. In each theme every two of the nine states keep the look's `min_distance` (0.10 when unset)
   in OKLab (#1003's `distance`); a state with no opaque `#rrggbb` value in a theme is a failure. Suites' fixtures are
   not "looks the guard resolves everywhere" here: they are tests' inputs, which the implementer can't edit.
7. **The plant (AC2)** is the math pack (`packs/math-1.0.0`, one look, `math`) copied whole to a temp folder with that
   look's `themes.dark.status.<moved>` set 0.05 OKLab from another state's dark value (the first state pair and the
   first of ±a, ±b, ±L that keeps the moved color at least `min_distance + 0.01` from every other state), computed
   from the look as this tree ships it. It is offered through `deep-show run`'s `install_pack` call (`{"call":
   "install_pack", "id": "deepbuild/math", "dir": <the copy>}`). It must answer `outcome: "refused"` with an issue
   whose `path` is `looks/math` (or under it) and whose `what` names exactly the two states of the pair, by their
   state names, and no other state; the code is the implementer's. At the base the plant moves `inconclusive` to
   `#1f8338`, 0.050 from `pass`.

## Readings a redraft may revisit

1. **"The canvas"** is read through `render`, which draws status marks with `scene::status_marks` as the show's
   `prepare` does. The canvas core's palette op and the text module's status op (`core.status`, `text.status`) have no
   surface at the base that reports their colors in a theme; this suite does not observe them directly, and an
   implementation that fixes them alone fails here.
2. **One plant name for three callers**, each through the channel its binary already reads, is this job's choice; the
   criterion says "a planted caller", and each binary is one caller.
3. **AC2's resolution rule** is the base's (`status` overlaid by `themes.<theme>.status`). A look that writes its two
   values another way (for example `status.<state>: {light, dark}`) would fail these tests though it might meet the
   criterion.
4. **The pack check** is read through `deep-show`'s `install_pack`, the pack store's own call, rather than `deep-gpu`'s
   `packs` or the guard's `look` command, because the issue names the packs' looks and the pack check is where the guard
   resolves them.
5. **Not tested, because no criterion asks:** the frame's look key taking `dark` (the issue says it must change in the
   same change; a key that misses `dark` shows up only as a stale frame, which no criterion names), the design line's
   update, the 3:1 floor of the moved values.

## Files

- `helpers.ts`: the criterion IDs, the builds, the three callers' dark draws, the dark judge, every look, the pair
  judge, the planted pack and the pack check call.
- `dark.test.ts` (AC1), `pairs.test.ts` (AC2).
- `lane.json`, `tsconfig.json` (as #1593's, with `allowJs` for #1003's helpers). `BASE-FAILURE.txt`: the run at the base.
