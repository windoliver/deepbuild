# Acceptance tests for #214, Oracle lane: the glTF Validator's out-of-range test files, run on a mesh from logic

Written first, blind, from issue #214, its Oracle page (`doneright/oracles/issues/214.md` in DeepBuildAI/deepbuild,
branch `doneright`), the five upstream files that page pins, the #214 suite's surface
(`tests/acceptance/214/README.md`, written by the same job) and the base commit `58c845f6b`. No implementation
existed and none was read. #136's rule applies: a linked test counts only when run against our output, so the case
builds our document and asserts on the issues `deep-show` raises. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The page links upstream tests to criterion 2 of 9. Criteria 1 and 3 to 9 have none and stay with
`tests/acceptance/214/`.

## Sources

| Criterion | Upstream, pinned | Files | Use | Here |
|---|---|---|---|---|
| 2 `#214.b7fd94d3` | glTF Validator, `602c54043ba66856b2e68c40fdf2bced975cdb8a` | `test/base/data/mesh_data/index_buffer_oob.gltf`, its `.bin` and `.report.json`; `test/base/data/accessor_data/invalid_elements_float.gltf` and its `.report.json` | run on our code (the page's use) | `out-of-range.test.ts` (1 test) |

**What is taken.** From the first file: its six indices `0 1 2 1 3 5` (the `.bin`'s six bytes), its vertex count 4,
and its report's finding, `ACCESSOR_INDEX_OOB`: the element at index 5 has value 5, past the greatest vertex index,
3. From the second: its report's three findings, `ACCESSOR_INVALID_FLOAT` for elements 0, 1 and 2, which are
−Infinity, NaN and Infinity. Its `.bin` isn't in the pinned copy, so the three floats are taken from the report. The
numbers are carried in the test file, which needs no file the repository doesn't hold.

**How it is re-expressed.** `oracle` (the suite's `programs.ts`) writes a mesh of five chunks, each four vertices on
a unit square and six indices: every chunk sound through step 2; at step 3 chunk 0's indices become upstream's six,
and vertex 0's x in chunks 1, 2 and 3 becomes −Infinity, NaN and Infinity; chunk 4 stays sound. Upstream's positions
accessor has no buffer, which glTF reads as zeros; ours writes finite corners, so the index is the chunk's only
fault. `deep_show` presents the document, and `eval` at steps 2 and 3 gives the frame's issues:

- none at step 2;
- at step 3, `mesh.out_of_range` naming `probe`, chunk 0, `index` 5 and `value` 5, as upstream names the element and
  its value; one for each of chunks 1, 2 and 3 with a value that is not finite (null, or its name as text), as
  upstream reports each float; none for chunk 4.

Chunk 0 starts the arrays, so an element's place in its chunk and in its array are the same number: the lane doesn't
settle which of the two `index` is. Hiding the chunk, the step and the clamping program are ours and stay with the
#214 suite.

**License.** The pinned copy holds no license file. This job knows the glTF Validator as The Khronos Group's, under
the Apache License, Version 2.0, from the project's own statement, which it could not read here; the test file
carries that notice beside the numbers. The implementer confirms it against the oracle repository before landing.

## Run

```sh
npm ci && npm run build --workspaces   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/214-oracle out-of-range.test.ts --testTimeout=600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/214-oracle
```

`helpers.ts` re-exports the #214 suite's helpers, fixtures, judges and program writer, so both lanes ask the same
binary the same way: `deep-show` from `DEEP_BIN_DIR` or `cargo build --locked --bin deep-show`, and #544's assembler.
Nothing draws, so the lane runs on any machine. `lane.json` runs the folder alone.

## The surface under test

The #214 suite's, with nothing added: `deep_show` of a document with a `mesh.logic@1` item, and `eval`'s issues
(`mesh.out_of_range {item, chunk, index, value, step}`).

## The judge, and the runs it must fail

The test first holds the carried numbers to each other, then runs its judge on issues it makes itself: the four
that upstream's reports stand for pass; leaving the index's issue out, naming element 4, a value clamped to 3, and
an issue on chunk 4 each fail. All of that passes at the base before the binary is asked (`BASE-FAILURE.txt`).

## What the implementer adds outside this folder

Nothing beyond the #214 suite's surface.
