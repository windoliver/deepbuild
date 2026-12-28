# Acceptance tests for #5579: a procedural item's glint loops without a snap

Drafted blind at base `8695da84c7cf5a9f2e2e93f46feee4f90d1a7e2c` (origin/main). Inputs read: issue #5579, the design sections it links
(`docs/canvas-primitives.md`, "Asset job: pixel kinds" and "Check input: pixel kinds" with their As built notes, through
`node scripts/design-section.mjs --issue 5579`), `AGENTS.md`, `docs/technical-design.md` (Proof), and the base's code and
tests: `packages/jobs/asset-tools/` (`index.ts`, `pixel/run-procedural.mjs`, `pixel/common.mjs`), `tests/acceptance/195/sprites/`,
`tests/acceptance/2426/`, `scripts/proof-runs.mjs` (twins) and the comment, wait and size ratchets.

## Surfaces

- The job kind `sprite.procedural` and its tool `deep-sprite@1.0.0`, as the asset-tools plug-in registers them, run through the
  tool's own run entry (`run {dir, entry}`): one Node process per job, params on stdin, `{outputs}` or `{refused}` on stdout.
- Its own output check `sprite.frames` (and, for seed 259, every check in its `output_checks`), called as the plug-in registers
  it, with the job's params and outputs, as the hub runs it.
- Its qualification fixture `seed-195`, whose sprite's SHA-256 at the base is
  `b4d85134b1aa49d5b6ec8e5acf918d8be6bd79321984f32e234c5021b5e9790d`.

## The plant the implementation must read

`DEEP_5579_PLANT=glint_merge_base`: `sprite.procedural` draws an `item`'s glint as the merge base does (its `frameOf` and
`phaseOf` path for the glint), and nothing else changes. The helper clears every `DEEP_<n>_PLANT` before a run and sets only
this one for the planted sweep.

## Criteria, tests, twins

| Criterion | Test (file › title, abbreviated) | Base reading expected | Twins (`twins/<name>/lines.json`) |
|---|---|---|---|
| `#5579.ab41d02a` Over seeds 1 to 50, every `item` … passes `sprite.frames` with its loop, and seed 259 keeps its sprite | `ac1-items-loop.test.ts` › over seeds 1 to 50, every item of 32, 48 and 64 px at 4, 8, 16 and 32 frames that sprite.procedural doesn't refuse passes its own sprite.frames | fails: the issue's probe already finds snaps in seeds 1 to 12 | `item-last-frame-repeats-first`: an item's last frame is drawn as its first, so every looping item's wrap changes 0 pixels |
| | `ac1-items-loop.test.ts` › sprite.procedural on {kind: item, cell: 64, palette: dawn16, frames: 16, seed: 259} keeps its sprite | fails: `sprite.drift: the wrap from frame 16 back to frame 1 changes 27 pixels …` (read on the base) | `item-refuses-past-eight`: an item refuses more than 8 frames, so seed 259 at 16 frames is refused |
| `#5579.c8b9eb85` `seed-195`'s bytes are unchanged, and a planted job that draws the merge base's glint fails the first criterion, naming a seed | `ac2-seed195-and-plant.test.ts` › seed-195's bytes are unchanged | passes (the base is the reference) | `seed-195-legs-swapped`: the walker's front leg is drawn in the body color, so the hero of `seed-195` changes bytes |
| | `ac2-seed195-and-plant.test.ts` › planted glint_merge_base … fails the first criterion's sweep, naming a seed from 1 to 50 | passes (the base ignores the plant and draws its own glint) | `plant-draws-fixed-glint`: the implementer writes its `lines.json`, see `twins/README.md` |

The twins' `find` lines are the base's lines in `packages/jobs/asset-tools/pixel/run-procedural.mjs`, lines the fix need not
touch; each was laid on a copy of the base and read with one job run: the first gives `changes 0 pixels` at the wrap for
seed 1 at 32 px and 4 frames, the second refuses seed 259 at 16 frames, the third gives seed-195 the sprite `361ebefbea6b…`.
If the fix rewrites one of those lines, write its `find` again against the fix, keeping its `wrong` program.

## Ambiguities and how they are read

- The palette: the criterion names none; the sweep uses `dawn16`, the palette of the issue's probe and of its example.
- "Keeps its sprite": the job's run isn't refused, writes `sprite`, and every check its kind names in `output_checks` passes.
- "Fails the first criterion, naming a seed": the planted sweep has a `sprite.drift` failure at the wrap, and the sweep's line
  for it names its seed (from 1 to 50), cell and frame count.
- A refusal counts as allowed for the sweep, as the issue's Scope permits refusing a frame count whose loop would snap; the
  sweep still asks that the job keep some items, and seed 259 at 16 frames must be kept.

## Running

No hub, GPU or timing: each test spawns the job up to 600 times, at most 8 at once. No `lane.json` is needed.
