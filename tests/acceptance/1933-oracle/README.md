# Acceptance tests for #1933, Oracle lane: the upstream bake-range test, run against our export

Written blind by a job that saw only issue #1933, the design (`node scripts/design-section.mjs --issue 1933`), the
base commit `a98f272d5d`, the Oracle page for #1933 and the one vendored file it links, and the owner's brief. No
implementation of #1933 existed or was read, and no other worktree, branch, stash or PR was looked at. #136's rule
applies: the linked test counts only when run against our output, so the test builds the character document of
`../1933/`, exports it through `deep-show run` and asserts upstream's expectation on the file we write. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Scope: criterion 4 only, the one the Oracle page links an upstream test to. Criteria 1, 2, 3 and 5 have none and stay
with `../1933/`.

## What was read

- `gh issue view 1933 --repo windoliver/deepbuild`; the design sections it links; `AGENTS.md`.
- The Oracle page (`doneright/oracles/issues/1933.md`, branch `doneright` of `DeepBuildAI/deepbuild`) and, once, the
  test it links under `doneright/oracles/vendor/`, lines 63 to 88. Nothing is read from it at run time.
- The surfaces: `../1933/helpers.ts` (the character, its document and the export), `../434/motion/helpers.ts` (the
  .glb reader), `../1938/helpers.ts` (deep-show's build and `run`), `../434-oracle/README.md` (the shape of an Oracle
  suite and how a planted program is rejected).

## Source

| Criteria | Upstream, pinned commit | What was ported | Use | Planted program it rejects | License |
|---|---|---|---|---|---|
| 4 | the upstream 3D suite at `0a185570987c77ae54d4f77fa7888f08609e2b96` | `tests/python/bl_animation_bake.py:63-88`, the bake of an object's transform over frames 0 to 9 into a new action: every curve holds exactly 10 keys and its last key sits at frame 9 (to 6 places) | port | `drops_closing_key` | the script is GPL, so none of it is copied: only its assertion is re-expressed here |

The port: every curve (each channel of a glTF animation) of the non-looping clip `act`, baked over [0, 2] s at
120 Hz, holds exactly 241 keys with its last at 2 s; every curve of the looping clip `cycle` holds 240 keys, its last
at 239 ÷ 120 s, and none at 2 s. "To 6 places" reads as a difference under 5e-7 s.

## Criteria to tests

| ID | File (tests) | Upstream assertion, on our export | Rejects |
|---|---|---|---|
| AC4 #1933.def29a04 | `ac4-bake-range.test.ts` (2) | (1) the character exported with `act` and `cycle`: every curve's key count and last key, as above. (2) the same export under `drops_closing_key` is rejected | `drops_closing_key`: `failed` `asset.roundtrip` with no file left at `out` and a `roundtrip.keys` issue naming `act` and 240 keys, or `exported` with a file whose `act` fails the same assertion |

`twins.json` maps the criterion's ID to the planted name its test runs.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1933-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1933-oracle/tsconfig.json
```

The file builds `deep-show` through `../1938/helpers.ts`, so `lane.json` runs it alone. Nothing is fetched. The suite
strips `GIT_*` from its environment.

## At the base

`BASE-FAILURE.txt`: INCONCLUSIVE, not run. No test grant came within 44 minutes, and the throttle was stopped by PID
when the hour for testing ran out. Read from the base's code, not observed: the bake-range test should fail because
the base refuses `sample: 120` with `bad_gltf`, and the twin because `deep-show run` refuses `drops_closing_key` with
`bad_input`.

## Surfaces this job invented beyond the brief (mine)

- The curve of the port is one glTF animation channel (one node, one path), the frame range is the export clip's
  `span` at its `sample` rate, and "the last key at frame 9" becomes the last key at 2 s for `act` and 239 ÷ 120 s for
  `cycle`.
- A rejected planted run is `failed` `asset.roundtrip` with no file at `out` and an issue `{code: 'roundtrip.keys',
  clip: 'act', keys: 240}`, or `exported` with a file the same assertion fails.
- Everything `../1933/README.md` lists for the character and its document.
