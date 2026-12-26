# Acceptance tests for #289: skin-aware simplify

Written first and blind, from issue #289, the design sections it links and base commit `590cd351f8`, by a job that never
saw an implementation, any other worktree, branch, stash or pull request. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #289, `node scripts/design-section.mjs --issue 289`, and `docs/canvas-primitives.md`: Asset job: skin-aware
  simplify; Level of detail: levels by error and proxies; Asset: skinned playback; Engine jobs as built.
- At the base, for call shapes only: `packages/jobs/engine/` (the `simplify` tool, its params and output checks),
  `packages/hub/src/mcp.ts` (how long a call waits for the hub), `crates/deep-gpu-layer/src/simplify.rs` (the probe's
  `simplify` call), and the suites 1914, 454, 438, 1636, 1938, 526/gpu and 526-redraft-ac15.
- Imported, not copied: 1988's glTF writer and matrices, 1914's glTF reader and `registeredTool`, 526's `deep-gpu` runner,
  438's documents, `lod` rows and probe output, 1636's `agentDoc`, 1938's `deep-show` scenario, and 526-redraft-ac15's
  walking person and floor.

## Run them

```sh
npm ci --ignore-scripts
npm run build
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
export CARGO_TARGET_DIR=<a target folder of this tree's own>
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/289 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/289/tsconfig.json
```

`tool.test.ts` needs no build. `jobs.test.ts` needs the built workspaces, `deep-hook` and `deep-evidence`, and starts one
hub for the whole file. `draw.test.ts` and `taste.test.ts` build `deep-gpu` and `deep-show` through `scripts/lease` and draw
on macOS's Metal device; elsewhere they fail with `INCONCLUSIVE:`. `taste.test.ts` writes `docs/evidence/289/`.

## Criteria to tests

| Criterion | Test | What fails it |
|---|---|---|
| AC1 `#289.69f0cf83` | `tool.test.ts`, aware | a log whose replay isn't the level's triangles; a collapse across dominant joints; a posed error over `error`, by the suite's own measure or the receipt's; the two over 0.01 apart; over 500 triangles |
| | `tool.test.ts`, ignore | a level that doesn't web; a posed error or a collapse count recorded wrong |
| | `jobs.test.ts`, aware and ignore | aware not `done`; ignore not failed by `simplify.skin` naming `lod1` and `elbow`, or its readings not kept |
| | `jobs.test.ts`, three twins | `skips-joint-test`, `log-leaves-one-out` or `bind-pose-only` passing, or failing without the names |
| AC2 `#289.1edf4245` | `tool.test.ts`, three levels | a level with vertex accessors of its own, or vertex bytes other than the input's |
| | `draw.test.ts`, three arms | `lod1` skinning another number of vertices than the full arm; `new-vertex-buffer` passing that count |
| | `draw.test.ts`, the probe | no `lod_posed_errors`, or wrong ones; the far view not at level 1, or not skinning every vertex |
| | `jobs.test.ts` | `new-vertex-buffer` passing `simplify.skin` |
| AC3 `#289.62f3c5a8` | `tool.test.ts`, kept vertices | a kept vertex with other joints or weights |
| | `jobs.test.ts` | `requantizes-weights` passing, or failing without a changed vertex's index |
| AC4 `#289.a74354c1` | `draw.test.ts`, two tests | a proxy band taken by `view3d` or `deep show`, or refused elsewhere than `items/<id>/lod`; `admits_posed_proxy` not drawing the same frame straight and bent |
| AC5 `#289.9ca7372e` | `jobs.test.ts` | a defect counted higher on a level than on the input; `flips-triangle` not failed naming `flipped_faces` |
| AC6 `#289.63d6b3d1` | `jobs.test.ts`, two tests | a rerun that isn't a cache hit on the same hashes; the character's job at 60 s or more |
| AC7 `#289.2fe7d8fb` | `taste.test.ts` | no record or one of other pictures (INCONCLUSIVE); `looks_wrong` |

## The fixtures

- **The arm** (`figures.ts`, `arm`): 25 sides by 99 bands and two capped ends, 5,000 triangles, 1 m long along X, radius
  r = 0.05 m, joints `shoulder` at 0 and `elbow` at 0.5 m. The weights blend smoothly over w = 0.1 m either side of the
  elbow. Within h = 0.3 m of the elbow the arm is a plain cylinder, and beyond it carries 0.012 m of relief, so the
  cheapest collapses at bind are the ones along the elbow's stretch, and a simplifier that looks at the bind pose alone
  webs it. Its clip `bend` turns the elbow by 90 degrees in 1 s.
- **Its `error`, 0.06 of the 1 m length.** At a 90 degree bend, a straight chord over the plain stretch joins the outer
  line at −h to the one at +h, and its middle lies (h − r) / 2 = 0.125 m from either straight half: that is the web. A level
  with its last ring before and first ring after the elbow still in place and straight chords from there to the ends of
  the blend misses the blend's curve by about 0.13 w = 0.013 m, beside the relief's 0.012 m. 0.06 lies between, a
  factor of two from the web and of four from the bend. Checked with the suite's own code on levels made by hand, whole
  rings collapsed along the arm: 500 triangles, 0 collapses across the elbow, posed error 0.015; and rings 0, 20, 79 and
  99 alone, also 0 collapses across the elbow, posed error 0.124. So the count of 0 doesn't by itself keep the bend, and
  AC1 asks for both.
- **The character** (`character`): a spine of 7 joints and 10 limbs of 8, each a capped tube blended at its creases: 87
  joints, 40,000 triangles.
- **The finger** (`liftingGlb`): a capped tube with one morph target whose clip `bend` lifts one end by 0.5 m.
- **The person**: 526-redraft-ac15's measured walking person, 173,918 triangles, simplified to 0.5%. At 0.5% a level
  simplified without the skin pinches at the knee when drawn at the size of the pictures.

## The suite's own measures (`skin.ts`)

Dominant joints (weights of a joint named twice added, ties to the lower index), the replay, the skinning and the posed
distance are computed here from the files. The distance samples each level triangle on a grid of 0.005 of the extent, so it
is under the true largest by at most about 0.004. 20,000 random points on the arm's 0.35 m² leave gaps of up to about
0.008. The two may differ by 0.01 (`SAMPLING`).

## Assumed surfaces

Fixed by the brief: the params, outputs, receipt fields, readings, check name, plant names, the probe's fields and the refusal
path. Beyond them:

1. A level's node and the input's `skin.joints` list the same joints in the same order, and `lods` keeps their names.
2. `simplify.shading` still runs before `simplify.skin`, so `flips-triangle` is failed by it. The check that fails
   `requantizes-weights` isn't asserted, since `simplify.levels` reads vertex bytes too; its reason must hold the word
   `vertex` or `vertices` followed by the index.
3. `new-vertex-buffer` writes only the vertices the level uses, so its count is lower than the input's.
4. `skips-joint-test` crosses the elbow, and `bind-pose-only` passes a webbed level, at one of the ratios 0.1, 0.05, 0.02,
   0.01 and 0.005 (the second at an `error` of 0.06, 0.03 or 0.02). The suite finds the first by its own recount and
   measure of the planted tool's output, then runs the hub job there.
5. Readings sit flat on the reply's `receipt` (`receipt['lod1.posed_error']`), as #454's do.
6. A clip `from_asset` of the input plays on an item that draws `lods`, whose skin has the same bones and rest pose (design:
   Asset: skinned playback).
7. `deep show` refuses through `deep-show run`'s `deep_show` call, with a string in its reply that starts
   `items/<id>/lod`. For `view3d` the same string may be the reply's `reason` or an issue's `path`.

## Readings where the issue leaves a choice

- "Simplified to 10%" is at most 500 triangles.
- "Finish in under 60 s" is one hub job, from the call to its reply, checks included. `budget.ts` judges the reading: under
  60 s is PASS; over it, FAIL if the machine's load was under its cores and INCONCLUSIVE if not. No timed grant is waited for.
- AC4's twin compares the hashes of two frames for equality. No test but AC7's looks at what a picture shows.
- AC7 shows the far level at a size where knees and elbows can be seen. The person walks to the right; aware is on the left and
  ignore on the right, at toe-off (elbow and knee bent) and at mid swing (knee most bent).

## The taste call

`TASTE.json` holds `issue: 289`, `criterion: "#289.2fe7d8fb"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601)
and `screenshots: {<file name>: <SHA-256>}` for the two pictures the run lists.
