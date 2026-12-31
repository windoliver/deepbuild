# Acceptance tests for #579, criteria 6 and 7: a sequence entry read after a restart whole or not at all

Written first and blind, from issue #579's body (Scope, Fields, criteria 6 and 7), the design sections it links
(`docs/canvas-primitives.md`: Carried state: the cache manifest, with its frame table and sequence semantics; Carried
state; Content key; `docs/technical-design.md`: Evidence), AGENTS.md, GLOSSARY.md and base commit `6db5b2949`
(`claude/i579-restart`), which declares the manifest (`crates/deep-canvas/src/registry/carried.rs`) and no
implementation of these criteria. Read at the base for the surfaces reused: `tests/acceptance/579/helpers.ts`
(`useShows`, `TIMEOUT`), `579-restart/` (its form, `store`, the restart as a new `deep-show run`), `579-budget/`,
`138/helpers.ts` (`run`, `scenario`, `useEvidence`, the JSON readers, `REPO`), `1832/README.md` (twins) and
`crates/deep-canvas-scene3d/src/spec.rs` (`mesh.sequence@1`). The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| Criterion | ID | File |
|---|---|---|
| 6: "A test job writes a 240-frame sequence at 24 fps with two parts a frame, `mesh` and `density`. With the `density` part of frame 73 deleted and every other hash still matching, the entry is removed after a restart, naming the entry, `density` and frame 73, and no check or export that needs it passes before it is rebuilt. With the runner off it is BLOCKED with one unblock ask. A planted reader that plays frame 72's density at frame 73 differs from the clean rebuild and fails, naming the frame" | `#579.a1701d97` | `missing-part.test.ts` |
| 7: "The same job's writer is killed at each of six points in turn: before its first part, after its first part, after 240 of its 480 parts, after its last part, after its output checks, and after the commit. After each restart a reader finds no entry under the job's key for the first five and the whole entry for the sixth, never some of its parts. A planted reader that lists files plays part of the sequence after the second to fifth kills and fails, naming the first frame it read" | `#579.2bda73d6` | `kill-points.test.ts` |

The IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of the criterion's text, trimmed,
white space collapsed (the same method gives criterion 3's `66ac4e73`). Each `describe` and `it` title starts with one.

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/579-sequence --no-file-parallelism
npx tsc -p tests/acceptance/579-sequence/tsconfig.json
```

`lane.json` runs the suite alone. Each file builds `deep-show` in its `beforeAll` through `../579/helpers.ts`'s
`useShows`: `cargo build --locked -p deep-show --bin deep-show --features test-seq`, then with
`test-seq,<twin feature>` (the default set plus the features), and copies each binary into a temporary folder. Each
test has its own temporary evidence folder; its stores are folders inside it, deleted after the test. A restart is a
new `deep-show run` process over the same store. `kill-points.test.ts` starts the writer itself and SIGKILLs it by its
own PID. Nothing is timed.

## The surface under test

The issue and the design name the test job, its 240-frame, 24 fps, two-part sequence, the frame table, the publish
order, the restart read rule, the runner being off, BLOCKED with one unblock ask, and the six kill points, but no call,
module, feature, reply field or kill point name. **Every name below that the issue or the design doesn't give is this
job's invention**, the smallest these criteria need; the implementer builds exactly these.

### The test job

- **`test-seq`**: a Cargo feature of `deep-show` adding a test canvas module whose job **`test.seq.simulate`** writes a
  sequence entry kept on disk, manifest entry `{store: "evidence", rebuild: "job"}`, from a `seed`; its frames differ
  from each other (the clean rebuild's density at frames 72 and 73 differ, which the tests check). Frames are numbered
  from 0.
- **`store`**: as in `579-restart`, the folder the app keeps its disk entries in for the call, in place of its own.

### Calls (in a `deep-show run` scenario)

- **`{"call": "seq_job", "job": "test.seq.simulate", "store", "frames": 240, "frame_rate": [24, 1], "parts": ["mesh",
  "density"], "seed": 579006, "pause_at"?}`** runs the job and publishes its sequence in the design's order. Reply:
  `{outcome: "committed", entry, key, table: {start, frame_rate, frames, interpolate, parts, cells, topology}, paths:
  [{frame, part, path}]}`; `cells[frame][part]` is the part's sha256 or `empty`, and `path` is the part's file
  relative to `store`.
- **`pause_at`**: one of the kill points `before_first_part`, `after_first_part`, `after_part_240`, `after_last_part`,
  `after_output_checks`, `after_commit`. On reaching it the writer prints one line `{"paused": "<point>",
  "parts_written": n}` on stdout and waits until it is killed. The test expects 0, 1, 240, 480, 480 and 480 parts
  written, and at least one file in the store from the second point on.
- **`{"call": "seq_read", "store", "key", "runner": "on" | "off"}`**, **`{"call": "seq_check", …}`** and
  **`{"call": "seq_export", …, "out"}`**: read, check and export the sequence entry under `key`. `runner: "off"` is
  the job's runner missing. Each reply: `{verdict, found, removed: [{entry, part, frame}], rebuilt: [entry], frames:
  [{frame, parts: {part → sha256}}], ask: {id, kind, entry} | null}`; `frames` is what the call played, each part
  hashed as returned; `removed` and `rebuilt` are what that call removed and rebuilt; `ask` is the ask a BLOCKED call
  waits on.

### The judges

Criterion 6: a clean rebuild is the job written to a fresh store and read with the runner on. The test checks the
frame table (240 frames, `[24, 1]`, `mesh` and `density`, a sha256 in every cell, 480 files), deletes frame 73's
`density` file and checks every other file still hashes to its cell, then restarts with `seq_check`, `seq_export` and
`seq_read`. Runner on: the removals across the three replies are exactly `{entry, part: "density", frame: 73}`; no
check or export reads PASS before the first reply that rebuilt the entry; all three PASS; the read plays every frame
as the clean rebuild does; and frame 73's density file holds the clean rebuild's bytes. Runner off: the same removal;
all three BLOCKED, each with an `unblock` ask naming the entry and all one ask; no frame played and nothing rebuilt.

Criterion 7: for each kill point in turn, a fresh store, the writer started with `pause_at` and SIGKILLed when it
pauses, then a restart reading the clean job's key with the runner off: for the first five, no entry found and no
frame played, else a failure naming the first frame it read; after `after_commit`, the whole entry found, PASS, every
frame as the clean rebuild.

### Planted wrong programs (Cargo features of `deep-show`, each built with `test-seq`)

| Feature | Criterion | Wrong program |
|---|---|---|
| `test-seq-reads-neighbour` | 6 | After a restart the sequence reader fills a part whose file is missing from the frame before it (frame 72's density at frame 73), and doesn't remove the entry. |
| `test-seq-lists-files` | 7 | The sequence reader finds a sequence by listing the part files in `store` under the job's key, never through a committed entry, and plays whatever parts it finds. |

`twins.json` lists each by its criterion. Each twin's test passes only when the judge, on that build, names frame 73's
density (criterion 6), or after each of the second to fifth kills names the first frame read (criterion 7).

## What each test expects to fail at the base

At the base no feature `test-seq*` exists, so every build fails (`deep-show builds with --features …`) and every test
fails there. A reader that never checks its cells plays a missing part; one that removes and never rebuilds fails the
runner-on test; one that passes a check on the removed entry, or raises an ask per call, fails the runner-off test; a
writer that publishes its files before the commit, or a reader that lists them, fails criterion 7.
