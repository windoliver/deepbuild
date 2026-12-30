# Acceptance tests for #579, criteria 8 and 9: empty and missing cells, and frames that mix only on equal topology

Written first and blind, from issue #579's body (Scope, Fields, criteria 8 and 9), the design sections it links
(`docs/canvas-primitives.md`: Carried state: the cache manifest, with its frame table; Carried state; Content key),
AGENTS.md, GLOSSARY.md and base commit `2cb4194a4` (`claude/i579-sequence`). Read at the base for the surfaces reused:
`tests/acceptance/579-sequence/` (its `seq_job` and `seq_read` calls, the `test-seq` feature, `restart`, the reply
shapes), `579-restart/`, `579/helpers.ts` (`useShows`, `TIMEOUT`), `138/helpers.ts` (`run`, `scenario`,
`useEvidence`, the JSON readers), `1832/` (twins), `crates/deep-show/src/kit/seq.rs` and `Cargo.toml` (the base's
`test-seq` job: an `empty` cell's part is left out of a played frame's `parts`), and main's `mesh.sequence@1` reader
(`crates/deep-canvas-scene3d/src/fixtures.rs` `sequence`, `cycle.rs`), which mixes two frames on equal index buffers
but has no frame table, no `empty` cell and no topology hash. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| Criterion | ID | File |
|---|---|---|
| 8: "A 60-frame sequence whose frame 20 is `empty` reads no geometry at frame 20 and its own geometry at frames 19 and 21, the same in 100 seeded seek orders as played straight. Its twin with frame 20's cell missing is removed and rebuilt, naming frame 20. A planted reader that takes a missing cell for `empty` plays the twin and fails, and one that takes `empty` for missing removes the clean sequence and fails" | `#579.a24d2703` | `empty-cell.test.ts` |
| 9: "A two-frame sequence of per-frame meshes holds a square of side 1 m as 4 vertices and 2 triangles in both frames, the second with its vertices listed one place round and its indices changed to match, so the counts are equal and the topology hashes differ. Halfway between the frames a reader shows the first frame's square unchanged. A planted reader that mixes on equal counts shows a square of side 0.707 m turned 45° and fails, naming both frames" | `#579.70aaba26` | `topology.test.ts` |

The IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of the criterion's text, trimmed,
white space collapsed (the same method gives criterion 6's `a1701d97`). Each `describe` and `it` title starts with one.

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/579-frames --no-file-parallelism
npx tsc -p tests/acceptance/579-frames/tsconfig.json
```

`lane.json` runs the suite alone. Each file builds `deep-show` in its `beforeAll` through `../579/helpers.ts`'s
`useShows`: `--features test-seq`, then `test-seq,<twin feature>` for each twin, copying each binary into a temporary
folder. Each test has its own temporary evidence folder with its stores inside. A restart is a new `deep-show run`
process over the same store. Nothing is timed.

## The surface under test

This suite extends `579-sequence`'s invented surface. **Every name below that neither the issue, the design nor
`579-sequence/README.md` gives is this job's invention**, the smallest these criteria need.

### Reused from 579-sequence

`test-seq`, the job `test.seq.simulate`, `store`, `seq_job` and its reply (`{outcome, entry, key, table: {…, interpolate,
cells, topology}, paths}`), and `seq_read {store, key, runner}` with its reply `{verdict, found, removed, rebuilt,
frames: [{frame, parts}], ask}`.

### Invented here

- **`seq_job`'s `empty_frames: [frame]`** (job `test.seq.simulate`): a job input; the job writes no geometry at those
  frames, so their cells read `empty` and no part file is written for them. Part of the job's key.
- **`seq_job`'s `missing_cells: [frame]`** (job `test.seq.simulate`): a writer fault, not a job input, so the key is
  the clean job's: the writer commits the entry with those frames' cells holding neither a hash nor `empty` (the part
  left out of the row). A rebuild runs the job without it and writes the clean table.
- **`seq_read`'s `at: [frame]`**: the reader plays the frames listed, in that order, each reached by a seek; without it
  every frame in order (played straight). In the reply's `frames`, in play order, an `empty` cell's part is left out of
  that frame's `parts`: no geometry.
- **The job `test.seq.meshes`**, in `seq_job` with `meshes: [{positions: [[x, y, z]] (m), indices: [u32]}]`, `frames`
  their count, `frame_rate`, `parts: ["mesh"]` and `interpolate`: writes each mesh as its frame's `mesh` part, and its
  table's `topology[frame]` as the sha256 of that frame's index buffer.
- **`{"call": "seq_show", "store", "key", "runner", "t": [num, den]}`**: the geometry a reader shows `t` seconds after
  the table's start. Reply: `{verdict, mesh: {positions, indices} | null}`.

### The judges

Criterion 8: the clean sequence (60 frames at `[24, 1]`, part `mesh`, seed 579008, `empty_frames: [20]`) has `empty`
at frame 20 and a sha256 in every other cell; after a restart one read played straight and 100 reads in seeded seek
orders (Fisher-Yates over a mulberry32 stream seeded 579008 + n) all PASS with nothing removed or rebuilt; played
straight, frame 20 has no geometry and frames 19 and 21 their own cells; each seek order plays its frames in the order
asked, each as played straight. The twin (the same job with `missing_cells: [20]`) has no frame 20 cell; after a
restart its read removes exactly `{entry, part: "mesh", frame: 20}`, rebuilds the entry, reads PASS, and plays frame 20
with no geometry and 19 and 21 as the clean sequence's cells.

Criterion 9: frame 0 is the square `(-0.5, -0.5, 0), (0.5, -0.5, 0), (0.5, 0.5, 0), (-0.5, 0.5, 0)` with indices
`0 1 2 0 2 3`; frame 1 lists the same vertices one place round (frame 0's vertex i+1 first) with indices
`3 0 1 3 1 2`. Written at `[1, 1]` with `interpolate: linear`, the table has two frames, two different sha256
topology hashes; `seq_show` at `t = [1, 2]` reads PASS and shows frame 0's positions and indices unchanged. A reader that
mixes vertex by vertex shows the edge midpoints, a square of side 0.707 m turned 45°, and the judge's failure names
frames 0 and 1 with that side and turn.

### Planted wrong programs (Cargo features of `deep-show`, each built with `test-seq`)

| Feature | Criterion | Wrong program |
|---|---|---|
| `test-seq-missing-as-empty` | 8 | The sequence reader takes a cell with neither a hash nor `empty` for `empty`, plays it as no geometry, and doesn't remove the entry. |
| `test-seq-empty-as-missing` | 8 | The sequence reader takes an `empty` cell for missing, and removes and rebuilds the entry, naming that frame. |
| `test-seq-mixes-on-counts` | 9 | Under `interpolate: linear` the reader mixes two frames vertex by vertex when their vertex and index counts are equal, never comparing topology hashes. |

`twins.json` lists each by its criterion. Each twin's test passes only when the judge, on that build, fails naming
frame 20 (criterion 8: the twin not removed, or the clean sequence removed at frame 20), or names frames 0 and 1 with a
square of side 0.707 m turned 45° (criterion 9).

## What each test expects to fail at the base

At the base no feature `test-seq-missing-as-empty`, `test-seq-empty-as-missing` or `test-seq-mixes-on-counts` exists,
and `test-seq`'s job neither takes `empty_frames`, `missing_cells` or `meshes` nor has the job `test.seq.meshes` or the
call `seq_show`, so every test fails there.
