# Acceptance tests for #1822: the humanoid profile as data, and animation.limits

Written first, blind, from issue #1822 (its three acceptance criteria and its Proof line), the design sections it links
and the design lines its work adds (below), `AGENTS.md` and base commit `2500bfa8d8`, by a job that never saw an
implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per
criterion and one for its planted twin.

Each test name starts `AC<n> #1822.<id>`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read

- Issue #1822: the criteria, the Scope and the Proof line ("The profile as deep_kinds lists it, the clean and bent walks
  with their readings, the rig missing a foot, and each planted check's failure").
- `node scripts/design-section.mjs --issue 1822`: Asset: skinned playback (bone IDs are the bone_map profile's names);
  Asset job (`bone_map {profiles: [name], require: [bone]}`, the key, qualification, builds, and #1915's as-built
  paragraph); Check input: loop kinds (`animation.limits {from: bone_map profile}`).
- The design lines this issue's work adds, as given to this job, quoted whole:

  > **As built (#1822):** The humanoid profile is data, `packages/jobs/asset-tools/mesh/humanoid.json`, read by the `bone_map` and `retarget` tools: `name` (`humanoid`); `bones`, in order, each `{side: l | r | null, required}`; `reference`, its reference pose, the direction each bone points toward the first mapped of its `toward` bones in a T-pose (+Y up, facing +Z, the character's left +X); `contacts`, the bones plants read (`foot_l`, `foot_r`); `chains`, each its bones root to tip (`spine`: hips, spine; `head`: head; `arm_l`: upper_arm_l, lower_arm_l, hand_l; `arm_r`; `leg_l`: upper_leg_l, lower_leg_l, foot_l; `leg_r`), every chain bone required; and `limits`, each joint's `swing` and `twist` range in degrees, `[min, max]` (the elbow, `lower_arm_l` and `lower_arm_r`, swings within `[0, 150]`). Its content key is the SHA-256 of the file's bytes. A job kind declares the files its tools and output checks read as `data: {name: path}` beside its schema, the path in its extension's folder: the host hashes each at install, the hub adds `data: {name: sha256}` to the key of every job of the kind, so a changed file never hits an earlier result, and deep_kinds lists each under the kind's `job.kind@1` fill as `data: {name: {sha256, value}}`; `bone_map` and `retarget` declare `profile.humanoid`. A bone_map job requires each bone the profile marks required beside its `require` (now optional, default none): its output check `bone_map.required` fails naming each one the map lacks and the profile, as `the bone map lacks the required bone foot_l of the profile humanoid`, so the job fails and keeps nothing; its output adds `profile_key`, the profile's content key, and `limits`, each mapped bone's range. `animation.limits {item, placement, from}` names the bone map by its SHA-256 in `from` (the evidence store holds it): for each placement of the item (only `placement` when it names one), it evaluates the item's bones on the CPU at every frame of the document's frame rate across the placement's active span, takes each mapped bone's local rotation relative to its rest rotation, splits it into swing and twist about the bone's axis (toward its first child joint at rest, or along its own rest offset where it has none), and raises `animation.limits` for each bone whose swing or twist leaves its range, at the frame furthest past it, naming the clip, the bone, the angle and the time, with `actual: {clip, animation, bone, part: swing | twist, deg, range, t, clip_s}` (`t` the document's time and `clip_s` the clip's own, in seconds). Each placement's reading is `{item, placement, clip, frames, profile: {name, key}, pass}`, `key` the bone map's `profile_key`; a bone map it can't read, or one with no limits, leaves the check BLOCKED, never passed. Planted wrong programs: `limits_keys_only` (the loop module's, through the proof surface's `planted`) samples only the clip's key times; `bone-map-require-only` (DEEP_HUB_PLANT, which the hub hands each output check as the job's `plant`) makes `bone_map.required` require only the job's `require`; `job-key-no-data` (DEEP_HUB_PLANT) leaves the kind's data out of the job key.

- At the base, for surfaces and conventions only: `packages/jobs/asset-tools/{index.ts,mesh/bones.mjs,mesh/humanoid.mjs,mesh/serve.mjs,mesh/retarget.mjs,check/mesh.mjs}`,
  `packages/hub/src/{jobs.ts,tools.ts,plant.ts,hub-canvas.ts,canvas.ts,install.ts}`,
  `packages/extension-host/src/{host.ts,jobs.ts,job-kinds.ts,approval.ts}`, `crates/deep-canvas-loop/src/{lib.rs,animation.rs}`,
  `crates/deep-show/src/main.rs` (`module_planted`), `crates/deep-show/tests/access_listing.rs`, and the suites
  `tests/acceptance/526/evaluation` (its rig builder, imported read only), `1938` (deep-show's scenario, verdict and
  row, imported read only) and `1915` (the hub world, copied and adapted, never imported).

## Files

| File | What | Tests |
|---|---|---|
| `ac1-limits.test.ts` | AC1 `#1822.5c293d78`: the walk passes; the walk with `lower_arm_l` bent 10° past the elbow range at 0.5 s fails, naming the clip, the bone, the angle and the time; planted `limits_keys_only` | 2 |
| `ac2-required-bones.test.ts` | AC2 `#1822.bec3b018`: a bone_map job on the rig with no left foot fails, naming `foot_l` and the profile; the whole rig passes; planted `bone-map-require-only` | 2 |
| `ac3-profile-key.test.ts` | AC3 `#1822.d695b267`: the elbow's range changed in the profile changes the bone_map job's key, the rerun reads the new range, and animation.limits on its bone map names the new key and fails; planted `job-key-no-data` | 2 |
| `rig.ts` | the humanoid fixture: 22 joints named as the profile names them, in a T-pose, the clips `walk` and `walk_bent` | |
| `helpers.ts` | the profile file, the bone_map tool run on its own files, deep-show's scenario and rows, the hub world (hub, `deep mcp`, `deep install`, `deep_job`, `deep_kinds`), the asset-tools copy with one range changed | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's planted names; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surfaces

- **AC1** enters through `deep-show run` (`target/debug/deep-show`): one scenario with an evidence folder holding the rig
  and its bone map, one stored document with two walkers, a claim with one `animation.limits {item, from}` requirement
  each, and a `verdict` call; the planted run adds `planted: limits_keys_only`. The bone map is the shipped `bone_map`
  tool's own output, run on its own files as the host runs it (`node <run.dir>/<run.entry>`, `{params, inputs, out}` on
  stdin, `{outputs}` on stdout), with params `{profiles: [humanoid], require: []}`.
- **AC2** enters through the hub: `deep hub run` in a temp home, `deep install packages/jobs/asset-tools`, and
  `deep_job {op: run, kind: bone_map}` through `deep mcp`, with params `{profiles: [humanoid], require: []}`, so only the
  profile can require `foot_l`. The planted hub runs with `DEEP_HUB_PLANT=bone-map-require-only`.
- **AC3** enters through the same hub world and `deep_kinds {op: list, registry: job.kind@1}`, then reads both bone maps
  through `deep-show run` as AC1 does. The planted hub runs with `DEEP_HUB_PLANT=job-key-no-data`.

## Readings where the issue leaves a choice

- **The fixture.** 22 joints (`hips`, `spine`, `chest`, `upper_chest`, `neck`, `head`, and per side `shoulder`,
  `upper_arm`, `lower_arm`, `hand`, `upper_leg`, `lower_leg`, `foot`, `toes`), each a 6 cm cube weighted to its joint, in a
  T-pose (+Y up, facing +Z, the character's left +X) with no rest rotations. `walk` is 1.2 s at the document's 30 fps,
  keyed at 0, 0.3, 0.6, 0.9 and 1.2 s: legs and arms swing about axes across their bones, never past 35°, no twist; the
  test checks each animated bone's swing against its range in the profile before it judges anything.
- **"The left forearm bent 10° past the profile's elbow range at 0.5 s".** `walk_bent` is `walk` with `lower_arm_l`'s
  channel replaced by a CUBICSPLINE one keyed at 0, 0.4, 0.6 and 1.2 s: 20°, max − 10°, max − 10°, 20° about −Y, its
  tangents between 0.4 and 0.6 s raising a bump that peaks at exactly max + 10° at 0.5 s (160° for `[0, 150]`). So the
  one clip is both the bend the criterion names and "a bend that peaks between two keys": every key time of the clip
  reads at most max − 10°. The issue is read off its `actual`: `bone: lower_arm_l`, `part: swing`, `deg` within 0.01° of
  max + 10, `t` and `clip_s` 0.5 within 1e-6, `range` the profile's, and `clip` or `animation` `walk_bent` (the clip's ID
  and its animation share the name).
- **The walk passes** when its row is PASS with no `animation.limits` issue and its reading has `pass: true` and
  `profile: {name: humanoid, key: SHA-256 of humanoid.json}`.
- **"Naming foot_l and the profile"**: the reply is `{status: failed, check: bone_map.required}`, its reason holds
  `foot_l` and `profile humanoid`, and it keeps no output. The rig with no left foot is the whole rig without `foot_l`
  and `toes_l`. "Passes" is `status: done` with a bone map in the evidence store that maps `foot_l`.
- **"Changing one joint's range in the profile".** The test copies `packages/jobs/asset-tools`, sets
  `limits.lower_arm_l.swing` in the copy's `mesh/humanoid.json` to `[min, 30]` (the walk's left forearm peaks at 35° at
  0.3 s), makes the qualification fixtures that the profile reaches again with the copy's own `bone_map` and `retarget`
  tools (each `fixtures/*.bone_map.json` beside its `.glb`, then each `bone_map` and `retarget` fixture's expected output
  found by its bytes), sets the manifest's digest, and installs it over the first install with `deep install`. No id,
  version or tool version changes: the profile is the kind's declared data, so the tool `humanoid-map@1.0.0` stays one
  name@version, and the changed file reaches the job only through the key's `data`.
- **"The content key of every animation.limits run that read it"**: the bone_map rerun is a cache miss under a key other
  than the first run's; deep_kinds lists `data.profile.humanoid.sha256` as the file's SHA-256 before and after; and the
  `animation.limits` reading on each bone map has `profile.key` the SHA-256 of the profile that bone map was made with.
  "A rerun reads the new range": the walk passes on the first bone map and fails on the rerun's, naming `lower_arm_l`
  with `range: [min, 30]`.
- **The planted twins** are judged by this suite's own judge: each must fail it, and the failure must name the bone
  (`lower_arm_l`), the bone the profile requires (`foot_l`) or the check (`animation.limits`).

## Run them

```sh
npm ci                                   # once, if node_modules is missing
sh scripts/lease npm run build --workspaces --if-present   # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -p deep-hook -p deep-show -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1822 --no-file-parallelism --testTimeout=600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/1822/tsconfig.json
```

The tests take `deep-show`, `deep-hook` and `deep-evidence` from `$CARGO_TARGET_DIR/debug`, else this checkout's
`target/debug`, and the hub its canvas core from `target/`; a missing one fails the test as BLOCKED, never a pass. Each hub
runs in a temp home under `/tmp/dh1822-*`, and every process a test started is stopped by its PID. No network past the
hub's socket, no model, no GPU, no app.
