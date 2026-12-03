# Dispute: two first-draft tests that can't pass on any program

This redraft exists because of this dispute. This file is the work's, not the blind job's: the job wrote the other
files of this folder and never saw this one.

## The golden.rs decode

The first draft's fifth test in `tests/acceptance/1997/ac1-decode.test.mjs`, "the GPU layer's golden.rs decode returns
the core's value for all 256 codes", has no judge. Its body is one call that reports BLOCKED, on the work as at the
base:

```
Error: BLOCKED: crates/deep-gpu-layer/src/golden.rs srgb_to_linear is private to the deep-gpu binary and no call of deep-gpu returns its value per code (README: Readings, R2)
```

Its README's unblock is a public reach of the function or the fold into the core (#1908), and the issue puts both out
of scope: "Folding the copies into one owner is #1908". `golden-decode.test.mjs` here reaches the decode the
`deep-gpu` binary calls per pixel and builds it beside the real `deep-canvas`. It fails at the base, where 34 codes
differ in the last bit, and passes on the work.

## The lint's reach

The first draft's second test in `tests/acceptance/1997/ac3-arch-lint.test.mjs`, "the canvas lint reaches each of
these crates, and its findings there are zero or each listed…", takes a crate as reached only when the lint's PASS
line names it or a finding sits under `crates/<crate>/`. The lint prints its PASS line only when nothing in the whole
canvas scope is found. On the work, with no finding in these five crates, main's findings in deep-canvas-effects and
naga's tree (#4299) still keep the PASS line from printing:

```
the canvas lint's run names no scope for deep-canvas: neither its PASS line's crates nor any finding in crates/deep-canvas/
```

The same holds for each of the five crates. The criterion speaks of "the lint's findings for these crates"; findings
in other crates are not its. `lint-findings.test.mjs` judges those findings, and `lint-reach.test.mjs` proves the
reach the Scope line asks for by planting a platform power in each crate's color file.
