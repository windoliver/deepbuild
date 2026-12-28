# 0071: a spring within 1e-7 of critical damping, or with no stiffness, is solved as critically damped

Decisions in `crates/deep-canvas-motion/src/spring.rs`, from #4400. The unit tests beside it prove them.

- **The slow overdamped root is `-w0 / (zeta + root)`.** `-w0 * (zeta - root)` cancels to exactly 0 once `zeta * zeta - 1` rounds to `zeta * zeta` (at `zeta = 1e8`), and the integral then divides 0 by 0. The two forms are the same number; only this one keeps its digits.
- **`|zeta - 1| <= 1e-7` uses the critically damped branch in `at`, `integral` and `extremes`.** Both the underdamped and the overdamped forms divide by a width that goes to 0 there (`wd`, `r2 - r1`) and lose half of f64's digits. The critical solution differs from the true one by about the distance in `zeta`, under the `1e-6` the checks need.
- **`w0 == 0` is the same branch, and its integral is `e0·t + v0·t²/2`.** `from_decay(0.0, 0.0)` has no stiffness; the closed forms divide by `w` and give NaN. Free motion is what such a spring does.
- **`expm1` replaces `exp(x) - 1` in the overdamped integral.** A root near 0 times a short span would otherwise lose its digits in the subtraction.
