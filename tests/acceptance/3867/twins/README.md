# Twins for the 3867 tests

The third criterion (`#3867.f0814caf`) says what stays as it was, so its five tests pass on the merge base. Each twin
is `packages/hub/src/admission.ts` as the change holds it with one wrong line in `admitOn`, kept in its `lines.json`.
`../twins.json` names them. They were written after the fix, by the session that wrote it, not by the blind job.

| Twin | The planted fault | Tests of `#3867.f0814caf` that fail on it |
|---|---|---|
| `declared-admitted-on-one` | every declaration above 0 is admitted on 1 MB | `admitOn([], 900, 1000)`; a declared 900 MB beside one or two clean peaks; every declared whole number from 1 |
| `class-constant-dropped` | a run that declares nothing is admitted on 1 MB, not its class's constant | a run that declares nothing (1000, 4000); every run with fewer than three clean peaks that declares nothing |

The tests of the other two criteria fail on the merge base and need no twin.
