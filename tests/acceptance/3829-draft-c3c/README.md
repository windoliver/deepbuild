# Acceptance tests for #3829: criterion 3, and criterion 5's range case

Written blind, first, for criterion 3 and the second half of criterion 5 only, by a job that saw the issue's text
(as saved for it), `AGENTS.md`, `GLOSSARY.md` and the design sections "Five ways in, all onto the same core", "Numbers
version 0 has to hold" and "Dogfooding" of `docs/technical-design.md`, all at base commit `08d10ec350d6`, and the
code there. It never saw an implementation, another branch, a later commit, a pull request, the issue's comments or
any other `tests/acceptance/3829*` folder. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Nothing here was run where it was written.

At the base, for call shapes only: `scripts/canvas-skill.mjs` (how the skill is made from `deep-show kinds --dump`),
`crates/deep-show/src/kinds.rs` (`kind_rows`, `fields_of`, `dump_value`), `crates/deep-show/src/kinds/replies.rs`
(`kinds_reply`, `kinds_field`), the suites `3150/`, `307/`, `1051/` and `1832/`, and `scripts/proof-runs.mjs`,
`scripts/proof-binaries.mjs`, `scripts/alone-lint.mjs` and `scripts/lanes-lists.mjs` for the twin and lane forms.

## The fixture

`merge-base-skill.md` is `skills/deepbuild-canvas/SKILL.md` at the base, byte for byte: the merge base's skill, which
the issue's Proof keeps as criterion 3's fixture. Its Kinds section lists, under `### kind@1`, each kind's fields as
`name: type unit [min, max] = default`, joined by `; `; the test reads each field's name as the words before its
first `: `, splitting only at a `; ` outside brackets and quotes.

## Criteria, surfaces, expected values and wrong programs

| Criterion | Surface | Expected value | Wrong program |
| --- | --- | --- | --- |
| `#3829.7973d6f1` (3), first half | `deep_kinds` `op: field` with `path: <kind>@<major>`, one call per kind, played by the full `deep-show run`; the core's dump from `deep-show kinds --dump` of the same binary; the listed kinds are the `name@major` names in the Kinds section of `skills/deepbuild-canvas/SKILL.md` on disk that are entries of the dump's `kind@1` registry | each call answers, unrefused, one line per field of the kind's dump entry and no other, and each line's `name`, `type`, `unit`, `range` and `default` equal the dump field's (absent reads as null; objects compared whatever their key order) | `twins/drops-a-range`: `deep_kinds` leaves out the range of the first field with one in each kind's answer |
| `#3829.7973d6f1` (3), second half | the same calls, and `merge-base-skill.md` | every field name the merge base's skill lists for a listed kind is the `name` of a line of that kind's answer | `twins/drops-a-field`: the core's kind listing drops each kind's last field, from the dump and `deep_kinds` alike, so only the merge base's names catch it |
| `#3829.15ba35fd` (5), its second half | criterion 3's first test | that test fails on a `deep_kinds` that leaves out a field's range | `twins/drops-a-range`, listed for this criterion in `twins.json` |

The tests compare `deep_kinds` with the dump of the same commit, never with numbers written here, so kinds that gain,
change or drop field details after the base still pass when `deep_kinds` gives what the dump gives. Only field names
are read from the merge base's skill, and only for kinds the skill on disk still lists. A kind whose major changed
since the base has no fields in the fixture and is checked against the dump alone. A `name@major` in the Kinds
section that is no `kind@1` entry of the dump, such as a registry's name in a written line, is not taken as a listed
kind; whether the index lists exactly the dump's kinds is criterion 4's, not tested here.

The merge base meets criterion 3, so these tests are proven by their twins, not by failing there.

## How it runs

`kinds.test.ts` holds both tests. Its hook takes `deep-show` from `DEEP_BIN_DIR` when that is set, and otherwise
runs `cargo build --locked --bin deep-show` (its default features are `full`, the set the hub runs and
`scripts/canvas-skill.mjs` dumps) in the checkout, reading the binary from `CARGO_TARGET_DIR` or `target/`. It then
dumps the kinds once into a temporary folder and plays one scenario holding one `deep_kinds` call per listed kind.
`lane.json` runs the folder alone, as a binary suite. Each twin is kept as lines (`twins/<twin>/lines.json`), laid over
product code, never over a file under `tests/`.

```
node scripts/throttle.mjs test --wait <min> -- npx vitest run tests/acceptance/3829-draft-c3c/
```
