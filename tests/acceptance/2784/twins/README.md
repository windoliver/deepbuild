# Twins for the 2784 tests

Each is `crates/deep-hook/tests/busy_disk.rs` as the change holds it with one fault planted in its second test, kept as
its wrong lines in the twin's `lines.json`. None replaces a test or a helper. `../twins.json` names them by criterion.
Each is a wrong program `../README.md` names under "Wrong programs each test fails on".

Not run by this job; the before lane runs them.

| Criterion | Twin | Replaces | The planted fault | Fails on it, at the assertion |
|---|---|---|---|---|
| `#2784.3c3e909f` (AC1) | `writers-spell-1m` | `crates/deep-hook/tests/busy_disk.rs` | The second test's writers spell their block size `bs=1m` again, the base's spelling, which GNU dd refuses | AC1: `GNU dd refused writers' operands, so on Linux those writers write nothing` |
| `#2784.bc2bd4cc` (AC2) | `writers-never-checked` | the same file | What the writers left is still gathered and never read, so the run answers `ok` whatever they wrote, as the base does | AC2, a dd that fails, and AC2, a dd that writes nothing: `a run whose writers wrote nothing passed, but it never loaded the disk` |
| `#2784.71e24b92` (AC3) | `syncs-bound-weakened` | the same file | The bound on syncs left behind is 300, not 3, so the stand-in's 20 pass it | AC3, writers that write: `busy_disk passed with 20 syncs left behind`. AC3, writers that wrote nothing: `a run that left syncs behind read as unproven, not as failing` |

How each reads, by the test's own printing and `affected.mjs`'s reading of it:

- `writers-spell-1m`: the stand-in GNU dd refuses all 16 writers (`invalid number: '1m'`); the program reads INCONCLUSIVE, and AC1 fails before it looks at the reading.
- `writers-never-checked`: four bursts, 0 syncs left, `ok`, exit 0: PASS.
- `syncs-bound-weakened`: the first burst leaves 20 syncs, the loop stops, the bound holds. Writers that wrote: `ok`, PASS. Writers that left their files empty: INCONCLUSIVE.

Left without a twin, because each twin costs the before lane a cold cargo build and its test time is capped: writers that ask for less than 1 GB, start fewer than four, share a file or start after the hooks, a run with written writers read as INCONCLUSIVE, a check of dd's status only or of the file's existence only, a panic on a failed writer, syncs counted by something the leftover processes don't match, and a writer check that comes before the bound on syncs.
