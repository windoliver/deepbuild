# Blind redraft a: #5256's criterion on #448's AC10

Written blind from issue #5256 (its account of the bug and its "Done when"), the design section it links
(`node scripts/design-section.mjs --issue 5256`: Light policy: soft shadows) and base commit `b93f8a96fe`, by a job that
never saw an implementation of #5256, an earlier `tests/acceptance/5256/`, any other worktree, branch, stash or pull
request. It covers one criterion; the implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- The issue: a contact march whose first steps sit 1 to 4 mm above the surface reads the receiver's own depth wherever a
  pixel spans centimetres (a floor at 25° spans about 4 cm), so a sunlit floor far from any caster reads 1% of its light.
- The design: `contact: {length: m = 0.3, samples: u8 = 16}` on the light policy, a world-space march toward the key light
  over the ao prepass's depth.
- At the base: `tests/acceptance/448/` (`ac10-contact-shadows.test.ts` and `helpers.ts`, whose cube scene, texel scaling,
  pinhole, `deep-gpu run` caller, Metal requirement and build are copied into `helpers.ts` here) and
  `crates/deep-gpu-layer/src/main.rs`'s planted table, which has no `contact_counts_receiver`.

## What the base already does, which these tests don't credit

The base draws `light_policy.contact` and grounds the 2 cm cube, so the base edge test may pass there. The open floor test
is the one the issue says fails on main: with pixels about 4 cm across the floor shadows itself. The twin fails at the
base because `--planted contact_counts_receiver` is refused.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5256-redraft-a --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5256-redraft-a/tsconfig.json
```

The file builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a folder named by
the run's process. Every test draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`.
The lane is in `lane.json`.

## Criterion to tests

The issue has no `### Acceptance criteria` checklist, so `readIssue` in `scripts/proof-change.mjs` finds no criterion in
it. The ID is its `criterionId` over the "Done when" clause that names #448's AC10: "#448's AC10 holds at the 2 cm cube's
base edge (at most 10% within 1 cm) and on the open floor (unchanged within 0.5%)", which gives `#5256.53afcba3`. Each
test's name starts with it.

| ID | File | What it asserts |
|---|---|---|
| `#5256.53afcba3` | `ac448-10-contact-shadow.test.ts` | #448's cube scene (a 2 cm cube, a 10,000 lx sun 30° up, one cascade scaled to 5 cm texels, checked within 10%): floor points on a 2 mm by 1 mm grid within 1 cm of the shadowed base edge read at most 10% of the bare floor with `contact: {length: 0.3, samples: 16}`, and at least 50% without. The same cube on a 30 m floor seen from 6 m at 25° at 480 × 320, pixels about 4 cm across as in #446's pool: every floor point of a 0.1 m grid in view and more than 0.35 m from the cube reads contact on equal to off within 0.5%. `contact_counts_receiver` fails naming the open floor |

## The planted twin

`contact_counts_receiver`, reached through `deep-gpu run --planted contact_counts_receiver`: a contact march that counts
the receiver's own depth as a hit. It can fail here: the open floor view has the pixel size at which the issue measured
the self-shadow (the floor at 25°, about 4 cm a pixel), where a march that counts the floor's own depth darkens nearly
every sunlit pixel far below 99.5%. The base edge test is not its twin, since a march that shadows more only darkens the
edge further.

## Readings where the issue leaves a choice

- **"The open floor"**: floor points more than 0.35 m from the cube in any direction, so every one is more than 0.3 m along
  the light from it; seen at the issue's angle and pixel size, since a close view with sub-millimetre pixels separates the
  march's steps from the floor and would not show the self-shadow.
- **"At most 10% within 1 cm"**: read as #448's suite read it, floor points 1.5 mm to 9.5 mm past the cube's far face from
  the sun at most 10% of the same pixel without the cube.
