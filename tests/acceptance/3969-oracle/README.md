# Acceptance tests for #3969, Oracle lane: the upstream engine's placeholder and resource tests, run against our output

Written first, blind, from issue #3969, its Oracle page (which links upstream tests to criterion 1 of 4), the two
upstream test files that page pins, the #3969 suite's surface (`../3969/README.md`, written by the same job) and
base commit `86b30fc9cad7315a9a779da81f631b8959d22a83`, by a job that never saw an implementation; none existed.
#136's rule applies: a linked test counts only when run against our output, so each case here bakes our piece and
asserts on what `deep-logic` answers for it. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Criteria 2, 3 and 4 have no upstream test and stay
with `../3969/`.

## Source

Both files are the upstream engine's own tests at commit `ed1daf0bf001b61586d9930840f2f1394092c079`, read from the
copies the Oracle page pins. Each carries an MIT-style permission notice. No upstream code is copied and no
upstream engine is run: a case's values are re-expressed as data in `placeholder-and-resource.test.mjs`, so no
notice is carried.

| Criterion | File at the pinned commit | Lines | Use | Here |
|---|---|---|---|---|
| 1 | `tests/scene/test_instance_placeholder.cpp` | 105 to 132, the case with no overrides and no node values | port | test 1 |
| 1 | `tests/core/io/test_resource.cpp` | 532 to 574, saving and loading | port | test 2 |
| 1 | `tests/scene/test_instance_placeholder.cpp` | 134 to 211, 213 to 340, 343 to 536 | left | below |
| 1 | `tests/core/io/test_resource.cpp` | 369 to 530, 576 to 629 | left | below |

## The port

A placeholder there is a node that stands in a scene for a packed scene and becomes its instance only on a call. A
cell of `world.cells@1` is the same idea on our side: the map names its document by hash, nothing of it is loaded,
and at its activation step the document is read and the cell stands in the active set. A resource saved to a file
and loaded back there is, here, a cell's document written to the test disk under its hash and read back at the
cell's step. What our surface answers for both is a step's `active` entry, `{cell, doc, bytes}` (`../3969/README.md`:
A step's record), and each upstream value is held against it.

One piece serves both tests: a row of four cells, `[0,0]` to `[3,0]`, of 75 m, radii 1 and 2, and the #3969 suite's
walker going east for 600 steps, one tick of 0.25 m a step, from the middle of `[0,0]`. By the suite's rule the
record of step 150 is the first that holds `[2,0]` and the record of step 450 the first that holds `[3,0]`. The
bake reads the test disk with `jitter_ms: 20`, so each case is also held under criterion 1's jitter.

- **Lines 105 to 132: an instance from a placeholder, no overrides, no node values.** Upstream packs a scene whose
  node has `int_property` 12, has a placeholder named `TestScene` make its instance, and checks three things: an
  instance is made, it has the placeholder's name, and its `int_property` is 12. Ours: cell `[2,0]`'s document is
  the 38 bytes `{"name":"TestScene","int_property":12}`. The cell is in no step's `active` before step 150 (the
  placeholder stands, nothing is made early); at step 150 it has an entry (an instance is made); the entry's `cell`
  is `[2,0]`, the name the map gave it (the placeholder's name is kept: a cell is named by its key, so the upstream
  string is the document's own `name`); and its `doc` and `bytes` are the SHA-256 and the size of those 38 bytes
  (the instance is the packed scene, the one whose `int_property` is 12).
- **Lines 532 to 574: saving and loading.** Upstream saves a resource named `Hello world`, with the metadata
  `ExampleMetadata` (40, 80) and a string of line breaks, a tab and a backslash, and a child resource named
  `I'm a child resource`; loads it back; and checks those four values. It does so twice, through its binary and
  its text formats. Ours: cell `[3,0]`'s document is those four values as JSON, 159 bytes, saved to the test disk
  under its SHA-256. At step 450 the cell's entry has that `doc` and `bytes`: what loaded back is byte for byte
  what was saved, and the test reads the four values out of those bytes. Our disk has one form, a document's bytes
  under their hash, so the case runs once.

## What is left, and why

Each of these tests the upstream engine's own object model, which nothing of `world.cells@1` answers to in this
task. None is a pass: a case not ported proves nothing here.

- **Placeholder, lines 134 to 211** (no overrides, a node value and an array of nodes): they check that a property
  of the instance that points at a node points at the instance's own child, by identity, and not at the packed
  original. A cell's document is bytes by hash; it holds no reference to another object.
- **Placeholder, lines 213 to 340** (with overrides): a placeholder that stores property values of its own, which
  win over the packed scene's (45 over 12, a node, an array of nodes). A cell has `doc` and `bounds` and no
  per-cell override, so there is nothing to win.
- **Placeholder, lines 343 to 536** (a packed scene that holds a placeholder, with and without overrides, built
  only with the engine's editor tools): scenes saved through the engine's scene format and loaded again, a child
  that stays a placeholder until that call, and a node path stored on the placeholder resolved inside its instance.
  The node paths and the scene format are the engine's. The part that isn't, a child that stays unloaded after its
  parent loads and a document read back from a file, is what the two ported cases hold.
- **Resource, lines 369 to 530** (duplication): shallow and deep copies of a resource and of the containers that
  hold it, by identity. Our documents are never copied in memory by a rule a test could read.
- **Resource, lines 576 to 629** (breaking circular references on save): the engine's saver drops a reference that
  closes a cycle. A document here refers to nothing but itself.

## Run

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3969-oracle/placeholder-and-resource.test.mjs    # deep-logic
```

It drives the debug `deep-logic` the #3969 suite drives (from `DEEP_BIN_DIR`, else this checkout's `target/debug`,
built first with `cargo build --locked --bin deep-logic`) through that suite's helpers, fixtures and walker, and
bakes the row twice, once a test, 600 steps each. Nothing here depends on time or load. `lane.json` runs the folder
alone, for the binary.

## Criterion to tests

| ID | Test | What it asserts |
|---|---|---|
| `#3969.896dc71a` | "… test_instance_placeholder.cpp lines 105 to 132: an instance made from a placeholder is the packed scene under the placeholder's name, and none stands before it is made" | `[2,0]` is in no `active` of steps 0 to 149; at step 150 it has an entry whose `cell` is `[2,0]` and whose `doc` and `bytes` are the packed scene's. Fails: a cell active before its step, a cell that enters late or never, a document never read |
| `#3969.896dc71a` | "… test_resource.cpp lines 532 to 574: a resource saved to the disk loads back with its name, its metadata, its string and its child resource" | At step 450 `[3,0]`'s entry has the saved bytes' SHA-256 and size, and those bytes hold upstream's four values. Fails: a document never read, or read as other bytes |

`BASE-FAILURE.txt` is the run at the base.
