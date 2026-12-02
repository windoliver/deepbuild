# Acceptance tests for #3970, Oracle lane: the upstream engine's placeholder tests, run against our output

This lane was written blind, by a job that saw no implementation (none existed). Its inputs were:

- issue #3970 and its Oracle page, which links one upstream test file to criterion 1 of 4
- that file at its pinned commit
- the #3970 suite's surface (`../3970/README.md`), written by the same job
- base commit `9cb951441baec5306d2d03b4b3ce611da2fd969d`

#136's rule applies: a linked test counts only when it runs against our output. So each case here bakes our piece and
asserts on what `deep-logic` answers for it. The implementing agent doesn't edit these files (AGENTS.md, Proof). A
dispute goes to a blind redraft of this job (design: Dogfooding). Criteria 2, 3 and 4 have no upstream test and stay
with `../3970/`.

## Source

The file is the upstream engine's own test, at godot commit `ed1daf0bf001b61586d9930840f2f1394092c079`, read from
the copy the Oracle page pins. It carries an MIT permission notice. No upstream code is copied and no upstream
engine is run. A case's values are re-expressed as data in `instance-placeholder-overrides.test.mjs`, so no notice
is carried.

| Criterion | File at the pinned commit | Lines | Use | Here |
|---|---|---|---|---|
| 1 | `tests/scene/test_instance_placeholder.cpp` | 105 to 132: no overrides, non-node values | port | test 1 |
| 1 | `tests/scene/test_instance_placeholder.cpp` | 213 to 238: with overrides, non-node values (45 over 12) | port | test 2 |
| 1 | `tests/scene/test_instance_placeholder.cpp` | 134 to 211, 241 to 340, 343 to 536 | left | below |

## The port

Upstream, a placeholder stands in a scene for a packed scene and becomes an instance of it only on a call. Values
set on the placeholder win over the packed scene's values. Here:

- The placeholder is cell `[0,0]` of `world.cells@1` while it is unloaded.
- The packed scene is that cell's document on the test disk.
- The instance is the resident props in the cells row once the cell reloads.
- An override is a prop's mutated state, committed to world pages on unload (`../3970/README.md`).

Both tests bake the `../3970/` round trip, using its fixtures, walker, helpers and judges by import. `[0,0]`
unloads at step 300 and reloads at step 900. One change: `[0,0]`'s document gains a second prop,
`{"id":"TestScene","pos":[5,0,5],"int_property":12}`, beside the suite's `crate`. That makes the cell's document a
different set of bytes with its own SHA-256, which the map names. Each test first holds that nothing of `[0,0]` is
resident during steps 300 to 899, which is the placeholder standing.

- **Lines 105 to 132, no overrides.** Upstream packs a node with `int_property` 12, has a placeholder named
  `TestScene` instance it, and checks that an instance exists, that its name is `TestScene` and that its
  `int_property` is 12.
  - Ours: the bake runs with `track: []`, so nothing is overridden.
  - At step 900, the row's `props` holds a `TestScene` entry, so an instance is made.
  - That entry is exactly `{cell:[0,0], id:"TestScene", pos:[5,0,5], int_property:12}`: the document's name and
    value.
  - The row's `deep_hash` is the hash of the packed documents' row (`../3970/README.md`'s definition).
- **Lines 213 to 238, with overrides.** Upstream sets `int_property` 45 on the placeholder, packs a scene whose
  `int_property` is 12, and checks that the instance reads 45.
  - Ours: the bake runs with the suite's one `prop` track entry, which overrides `crate`'s `pos` from (10, 0, 10) to
    (14, 0, 12) before the unload.
  - At step 900, the reloaded `crate` is at (14, 0, 12), not the packed (10, 0, 10): the override wins.
  - `crate` equals the packed prop with only `pos` changed.
  - `TestScene`, which had no override, reloads as packed with `int_property` 12.
  - `[0,0]`'s `active` entry still names the packed document's SHA-256 and size, so the override lives outside the
    packed document, as upstream's lives on the placeholder.
  - Upstream's override is an integer field. Ours is the field the issue mutates, a moved pose. The port keeps the
    shape, override wins over packed, not the number 45.

## What is left, and why

These cases test the upstream engine's object model, which `world.cells@1` doesn't answer to in this task. None
counts as a pass: a case not ported proves nothing here.

- **Lines 134 to 211 and 241 to 340** (node values and node arrays, with and without overrides). They check, by
  identity, that a property pointing at a node points at the instance's own child, or at the overriding node. A
  cell's props hold no reference to another object.
- **Lines 343 to 536** (a packed scene that holds a placeholder, built with the engine's editor tools). They cover
  the engine's scene format, node paths resolved inside an instance, and a nested placeholder. We have no nested
  cells, and the node paths are the engine's.

## Run

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3970-oracle/instance-placeholder-overrides.test.mjs    # deep-logic
```

It drives the same debug `deep-logic` that `../3970/` drives: from `DEEP_BIN_DIR`, else this checkout's
`target/debug`, built first with `cargo build --locked --bin deep-logic`. It does so through that suite's helpers,
and bakes the round trip twice, once a test, 1,201 steps each. Nothing here depends on time or load. `lane.json`
runs the folder alone, for the binary.

## Criterion to tests

| ID | Test | What it asserts | Fails on |
|---|---|---|---|
| `#3970.0b79a0e5` | "… lines 105 to 132: a prop reloaded with no override is the packed one, under its own name, with int_property 12" | Nothing of `[0,0]` is resident during steps 300 to 899. At step 900, `TestScene` is resident exactly as packed, and the row's `deep_hash` is the packed row's | the base; a reload that makes no props, renames one or changes a packed value; a hash that leaves props out |
| `#3970.0b79a0e5` | "… lines 213 to 238: a prop's override wins over its packed value on reload, as 45 wins over 12, and the packed document is unchanged" | At step 900, `crate` is at (14, 0, 12) with its other fields packed, `TestScene` is packed, and `[0,0]` still names its packed document | the base; `cells_unload_discards_props`; an override that leaks into the other prop; an override written into the document |

`BASE-FAILURE.txt` is the run at the base.
