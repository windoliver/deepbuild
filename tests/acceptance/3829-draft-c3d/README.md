# Acceptance tests for #3829, criterion 3 and criterion 5's range case

These were written blind, before any implementation was read. The job saw only these inputs:

- issue #3829's body, saved verbatim for this job;
- the base commit `08d10ec350d6df5e3864ff9915884146307012ab`, which is the merge base;
- AGENTS.md, GLOSSARY.md and `docs/technical-design.md` at the base: "Five ways in, all onto the same core", "Numbers
  version 0 has to hold" and "Dogfooding".

At the base it read, for surfaces only: `scripts/canvas-skill.mjs` (how the skill is generated from the core's dump),
`crates/deep-show/src/kinds.rs` (`kind_rows`, `dump_value`, `command`), `crates/deep-show/src/kinds/replies.rs`
(`kinds_reply`, `kinds_field`), `crates/deep-show/Cargo.toml`, `skills/deepbuild-canvas/SKILL.md`, and for the suite's
form `tests/acceptance/1832/README.md`, `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/twins-lint.mjs`,
`scripts/alone-lint.mjs`, `scripts/lanes-lists.mjs`, `scripts/proof-binaries.mjs`, and the suites 3150, 2041 and 307.
Nothing was run. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

Criterion 4 and criterion 5's first half are not this draft's.

## Criteria

| Criterion | ID | Test |
| --- | --- | --- |
| 3. For every listed kind, one `deep_kinds` call returns its fields, each with the name, type, unit, range and default the core's dump gives it, and every field the merge base's skill lists for that kind is among them by name. | `#3829.7973d6f1` | `ac3-fields.test.ts` |
| 5, second half. Planted: a `deep_kinds` that leaves out a field's range fails criterion 3. | `#3829.15ba35fd` | `ac3-fields.test.ts`, on the twin `deep-kinds-drops-range` |

**Surface.** The full `deep-show` (default features, `full`, the set `scripts/canvas-skill.mjs` dumps), as the hub's
canvas core runs it: `deep-show kinds --dump <dir>` for the core's dump (`kinds.dump@1`), and one `deep-show run`
scenario holding one `{"call": "deep_kinds", "op": "field", "path": "<kind>@<major>"}` call per listed kind. The listed
kinds are the `name@major` names the Kinds section of the checked-in generated skill, `skills/deepbuild-canvas/SKILL.md`,
holds that are entries of the dump's `kind@1` registry, the registry every kind is an entry of.

**Expected value.** For each listed kind, its one call's reply holds `lines`, one field object per field, whose field
names are exactly the dump entry's; each line's `name`, `type`, `unit`, `range` and `default` equal the dump field's (a
detail left out and a null one read the same). Every field name `fixtures/merge-base-SKILL.md` lists for that kind
under `### kind@1` is among the line names. No listed kind is refused.

**Wrong program.** `twins/deep-kinds-drops-range`: `deep_kinds`' field lines leave out `range`, while the dump keeps
it. Every listed field with a range then differs from the dump, so the test fails at its last assertion, naming each.

The comparison holds on later commits: details are compared with the dump of the same build, never with the base, so
kinds may gain, change or drop details; only the base skill's field names, which the criterion fixes, come from the
base. A kind the base skill lists that is no longer listed, or whose major changed, is not compared with it.

## The fixture

`fixtures/merge-base-SKILL.md` is the merge base's `skills/deepbuild-canvas/SKILL.md`, byte for byte, kept because
later commits change that file. Its field names are read from each `- name@major[ (notes)]: field; field; …` line of
its `### kind@1` part of the Kinds section, splitting on `; ` outside brackets and taking each field's name up to its
first `: ` or ` = `.

## Running

One file; it builds the full `deep-show` with `cargo build --locked --bin deep-show` into `CARGO_TARGET_DIR` (or the
checkout's `target/`), unless `DEEP_BIN_DIR` holds a `deep-show`, which it runs instead. It runs alone (`lane.json`):

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/3829-draft-c3d/
```
