# #125 acceptance tests, part P: provider jobs on a real hub

Blind tests for windoliver/deepbuild#125 (generated meshes, textures, rigs, clips and drawings through a hosted
provider), written from the issue, its design sections and the base commit `1c55869618` only.

## What was read

- The issue's body (18 criteria) and the owner's comment of Dec 10 that moved the old AC9 and part of AC8 to #530.
- The design sections `node scripts/design-section.mjs --issue 125` prints, and the quad ratio's pairing in
  `docs/canvas-primitives.md`.
- At the base: `packages/hub/src/jobs.ts` (deep_job: list, run, input checks, the paid gate, reserves, the call
  journal, the cache), the hub's held secrets, the asks module, the extension host's job kinds, and the acceptance
  suites these tests reuse read-only: 325 (the world, sessions through deep-hook, asks, the record), 1915 (deep-hook's
  build), 1923 (`deep mcp`, outcomes), 1984 (the Khronos glTF Validator 2.0.0-dev.3.10, cached under
  `~/.cache/deepbuild-acceptance/`), 501 (the reference Mac), and `scripts/benchmark.mjs` / `scripts/budget-tasks.mjs`.

## Criteria

| AC | ID | Tests | Planted twins (`DEEP_HUB_PLANT`) |
| --- | --- | --- | --- |
| AC1 | #125.5b38f88e | `ac1-character.test.ts` | gen-keeps-invalid |
| AC2 | #125.bf1d6abf | `ac2-paid.test.ts` | gen-skips-issue-budget, gen-calls-while-held |
| AC3 | #125.c657456d | `ac3-urls.test.ts` | gen-keeps-url, gen-downloads-again |
| AC4 | #125.7ffd03bf | `ac4-terms.test.ts` | gen-terms-unchecked |
| AC7 | #125.53e58f60 | `ac7-quad.test.ts` | gen-rig-unchecked |
| AC8 | #125.d0755f1c | `ac8-animate.test.ts` | none named |
| AC9 | #125.709c3cf6 | `ac9-kinds.test.ts` | none named (the rival registration is the twin) |
| AC10 | #125.e25103c2 | `ac10-forward.test.ts` | gen-rotates-vertices, gen-forward-unchecked |
| AC15 | #125.8412907e | `ac15-edit.test.ts` | gen-whole-map |
| AC17 | #125.19f0b411 | `ac17-budgets.test.ts` | gen-polls-fast |

Every test's name starts `AC<n> #125.<id>`. `twins.json` maps each ID to its planted programs. The other criteria
(AC5, AC6, AC11 to AC14, AC16, AC18) are other parts' folders.

Each world is a real hub (`deep hub run`) in a temp home, built with 325's `makeWorld`, with `region` written into
the hub root's `config.json`, the hosted key given by `DEEP_HUB_TEST_SECRETS` as
`{"deepbuild/deepbuild/meshgen/hosted_key": <a random value>}`, a copy of `packages/jobs/meshgen` installed alone
with `deep install` (its `job_tools` providers rewritten to a loopback provider this process serves, `providers.json`
changed where a criterion needs another descriptor, its digest rewritten), and a standing rule `job.rule
{tool: "gen-hosted@1.0.0", usd: 1}` except where AC2 needs none. Jobs go through `deep mcp`'s `deep_job` (1923's
client), and AC2's budget test through the `deep mcp` of a session started on a work item by 325's session.

The loopback provider speaks the brief's wire contract: `POST /v1/<stage>` answers `{task}` only with
`authorization: Bearer <the key>`, `GET /v1/tasks/<id>` answers running (with an optional `Retry-After`) then
succeeded with signed URLs on its own host, and each `/files/<task>/<name>?sig=…` answers once, then 403, as it does
for every file after `lapse()`. It records every request with its time, which is what the tests read for "nothing
reached the provider", "downloaded once" and the poll gaps. "Nothing reached the provider" is read once the hub has
answered the run, never after a span of time: a run's calls go out before its reply.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125/jobs \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

AC2's budget test builds `deep-hook` with cargo through 1915's helper when `target/debug/deep-hook` is missing; give
the tree its own `CARGO_TARGET_DIR` or none (the worktree's `target/`). Each test writes its judge's findings to
`<tmp>/deep-125-jobs-proof/`. The timed test of AC17 reads INCONCLUSIVE off a reference Mac, and when `judgeLimit` reads its five runs so.

## Surfaces invented beyond the brief (mine)

- The loopback provider's task ids (`task-<n>`), its file URLs' query (`?sig=<hex>&expires=3600`), its 401 and 404
  answers, and that a file is served once and then 403: the brief says only that a lapsed URL answers 403.
- The fixtures' generated .glb files (`gltf.ts`): a skinned box character on 15 humanoid joints (Hips, Spine, Head, arms, forearms, hands, legs and feet) with a nose box
  at +Z, its 256×256 base colour atlas with the head's chart at texels [160, 224) × [96, 160), an animation named as
  the caller asks, a fan of 12 sectors beside 2 squares (quad ratio 0.25), a 3×3 quad grid (1.00), and a 1024×1024
  grid (50,381,732 bytes) for the 50 MB budget. A mesh output whose bounds are wrong gives the validator's
  `ACCESSOR_MAX_MISMATCH` at `/accessors/0/max/1`.
- AC1: the broken mesh is asked for by a prompt holding "broken"; the right program's failure is read as
  `{status: "failed", check: "asset.validate"}` with the code and pointer anywhere in the reply's text.
- AC2: the issue budget comes from a draft with one paid requirement priced $0.30 (325's `live` check), so the
  session's task's `budget.issue` ask, answered yes, gives a budget under the mesh's $0.40. The session's `deep mcp`
  is reached by catching 325's private agent when the session is made. "A session whose claim names a task" is read
  as the session started on that item. The held test takes the ask's `allow` option, or `run`. A call made while the
  run was held, but sent late, is read once the run your yes allows has answered: every submit the provider got by
  then must be that run's own call, not one it joined, found in the cache or found in the call journal.
- AC3: "no document holds a provider URL" is read as: no signature the provider handed out appears in the reply, in a
  kept output (a .glb's JSON or the record's text) or in any event of the record.
- AC4: the clauses' words, the region `DE` for the EU exclusion, and `US` for the use test.
- AC7: the low-quad mesh and its quad twin are made by mesh jobs (so their made_by records the forward axis) and fed
  to `rig` by hash; "spends no credits" is read as no `spend.reserved`, `spend.charged` or `ask.created` after it.
- AC8: the animate input is the mesh job's skinned character (not rigged first), with motion
  `{action: "walks four steps and waves", duration: 4, loop: false, root: "travel"}`; made_by's `input` is read as
  `{mesh: <sha256>}`.
- AC9: the test plug-ins `test/meshgen-second` (tool `gen-second@1.0.0`, answering only the empty prompt with the
  character, and record `{}`) and `test/meshgen-rival` (a second `deep.registerJob('mesh', …)`); the refusal is read
  from `deep install`'s exit and output.
- AC10: rig and animate are given a .glb by path (a mesh no job made); the animate motion there is
  `{action: "waves", duration: 2}`; node identity across delivered and kept files is by node name.
- AC15: the source map is flat, the provider's regenerated map is off by a few levels everywhere and painted in the
  head's chart; the edit names the head box's 12 triangles with padding 4, and the tests allow one more texel than the
  padding around the chart; the pick's manifest is read from the evidence store by its hash.
- AC17: the timed reading is overhead = the job's wall time less the provider's time (submit to its last poll) and
  the downloads' time, and storing = the job's end less the last byte served; both judged by `judgeLimit` over five
  runs after a warm-up. The poll test scripts one `Retry-After: 7` then one plain running answer.
