# Acceptance tests for #5256: A contact shadow never shadows the surface it marches from

Written first, blind, from issue #5256, the design section it links (`node scripts/design-section.mjs --issue 5256`:
Light policy: soft shadows) and base commit `b93f8a96fe`, by a job that never saw an implementation of #5256, any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

The issue; the design section; at the base, `tests/acceptance/446` (`helpers.ts`'s `houseDoc` and `inSunPool`,
`point-cache.test.ts`'s pool check) and `tests/acceptance/448` (`helpers.ts`, `ac10-contact-shadows.test.ts`, its lane,
twins and README), `crates/deep-canvas-scene3d/src/sets.rs` (`contact`) and `scripts/proof-change.mjs` (`readIssue`).
The fixtures are copied into `helpers.ts`, since suites don't import each other.

## What the base already does, which these tests don't credit

The base draws `light_policy.contact` and the house's pool without it: the pool with contact removed reads 2,700 nits
and the cube's 5 cm cascade is calibrated as #448's AC10 does. With contact on, the base's march counts the floor's own
depth, so the pool reads about 23.7 nits and the open floor darkens: both tests of the pool and the cube fail at the base
for that reason. `contact_counts_receiver` is refused at the base (`--planted` names it not), so its two twin tests fail
there too, as a refused run.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5256 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5256/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the later file reuses. Every test draws on macOS's Metal device; off macOS it
fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`; nothing here is timed.

## Criteria to tests

The issue has no `### Acceptance criteria` checkboxes, so `readIssue` finds none. Its "Done when" line names four; each ID
is `#5256.` and the first 8 hex digits of SHA-256 of that clause's text as the line spells it, trimmed, white space
collapsed (`readIssue`'s rule). Each test's name starts with its ID.

| ID | Clause | File | What it asserts |
|---|---|---|---|
| `#5256.d8f99438` | #446's pool reads 2,700.9 within 2% with contact on | `house-pool.test.ts` | #446's house by day, dark sky, from inside the left room at 480 × 320 (`point-cache.test.ts`'s view): every floor pixel in the sun's pool through the left window (margin 0.1 m, at least 500) reads ρE cosθ/π (2,700.9 nits) within 2% on the linear target, with contact removed and with `contact: {length: 0.3, samples: 16}` |
| `#5256.53afcba3` | #448's AC10 holds at the 2 cm cube's base edge (at most 10% within 1 cm) and on the open floor (unchanged within 0.5%) | `cube-contact.test.ts` | #448 AC10's scene: a 2 cm cube under a 30° sun, one cascade scaled to a 5 cm texel (checked within 10%); floor points 1.5 to 9.5 mm past the cube's shadowed face at most 10% of the bare floor with contact on; floor points 0.35 to 0.5 m along the light with contact on within 0.5% of contact off. The planted march fails naming the open floor |
| `#5256.818aa53c` | #446's suite passes with no edit | none here | Held by running `tests/acceptance/446` itself, unedited, at the change |
| `#5256.a14f7295` | A planted march that counts the receiver's own depth fails naming the pool. | `house-pool.test.ts` | The pool check under `--planted contact_counts_receiver` fails, a failure naming `the pool` |

## Assumed surfaces

The base's `deep-gpu run` with `view3d` (`targets: ['linear']`, `cascades: true` and its `maps[0].texel_m`), the
document's `light_policy.contact`, and one new planted program, reachable only through `deep-gpu run --planted <name>`:

| Name | The wrong program | Criterion |
|---|---|---|
| `contact_counts_receiver` | The contact march counts a hit wherever the depth it reads is nearer than the step, the receiver's own surface included (the base's march) | `#5256.a14f7295`, `#5256.d8f99438`, `#5256.53afcba3` |

## Readings where the issue leaves a choice

- **"#446's pool"**: `point-cache.test.ts`'s proof-line check, the house by day under a dark sky seen from
  (−2, 2.2, −2.5) toward (−2, 0, 2.6), 60°, 480 × 320; the house's own policy (PCSS, shadowed 2 spots and 2 points)
  with contact on or its `contact` key removed.
- **"#448's AC10"**: its scene and readings as `tests/acceptance/448/ac10-contact-shadows.test.ts` makes them, keeping
  only the parts this issue names (the 10% at the base edge, the 0.5% on the open floor); its at-least-50%-without, seek
  and cost checks stay #448's.
- **The planted twin of the cube**: the base's march darkens the open floor (the issue: it breaks #448 AC10 on main), so
  the planted march must fail naming `the open floor`.
