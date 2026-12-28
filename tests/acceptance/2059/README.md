# Acceptance tests for #2059: a written line for every kind the listing shows

Written first, blind, from issue #2059 (its Scope and four acceptance criteria), the design sections it links
(canvas primitives: Registry and seal: registries, from "An entry with no description carries none"; Canvas module;
technical design: the `deep_kinds` part of Five ways in) and base commit `9cb951441`, by a job that saw no
implementation; none existed. Modelled on `tests/acceptance/2041/`. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft. One test per criterion, no comments.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node --test --test-concurrency=1 tests/acceptance/2059/ac1-kind-registry-described.test.mjs tests/acceptance/2059/ac2-drawn-kinds.test.mjs tests/acceptance/2059/ac3-gpu-lines-and-lint.test.mjs tests/acceptance/2059/ac4-no-generated-line.test.mjs
```

Each file builds `deep-show` in this checkout with `cargo build --locked --bin deep-show --no-default-features
--features <set>` (a shipped build set: `core`, `r1`, `r2` or `full`; no test feature), copies the binary to a
temporary folder and runs it from there; a failed build fails the test `BLOCKED` with cargo's error. Run them one at
a time: each set's build replaces the last one's binary in `target/debug` (`lane.json`). AC1 builds all four sets;
AC2, AC3 and AC4 build `full`.

## Tests and criteria

| File | Criterion | Surface |
|---|---|---|
| `ac1-kind-registry-described.test.mjs` | AC1 | `crates/deep-show/descriptions.json` records `kind@1` at 0; on each of `core`, `r1`, `r2`, `full`, `deep-show kinds --dump` reads `kind@1` `described` equal to `total`, and the lane on that dump with the checked-in counts prints no FAIL line about `kind@1` or one of its kinds; the `full` dump planted `drops_mark_line_description` reads `described` one under `total` and the same check then fails naming `mark.line@1` (the lane's line for the new kind with none) |
| `ac2-drawn-kinds.test.mjs` | AC2 | `full`: `deep_kinds list` (registry `kind@1`) gives each of the 13 drawn kinds one non-empty line not starting `a kind (` or `a core kind`, and the `deep_kinds sheet` line of each reads `- <kind>: <that line>`; planted `drawn_table_without_matte`, `deep_kinds list` gives `matte@1` no description and the same check fails naming `matte@1` |
| `ac3-gpu-lines-and-lint.test.mjs` | AC3 | `full`: the dump's `kind@1` gives `gpu.material@1`, `gpu.pass@1` and `gpu.compute@1` three different lines and every kind a non-empty one; the lane on that dump, with counts written exactly from it, prints no FAIL line about `kind@1` or one of its kinds (so none restates its name, no two are equal and none is over the lane's cap); the dump planted `gpu_pass_copies_material` gives `gpu.pass@1` the line of `gpu.material@1` and the lane then prints a FAIL line naming both |
| `ac4-no-generated-line.test.mjs` | AC4 | `full`: no kind in `deep_kinds list` or the dump's `kind@1` has a line starting `a kind (` or `a core kind` (case folded); planted `arch_wall_generated_line`, the dump gives `arch.wall@1` a line starting `a kind (building): `, counts `kind@1` `described` as the clean dump does, and the same check fails naming `arch.wall@1` |

A FAIL line is about `kind@1` when it contains `(kind@1)` (a finding about one kind's line) or starts
`FAIL descriptions: kind@1:` (a finding about the registry's count). Lines about other registries are not this
issue's and are ignored.

## Names this suite chooses

### Planted programs

Each a name `Planted::named` in `crates/deep-show/src/kinds.rs` takes, so `deep-show kinds --dump <dir> --planted
<name>` and `deep-show run --planted <name>` (`deep_kinds list` and `sheet`) both take it, as #2041's
`keeps_generated_kind_line` is taken. Each is in every shipped build set; no new cargo feature. Each changes one
kind's line and nothing else.

- `drops_mark_line_description`: the listing in which `mark.line@1`'s registration carries no line, so it is listed
  with no `description` and counted as missing in `kind@1`.
- `drawn_table_without_matte`: the listing whose table of lines for core and drawn kinds holds no line for
  `matte@1`, so it is listed with no `description`.
- `gpu_pass_copies_material`: the listing in which `gpu.pass@1`'s registration carries `gpu.material@1`'s line, so the
  two read the same line.
- `arch_wall_generated_line`: the listing whose table gives `arch.wall@1` the base's old generated line, `a kind
  (building): <its param names, comma-separated>` (base's `generated_kind_line`), as its description.

### The lane and the counts

The lane is #2041's, unchanged: `node scripts/canvas-closures.mjs descriptions --listing <dump> [--counts <file>]`.
AC1 runs it with the checked-in `crates/deep-show/descriptions.json`; AC3 with a counts file the test writes from the
dump's own entries. "The limit that lane holds" is the lane's own cap; the suite doesn't restate its number.

## On the merge base

`BASE-FAILURE.txt` records this suite's run at `9cb951441`: `INCONCLUSIVE`, because no build grant came within its
15-minute wait, so nothing was built and no assertion ran. What the base's source gives each criterion, read and not
run:

- AC1 fails: `descriptions.json` records `kind@1` at 77, and every set's `kind@1` holds kinds with no line.
- AC2 fails at its first check: base's `hand_written` holds lines for `rect@1`, `text@1` and `path@1` only, so
  `image@1`, `marks@1`, `axis@1`, `scale@1`, `mask@1`, `group@1`, `star@1`, `frame@1`, `matte@1` and
  `overlay.frame@1` are listed with none.
- AC3: the issue says the three GPU kinds share one sentence on main, but at `9cb951441` #2041 has already given
  them three (`operator_description` in `crates/deep-canvas-effects/src/module.rs`), so its three-lines check
  passes there. The test still fails on the base at its "every kind carries a non-empty line" check, and past that at
  its planted step, which the base doesn't know (`deep-show kinds --dump ... --planted gpu_pass_copies_material`
  answers `bad_input`, exit 2).
- AC4: the base already writes no generated line (#2041 removed it outside its planted `keeps_generated_kind_line`),
  so the clean half can pass on the base and the test fails at its planted step, `bad_input`.

## Not tested here

- Where each line is written (on its registration, in the scene3d and building table, or in the listing's own
  table for core and drawn kinds): no surface the issue names shows where a line came from; the plants name where
  each would go so the implementer builds them there.
- The 13 drawn kinds' lines on `core`, `r1` and `r2`: AC2 reads them on `full`, where all 13 are drawn; AC1's count
  covers every kind each set lists.
- The other registries' entries, tools and refusal codes: out of this issue's scope.
- `deep kinds --dump` through the `deep` CLI: the suite runs `deep-show kinds --dump`, which that command calls.
