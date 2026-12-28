# Acceptance tests for #4400: Spring overdamped r1 cancellation and near-critical precision

Written blind from issue #4400, its linked design (Channel and key; Constraint: spring chain) and base commit
`5aee25592`, through the public `deep_canvas_motion::spring::Spring` API (`at`, `integral`, `extremes`, `from_mass`,
`from_decay`). The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Run them

**The implementer adds this entry** (this job may write only here):

```toml
# crates/deep-canvas-motion/Cargo.toml
# Issue #4400: the acceptance tests, written blind in tests/acceptance/4400.
[[test]]
name = "acceptance_4400_spring"
path = "../../tests/acceptance/4400/spring.rs"
```

```
cargo test --locked -p deep-canvas-motion --test acceptance_4400_spring
```

## What each test is for

- AC1, `Spring { w0: 10, zeta: 1e8 }`: integral about 0.5 (exact 0.49999999375), rate -5e-8 within 1e-10, and an
  extreme at 8.4056e-9 s for a kick of 1. The base returns NaN, -0.0 and `None`.
- AC2, zeta in `1 ± 1e-15`, `1 ± 1e-9`, 1 and `from_mass(1, 3, 2 sqrt 3)`: `at`, `integral` and `extremes` within 1e-6
  of the critical spring (extremes compared as `w0 * t`, so a time far from the start is judged in radians), and rate
  and value against finite differences of `at` and `integral`. The extremes case is `e0 = 1, v0 = -1.01 w0`, whose
  critical extreme is at `101 / w0`; on the base the underdamped and overdamped branches miss it by more than 1e-6.
  The value, rate, integral and finite-difference comparisons pass on the base at 1e-6 (its error there is about
  1e-7); they guard the fix, not the base.
- Planted twins (the old `-w0 * (zeta - root)` formula and the old underdamped extreme, copied into the test file):
  `old_slow_root_cancels_to_zero_at_zeta_1e8_and_integrates_to_nan` and
  `old_underdamped_extreme_drifts_past_1e_6_radians_from_critical_at_zeta_one_less_1e_9` pass on any tree and show
  the failures the other tests catch.
- Scope's `from_decay(0.0, 0.0)` guard: a free particle, `e0 + v0 t`, never NaN.
