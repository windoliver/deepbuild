# Acceptance tests for #6092: meshgen's clip check reads the served humanoid profile

Written first, blind, from issue #6092 (its one acceptance criterion and its Scope), the design paragraphs below,
`AGENTS.md` and base commit `619d0937b5`, by a job that never saw an implementation, a diff of one, or any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). Lean: one test for the criterion and one for its planted twin.

Each test name starts `AC1 #6092.e768f0f9`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read

- Issue #6092: the criterion, "With the profile's required bones changed in one place, meshgen's clip check requires
  the changed list on its next run, and its key changes. A planted check that keeps the old list fails, naming the
  bone."
- `docs/canvas-primitives.md` at the base: the paragraphs "**As built (#1822):**" (the humanoid profile as data, a
  kind's `data`, its SHA-256 in the job key, deep_kinds' listing) and "**As built (#6092):**" (a kind's `data` entry
  `{kind, name}` served from the package that registers that kind as installed when each job starts; `animate`
  declares `profile.humanoid` from `bone_map`; the served file's SHA-256 joins the key under its name; `clip.profile`
  requires a joint for each bone the served profile marks required and fails as `the clip isn't on the humanoid
  profile: it has no joint for neck`; planted `clip-profile-copy` through DEEP_HUB_PLANT).
- At the base, for surfaces and conventions only: `packages/jobs/meshgen/{index.ts,check/clip.mjs}`,
  `packages/jobs/asset-tools/{index.ts,mesh/humanoid.json,mesh/humanoid.mjs,mesh/bones.mjs,mesh/retarget.mjs}` and its
  fixtures, `packages/hub/src/jobs.ts` (the receipt: `key`, `data`), `packages/extension-host/src/jobs.ts`
  (qualification compares tool outputs, runs no output check), and the suites `tests/acceptance/1822` (its asset-tools
  copy and the remaking of its qualification fixtures, copied and adapted) and `tests/acceptance/125/jobs` (the hub
  world with meshgen and a loopback provider, `gltf.ts`'s character; imported read only).

## Files

| File | What | Tests |
|---|---|---|
| `ac1-clip-profile.test.ts` | AC1 `#6092.e768f0f9`: animate on a clip with no head joint fails `clip.profile` naming `head` under the shipped profile; after asset-tools is reinstalled with `head` no longer required, the same animate run is done and its key has changed, naming the new profile's SHA-256; planted `clip-profile-copy` | 2 |
| `helpers.ts` | the clip with no head joint, `deep install`, the run's status, check, reason, key and data, and the asset-tools copy with one bone no longer required (its qualification fixtures made again with its own tools, its digest set) | |
| `twins.json`, `lane.json`, `tsconfig.json` | the criterion's planted name; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface

One real hub per test, 125/jobs's world (`deep hub run` in a temp home, a copy of `packages/jobs/meshgen` installed with
its provider set to a loopback provider this process serves, a standing rule for `gen-hosted@1.0.0`), with
`packages/jobs/asset-tools` installed beside it by `deep install`. A mesh run makes the character; `deep_job {op: run,
kind: animate}` on it, through `deep mcp`, gets from the provider 125's `walk_wave` character with its `Head` joint
renamed `Hood`, which names no humanoid bone. Then a copy of asset-tools whose `mesh/humanoid.json` differs only in
`bones.head.required: false` is installed over the first with `deep install`, and the same animate call runs again.
The planted hub runs with `DEEP_HUB_PLANT=clip-profile-copy`.

## Readings where the issue leaves a choice

- **"Changed in one place" is a bone made optional, not one made required.** Every bone the qualification fixtures'
  rigs (`walker.glb`, `small.glb`) hold is already required, and the `retarget` tool refuses a bone map lacking a
  required bone, so a newly required bone (say `neck`) would make asset-tools fail its own qualification and never
  install. So the change drops `head` from the required list, and the clip has every required bone but the head. The
  shipped list requires `head`, so the first run fails naming it; the changed list doesn't, so the next run is done. A
  check that keeps the old list (the planted twin) fails the next run naming `head`, the bone the criterion asks named.
- **"Requires the changed list on its next run"**: the first run's reply is `{status: failed, check: clip.profile}` with
  `head` in its reason; the rerun after the reinstall is `status: done`.
- **"Its key changes"**: the rerun's `receipt.key` differs from the first run's, the first run's `receipt.data`
  names `profile.humanoid` as the shipped file's SHA-256 and the rerun's as the changed file's.
- **The changed copy's fixtures.** As 1822 does: `fixtures/*.bone_map.json` remade by the copy's own `bone_map` tool
  on the `.glb` beside each, then each `bone_map` and `retarget` fixture's expected output found by its bytes and
  remade, then the manifest's digest set. No id, version or tool changes.
- **The planted twin** must fail this suite's judge with a failure about the rerun that names `clip.profile` and
  `no joint for … head`.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
sh scripts/lease npm run build --workspaces --if-present   # the hub runs packages/cli/dist/main.js
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6092 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6092/tsconfig.json
```

Each hub runs in a temp home under `/tmp/dh325-*`, every process a test started is stopped by its PID. No network past
the hub's socket and the loopback provider, no model, no GPU, no app.
