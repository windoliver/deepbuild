# Acceptance tests for #5256, redraft b: #448's AC10 with a contact shadow on

Written blind from issue #5256 (its account of the bug and its "Done when"), the design section it links
(`node scripts/design-section.mjs --issue 5256`: Light policy: soft shadows) and base commit `b93f8a96fe`, by a job that
never saw an implementation of #5256, any other worktree, branch, stash, pull request or earlier draft of this suite. It
covers one criterion of the issue's. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

## What was read

- At the base: `tests/acceptance/448` (`ac10-contact-shadows.test.ts`'s 2 cm cube scene, its views and its tolerances;
  `helpers.ts`, whose build, run, look, document and projection helpers are copied here and trimmed), `scripts/proof-change.mjs`
  (`readIssue`, `criterionId`) and `crates/deep-gpu-layer/src/main.rs`'s planted table.

## What the base already does, which these tests don't credit

`light_policy.contact` draws a contact shadow on the sun, the cube scene and its cascade reading run, and the march
grounds the cube at its base edge. Per the issue, the march also shadows the floor it starts from wherever a pixel spans
centimetres, so the open floor seen at 25° from 10 m reads darker with contact on at the base. `contact_counts_receiver`
is not in the base's planted table, so `--planted contact_counts_receiver` is refused there.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5256-redraft-b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5256-redraft-b/tsconfig.json
```

The file builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a folder named by
the run's process. Every test draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`.
The lane is in `lane.json`.

## Criterion to tests

The issue has no `### Acceptance criteria` list, so `readIssue` finds no criteria in it. The ID here is `criterionId`
applied to the criterion's clause of "Done when", as the job's brief gives it: SHA-256 of
`#448's AC10 holds at the 2 cm cube's base edge (at most 10% within 1 cm) and on the open floor (unchanged within 0.5%)`,
first 8 hex digits.

| ID | File | What it asserts |
|---|---|---|
| `#5256.53afcba3` | `contact-at-the-cube-and-open-floor.test.ts` | #448's 2 cm cube under a 30° sun at 10,000 lx, one cascade whose `shadow_far` is scaled from a first reading so its `texel_m` is 5 cm (checked within 10%), on a 40 m white floor, `contact: {length: 0.3, samples: 16}`: a 2 mm by 1 mm grid of floor points within 1 cm of the shadowed base edge at most 10% of the bare floor with contact on; floor points 0.35 m to 0.5 m along the light (#448's far view) and a 0.5 m grid 4 m to 8 m beyond the cube seen at 25° from 10 m at 480 × 320, each unchanged within 0.5% with contact on against off. `contact_counts_receiver` fails naming a point seen at 25° from 10 m |

## The planted twin

`contact_counts_receiver`, reached through `deep-gpu run --planted contact_counts_receiver`: a contact march that counts
the receiver's own depth as a hit. It can fail here: the issue measures this very fault on a floor seen at 25°, where a
pixel spans about 4 cm and the march's first steps sit 1 to 4 mm above the surface, so nearly every sunlit floor pixel
finds a hit and reads a few percent of its light. The wide view puts the open floor at that footprint (a pixel spans
about 2.4 cm across and 5.7 cm along the floor), which #448's own far view, at under a millimetre a pixel, does not, so
the twin names that view.

## Readings where the issue leaves a choice

- **"Holds at the 2 cm cube's base edge (at most 10% within 1 cm)"**: #448 AC10's points and its at-most-10% bound with
  contact on; #448's at-least-50%-without bound is about the cascade, not the contact march, and is left to #448's suite.
- **"On the open floor"**: floor points more than 0.3 m along the light from the only caster, the cube, in #448's far view
  and in a wide view at the footprint the issue names; "unchanged" is contact on against the same document without it.
