# Twins for the 5936 tests

Each twin is kept in the line form: its folder holds only `lines.json`, whole-line edits the proof lanes lay over the
change's product files (`scripts/proof-runs.mjs`, `twinOverlay`), written by this suite's blind job against the base
`2500bfa8d8`. A twin replaces product files only, never a file under `tests/`. A twin whose lines no longer match the
change reads as BLOCKED, never as a pass; its `lines.json` is then written again against the change by a blind redraft.

| Criterion | Twin | The one rule it breaks | Test it fails |
|---|---|---|---|
| `#5936.c1d859f3` | `no-bias` | The five lines of #2033's own `no-bias` twin: no depth bias or normal offset in the sun's and the local lights' shadow lookups (`scene3d.wgsl`, `sun_plane.wgsl`, `local_lit.wgsl` in `crates/deep-scene3d-render/src/`) | `ac2-suites-unchanged.test.ts`: #2033's four files, where its AC1, AC3 and AC4 fail (`../TWINS-RUN.txt`) |

AC1 (`#5936.3b6f5c99`) has no twin: its tests fail on the merge base at their assertion, which the criterion asks
for ("the sun settings the castle ships today fail it"); `../BASE-FAILURE.txt` holds that run.
