# Acceptance tests for #579, criterion 3: entries read after a restart, as a clean rebuild makes them

Written first and blind, from issue #579's body (Scope, Fields, criterion 3), the design sections it links
(`docs/canvas-primitives.md`: Carried state: the cache manifest; Carried state; Content key; `docs/technical-design.md`:
Evidence), AGENTS.md, GLOSSARY.md and base commit `4da331e4b` (`claude/i579-disk-budget`), which declares the manifest
(`crates/deep-canvas/src/registry/carried.rs`), the physics module's `physics.bake` entry
(`crates/deep-canvas-physics/src/module.rs`) and the physics store's budget and floor
(`crates/deep-physics-rapier/src/runner/cache.rs`), and no implementation of this criterion. Read at the base for the
surfaces extended: `tests/acceptance/579/` (`useShows`, `TIMEOUT`), `579-budget/` (its form, `twins.json`), `138/`
(`run`, `scenario`, `report`, `moduleOf`, `useEvidence`, the kit's report), `211/README.md` (a logic item's `pages`),
`crates/deep-show/src/kit/mod.rs` (the kit's parts and `run_part`), `kit/carried.rs`, `kit/manifest.rs` and
`crates/deep-show/Cargo.toml`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

| Criterion | ID | File |
|---|---|---|
| 3: "The canvas conformance kit restarts the app between 20 seeded patch sequences on a fixture with a bake and a logic item's world pages, and every entry read after the restart equals a clean rebuild byte for byte; a planted entry written by a build whose source digest differs, and one cut short by 1 byte, are each removed and rebuilt, naming the entry; a reader that trusts the key alone reads the planted entry and fails this test" | `#579.66ac4e73` | `restart.test.ts` |

The ID is `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white
space collapsed. Each `describe` and `it` title starts with it.

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/579-restart --no-file-parallelism
npx tsc -p tests/acceptance/579-restart/tsconfig.json
```

`lane.json` runs the suite alone. `restart.test.ts` builds `deep-show` in its `beforeAll` through `../579/helpers.ts`'s
`useShows`: `cargo build --locked -p deep-show --bin deep-show --features full`, then `--features test-cache-trusts-key`
(the default set plus the feature), with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, honoring
`CARGO_TARGET_DIR`, and copies each binary into a temporary folder. Each test runs one `kit` call in `deep-show run` over
its own temporary evidence folder, whose `cache/` is the kit's store; folders are deleted after each test. No process is
started by the test but `cargo` and `deep-show`, each waited for; the kit's restarts are its own processes. Nothing is
timed.

## The surface under test

The issue and the design name the kit's restart between seeded patch sequences, the read rule (key, the build its
environment fingerprint names, the sha256 of the bytes), the planted entries and their removal naming the entry, but no
part, call field, fixture, kind for world pages or reply field. **Every name below that the issue or the design doesn't
give is this job's invention**, the smallest this criterion needs; the implementer builds exactly these.

### The `kit` call

`{"call": "kit", "modules": ["physics", "logic"], "parts": ["restart"], "fixtures": ["restart.bake_and_pages"],
"seed": 579003, "sequences": 20, "store": "<evidence>/cache"}`:

- **`restart`**: a new kit part, run for each of `physics` and `logic` on the fixture.
- **`restart.bake_and_pages`**: a kit fixture, one document holding a physics lab with a bake and a logic item with
  `pages` (#211), whose entries are kept on disk.
- **`fixtures`**: the kit runs only the fixtures named (here one).
- **`sequences`** (#138's field) is the number of seeded patch sequences the part runs; **`store`** is the folder the
  app keeps its disk entries in for the kit's run, in place of its own.
- **`logic.pages`**: the logic module's manifest entry for a logic item's world pages, `store: "pages"`. The physics
  module's is the base's `physics.bake`.

### What the part does, and its cases

For each of 20 sequences, drawn from `seed`: one process of the same `deep-show` binary applies the sequence's patches
to the fixture, evaluating and writing its entries to `store`, and exits; a new process (the restart) opens `store`,
reads every entry the fixture's current revision names through the module's own reader, and the kit compares each read
with a clean rebuild made with no store. Then the two planted cases: the kit writes one entry of the module's kind,
under a key the fixture reads, in place of the one there, and restarts:

- `planted:other_build`: bytes and a fingerprint written by a build whose source digest differs from this build's;
- `planted:short`: the clean entry's bytes cut short by 1 byte, under the record (key, fingerprint, sha256) of the
  whole.

Each case of the part, beside #138's `case` and `verdict`:

| Field | Meaning |
|---|---|
| `writer_pid`, `reader_pid` | the process that wrote the entries and the one that read them after the restart |
| `patches` (sequence cases) | how many patches the sequence applied |
| `reads` | `[{entry, kind, key, sha256, bytes, clean_sha256, clean_bytes}]`: each entry read after the restart (`entry` is `<kind>:<key>`), the sha256 and length of the bytes the reader returned, and those of a clean rebuild |
| `planted` (planted cases) | `{entry, kind, key, path, how, bytes, source_digest}`: the entry planted, its file relative to `store`, `other_build` or `short`, its length, and the source digest its fingerprint names |
| `source_digest` | this build's source digest |
| `removed`, `rebuilt` | `[{entry, …}]`: the entries the reader removed after the restart, and those rebuilt |

### The judge

`helpers.ts`'s `restartFailures` reads the report and lists, for each module: a `restart` part missing or not PASS; a
count of sequence cases other than 20; a sequence case read by its writer, with no patch, or with no read of the
module's kind; any read whose sha256 or length differs from the clean rebuild's; and for each planted case, a plant of
another kind, an `other_build` plant under this build's source digest, a `short` plant not 1 byte short, the planted
entry not read, not in `removed` or `rebuilt`, read as other than the clean rebuild, or its file in `store` not holding
the clean rebuild's bytes (hashed by the test) after the kit. The clean build passes with none.

### Planted wrong program (Cargo feature of `deep-show`)

| Feature | Criterion | Wrong program |
|---|---|---|
| `test-cache-trusts-key` | 3 | After a restart the physics store's and the logic page store's readers read an entry whose key matches, never checking the build its fingerprint names or the sha256 of its bytes (reaching `deep-physics-rapier` and `deep-logic` through features of their own as the implementer needs). |

`twins.json` lists it by its criterion. The second test passes only when the judge, on this build, names each planted
case's entry as read without its removal.

## What each test expects to fail at the base

At the base there's no `test-cache-trusts-key`, so the second build fails (`deep-show builds with --features …`). On
the clean build the kit has no `restart` part, fixture or `store`, so its report holds no `restart` part for `physics`
or `logic` (or the call is refused), failing the first test. A reader that checks nothing reads the planted entries
and fails; one that removes every entry after a restart still has to read each as the clean rebuild makes it; the twin
guards against a judge that never sees a planted entry read.
