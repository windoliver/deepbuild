# Acceptance tests for #1078: the skin module's examples, at least four, each proven on this core

Written first, blind, from issue #1078 (body and comments, with the first criterion as reworded), the issues it names
(#945, #526), the design (`AGENTS.md`; `docs/adr/0053-the-example-ladder.md`; `docs/canvas-primitives.md`, Asset:
skinned playback with its plants and poses from logic, Asset: morph targets, Placement with only and root motion, and
Constraint with bones; `docs/technical-design.md`, Skinned playback) and the base commit `973796ce04`, by a job that
saw no implementation. No other branch, pull request, session or worktree was read. The base's suites
`tests/acceptance/945/`, `1075/`, `1077/` and `1978/` gave the shape of a ladder part's suite; `172/`, `284/`, `526/`,
`527/`, `528/`, `5416/` and `5418/`, and the base's own readers in `crates/deep-canvas-scene3d/src/skinning/`, gave how
each feature is written in a document. The implementing agent doesn't edit these files; a dispute goes to a blind
redraft (AGENTS.md, Proof).

Nothing here has been run or type-checked: the job was told to build and test nothing on its machine. The base failures
below are what I expect, for the base run to confirm.

## Criteria to tests

| Criterion | File | Surface, expected value and what fails it |
|---|---|---|
| AC1 `#1078.ac05bff8` | `examples.test.ts` | (1) `deep_kinds gallery` lists at least 4 `skin_NN_<idea>` examples, 01 to 04 once each, in order, each drawing a `mesh.asset@1` whose stored file is skinned. (2) each within #945's rules: canonical bytes, at most one source, 2 to 200 lines, computed grade, span, golden, goal and first-party bot |
| AC1 `#1078.ac05bff8` | `proof.test.ts` | #945's proof from a `corpus_run` of the skin examples. (1) steps, seeks to 150, 300 and 600, and golden. (2) the bot reaches the goal and no run without it does, `logic.determinism` passes, and `cross_machine` and `web` are listed and never FAIL |
| AC1 `#1078.ac05bff8` | `coverage.test.ts` | (1) each of the 11 features is used by at least one skin example, decided from documents and model files alone. (2) `deep_kinds coverage` with `part: "skin"` lists exactly the 11, each with the examples whose documents use it, and reads PASS with nothing uncovered; on a gallery without the examples that use the rarest feature it reads FAIL, naming that feature |
| AC1 `#1078.ac05bff8` | `coverage-feature.test.ts` | the planted twin: the build with `test-skin-ladder-kind` reads FAIL with `uncovered` exactly `["skin.unused"]` |
| AC2 `#1078.e01a1221` | `web.test.ts` | needs Chrome with WebGPU: each example's web bundle, opened from its link at step 300 and later played to its end and sought to step 600, shows the app's step hashes |
| AC3 `#1078.244d0dfd` | `taste.test.ts` | needs Chrome with WebGPU: a screenshot of each example at its golden step and a WebM of one playing, from the web player, and the call in `TASTE.json` on exactly those screenshots, else `INCONCLUSIVE:` |

Each judge is first shown failing planted values in a test that uses it. `planted.ts` holds a document that uses all 11
features and, for each feature, a near miss that must lose that feature and what depends on it, and nothing else.

## Names the implementer matches

| Name | What it is |
|---|---|
| `skin_NN_<idea>` | ladder entries of `crates/deep-show/gallery/gallery.json` in #945's form, 01 to 04 once each, later numbers at most once |
| `*.glb` or `*.gltf` in the gallery folder | where a skin example's model file is kept, under any stem, so its bytes can be read by hash; a first-party pack's asset is read too |
| `{"call": "deep_kinds", "op": "coverage", "part": "skin"}` | the base's part report: `part: "skin"`, `issue: 1078`, `verdict`, `uncovered`, and `entries: [{entry, examples}]` with the 11 names exactly as the issue writes them. Other fields are allowed and not read |
| `test-skin-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build, that adds the feature `skin.unused` to that list. It is named as the other parts' features are, though what it adds is a feature and not a kind |
| `TASTE.json` *(chosen)* | the taste call, written after the work (below) |

## How a document is read

`featuresOf` in `judges.ts` decides from the stored document and the model files its hashes name. It never reads the
report. The report's `examples` must equal what these rules give, feature by feature.

A **skinned item** is a `mesh.asset@1` item whose `params.sha256` names a stored glTF file in which a node the item
places has a `mesh` and a `skin` with at least one joint. The nodes it places are `params.node`'s: an index, a name, or
every node under `{scene: k}`, with scene 0 when the field is absent. An example **draws** one when neither the item
nor a parent has `visible: false`. A hidden skinned item is still posed (Placement), so it counts for the features but
not for drawing.

An **asset clip placement** is an entry of `placements` whose `slots.item` is a skinned item not held at
`params.skin.pose: "bind"`, whose `influence` isn't 0, and whose `clip` names an entry of `clips` with
`from_asset {asset, animation}`, where the file behind that `assets` entry has an animation of that name with a channel
on a joint.

| Feature | A document uses it when |
|---|---|
| `skin.clip` | it has an asset clip placement |
| `skin.mask` | an asset clip placement's `only` or `except` names something other than `mouth` or one of the asset's morph targets |
| `skin.root` | an asset clip placement has `root: {along: {curve: ID}}` and that ID is a `curve@1` item |
| `skin.plants` | an asset clip placement has a `plants` object whose `bones`, if given, isn't empty |
| `skin.bone_channel` | an entry of `channels` or `drivers` has the target `items/<skinned item>#<bone>/at/rot`, `/pos` or `/scale`, or one number of it |
| `skin.look_at`, `skin.reach2`, `skin.limit` | an entry of `constraints` has that `kind`, an `owner` of `<skinned item>#<bone>` and an `influence` that isn't 0 |
| `skin.pose` | a skinned item's `params.pose` names a `quat` array, or `pose_positions` or `pose_scales` a `vec3` array, that a `logic@1` item of the document declares in `writes`, with `bones: "all"` or a list that isn't empty |
| `skin.weights` | a `mesh.asset@1` item gives one of its file's own morph targets a value other than 0 in `params.weights`, or a channel or driver has the target `items/<item>/params/weights/<target>` |
| `skin.vertices` | a `mark.point@1` item that isn't hidden has `params.vertices.of` naming a skinned item, or a part of one |

## Readings where the issue leaves a choice

- **Placements are read as written.** A clip that `anim.states`, `blend2` or an `anim.layer@1` expands into at check
  isn't in the stored document as a placement, so it counts for nothing here.
- **`skin.root` is only `along`**, since the issue says "along a curve"; `keep` and `in_place` don't count.
- **`skin.weights`** needs the document to name a target. A clip's own weight channels and `visemes` don't count; the
  issue's comment leaves visemes out. The item needn't be skinned, since the issue says only "morph target weights".
- **`skin.plants`** is the list a placement declares. The issue doesn't ask that anything read `<item>.plants`.
- **Only `skin_NN` examples count** as users, as #945 says of a module with its own ladder part.
- **`skin` is no canvas module on the base**, so nothing here asks for it among the build's modules or in #945's own
  report without `part`.
- **"A recording of a skinned example playing"** is one film, of the first example that uses `skin.clip`, on its bot's
  track, from start to end.
- **#172 is closed**, so the web criterion runs. Without Chrome or a WebGPU adapter it reads `BLOCKED:` from #172's
  tools, never a pass.

## What isn't asserted

That each feature visibly changes the picture; that a mask leaves out at least one bone; that a named bone is a joint
(the check refuses an address that doesn't resolve, and the proof plays every document); which example uses which
feature; any fixed grade or line count; that golden frames differ, since the golden's 2D frame draws no 3D kind.
That the pictures are attached to the PR and shown in the session, and what the PR's text says, is read by hand.

## Expected failures at the base

The base's gallery holds no `skin_NN` example, its part report for `skin` reads BLOCKED with no entries, and `deep-show`
has no `test-skin-ladder-kind` feature. Every test asks for the installed skin examples before any later step, so each
should fail on the same assertion: `the ladder holds 0 examples in skin, fewer than 4`, with the four missing
`skin_0N_<idea>`. The planted checks before it run on values only and should pass.

| Test | Expected failure at the base |
|---|---|
| `examples.test.ts` (1), (2) | that assertion |
| `proof.test.ts` (1), (2) | that assertion |
| `coverage.test.ts` (1), (2) | that assertion |
| `coverage-feature.test.ts` | that assertion, before the planted build |
| `web.test.ts` | that assertion, before Chrome opens |
| `taste.test.ts` | that assertion, before Chrome opens |

## Run them

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/1078/tsconfig.json
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1078 --no-file-parallelism
```

Every file needs `deep-show` and `deep-logic`, built as `../945/helpers.ts` builds them or given in `DEEP_BIN_DIR`.
`coverage-feature.test.ts` also builds `deep-show` with its Cargo feature. `web.test.ts` and `taste.test.ts` need Google
Chrome at its usual place or in `CHROME_BIN`, with WebGPU. `../945/`, `../1077/` and `../172/` helpers are imported and
never changed. Only `taste.test.ts` writes outside temporary folders, to `target/acceptance/1078/`.

## The taste call

`taste.test.ts` prints the SHA-256 of each file it writes. `TASTE.json` is #945's form with a recording: `issue: 1078`,
`criterion: "#1078.244d0dfd"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601), `maker` (`{"person": …}`
or `{"agent": {…}}`), `screenshots: {"<name>.png": sha256}` for every skin example, `recordings: {"<name>.webm": sha256}`
for the one filmed, and an optional `note`. The screenshots' hashes must be this run's, else `INCONCLUSIVE:`. The
recording is matched by name, since a film's bytes differ between runs.
