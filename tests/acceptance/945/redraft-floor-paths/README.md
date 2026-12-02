# `cross-machine.test.ts`, blind redraft: the piece carries the floor's paths

Redrafted blind by the job that wrote `../`, from issue #945 (its body and comments), the design sections it links,
`docs/canvas-primitives.md`'s "Logic: library interfaces" (lanes@1) and Path `path@1` (its fields), the base commit
`e98333d0d`, the first draft (`../README.md`, `../helpers.ts`, `../judges.ts`, `../cross-machine.test.ts`,
`../lane.json`, `../tsconfig.json`) and the one dispute below. No implementation of #945 was read, and no other
worktree, branch or pull request. `cross-machine.test.ts` here runs in place of `../cross-machine.test.ts`; making the
swap (removing the first draft's file from the run) is the implementer's.

## Why the redraft

The dispute: the first draft records each ladder example's golden with deep-logic's `golden` call on `pieceOf(example)`
(`../helpers.ts`), which builds the piece's `items` from the document's logic@1 items alone. A lanes@1 example's lane
graph is built at check from the floor's paths (canvas primitives, Logic: library interfaces: "a directed lane graph
is built at check from the floor's paths"), its logic item's `lanes.graph.paths` naming path@1 items of the piece, and
the logic module refuses a piece without them:

```
{"ok":false,"code":"logic_refused","item":"game","refusals":[{"rule":"lanes","what":"lanes.graph names p, which is no path@1 item of the piece","path":"p"}]}
```

Criterion 4 needs a lanes@1 example (every export of every first-party library interface is used by an example), so
the first draft fails on a right program at its first such example, before its own assertion. The base agrees:
`crates/deep-logic/src/lanes.rs` reads each name of `lanes.graph.paths` as a piece item `{kind: "path@1", params:
{verbs, pts}}`, verbs `M` then `L`s and pts x, y interleaved, and refuses it otherwise with the text above.

## What changed from the first draft

Only the piece. The test's title, its criterion text, its BLOCKED rules (off the reference Mac, no container runtime,
no pinned image, a BLOCKED lane record, each with the one ask naming `#1090`), its calls and every assertion are the
first draft's, line for line; everything but the piece builder is imported from `../helpers.ts` and `../judges.ts`.

`pieceWithFloorPathsOf(example)` (`helpers.ts` here) is `../helpers.ts`'s `pieceOf(example)` with, beside its logic
items, each path@1 item of the document that any logic item's `params.lanes.graph.paths` names, as `{kind: "path@1",
params: {verbs, pts}}`. A path the document writes with `verbs` and `pts` is carried with those two fields as written;
one it writes only as `d` (Path `path@1`: "import only, converted at check") is converted: each `M` or `L` command's
number pairs become one verb each, an `M`'s second and later pairs `L`s as SVG reads them, and pts the pairs in order. A
`d` with any other command, or an odd or empty list of numbers, fails the test naming the example and the path. A name
that is no path@1 item of the document is left out, so the logic module's own refusal reaches the first assertion. The
same piece goes to the `golden` call and to the lane's `golden_verify`, as in the first draft. An example without
lanes@1 gets exactly the first draft's piece.

## Run it

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/945/tsconfig.json
node node_modules/vitest/vitest.mjs run --root tests/acceptance/945 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 redraft-floor-paths/cross-machine.test.ts
```

with the environment and throttle `../README.md` gives ("Run them"). `../tsconfig.json` includes this folder, so it
has no tsconfig of its own. `lane.json` runs it alone, as `../lane.json` runs the first draft, with the file slow.
It type-checks at the base; it was not run: it needs the implementation and the #1983 container lane, which the first
draft's README says takes over 30 minutes to build `deep-logic` for linux/amd64.
