# Blind redraft for #5225 of #4215 AC1's precondition and AC4's picture counts

Written blind: this job saw only issues #4215 and #5225, the design sections they link (`scripts/design-section.mjs
--issue 4215` and `--issue 5225`, `docs/technical-design.md` Dogfooding), `AGENTS.md` (Proof) and the original suite
`tests/acceptance/4215/` at the base commit `b93f8a96fe` (origin/main, "Merge pull request #5260"). It never saw an
implementation of #5225; none was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof). The
original folder is unchanged; this one imports its `core.mjs`.

Criteria kept: AC1 `#4215.cde4b4d2`, "The core's answer to a render-back and to a `deep_query` carries no `presented`,
and neither rasterizes a writer layer's picture, counted by the test", and AC4 `#4215.9d6dc037`, "A whole revision and a
patch still answer with `presented`, and the hub records each as before".

## Why a redraft

#5225's first criterion: "With 256 documents on the panel, a whole revision of one of them answers with a reply at most
twice the size of its reply with one". Its Scope: a presented revision's reply names the writer layers whose picture or
items changed, and what the app needs to keep drawing the others. 256 picture hashes alone are about 16 KB, so a core
that meets #5225 can't name a picture for every document on the panel in one answer. Three places in #4215's suite read
one answer of the core and expect exactly that:

- AC1's `panel()` precondition in `ac1-presented.test.ts`: BLOCKED unless the last whole revision's `presented.layers`
  holds one picture per document on the panel.
- AC4's first test in `ac4-revision.test.ts`: "with a picture of each writer layer on the panel", after the whole
  revision and again after the patch, each counted over that one answer's `presented.layers`.

A core that meets #5225 makes AC1 BLOCKED and fails AC4's first test, whatever it does with a render-back.

## What changed

The pictures are counted over the layer list held from the panel's presented revisions, not over one answer: every
answer that carries `presented` is held, in order, and each writer layer it lists (by its document and layer) takes the
place of that layer's earlier entry (`held.mjs`, `layerList`). That is what the hub keeps for the app from the same
answers (`packages/hub/src/hub-canvas.ts` keeps each document's newest presented revision and hands those to an app as it
connects), read the way #5225 says the reply must still let it be read: a layer whose picture didn't change keeps the
picture it was last presented with. With every layer in every answer, as at the base, the held list equals the last
answer's list, so the count is the original's.

- AC1's precondition: the held list has one picture for each of the 4 documents on the panel, else BLOCKED. Those are the
  pictures removed from the evidence store before the render-back or the `deep_query` and counted after it.
- AC4's two counts: after the whole revision of document 3, and after the patch of document 1 is held too, the held list
  has a picture for each of the 3 documents on the panel, 3 pictures.

## What was kept

Everything else, as the original holds it: the surface (`deep-show canvas`, one JSON line in and one answer out, through
`core.mjs`'s `openSide`), the panel (each document shown whole, `figure(n)`, all on the main panel), the scratch evidence
store, the render-back's own snapshot hashes left out of AC1's count; AC1's assertions (the render-back of revision 1
and the `deep_query` are answered, the query answers rows, neither answer carries `presented`, and no removed picture is
written again); AC4's assertions (the whole revision's answer presents document 3 at its revision, the patch is applied
and its answer presents document 1 at the revision it made, naming the patch). AC4's second test, through the hub with
#806's helpers, isn't redrafted and stays in `../4215/ac4-revision.test.ts`. Test names start with the original's
criterion tags (`../4215/core.mjs`, `AC`).

## Approval

The owner approved this blind redraft on 2026-12-10, in the coordinator's session ("Blind redraft (Recommended)"), for
exactly AC1's `panel()` precondition and AC4's two picture counts in the first test of `ac4-revision.test.ts`, and nothing
else.

## Planted program

`twins.json`: AC1 and AC4 to `twins/core-presents-no-layers`, a core whose presented revisions list no writer layer
(`crates/deep-show/src/hub/presented.rs`, the line that sets `presented["layers"]` keeps none of them). AC4's first test
fails on it at the first count (0 pictures, not 3); AC1's tests stop BLOCKED at the precondition, never pass. A twin that
holds only the core's last answer, as the brief offered, doesn't fit here: the list is held by the test from the core's
answers, so no program the proof lane plants reaches it. AC1's assertions keep their wrong program in the merge base of
#4215, which rasterizes every picture again; at this base the core no longer does.

## Files

| File | What it is |
|---|---|
| `ac1-presented.test.ts` | AC1's two tests, the precondition over the held layer list |
| `ac4-revision.test.ts` | AC4's first test, both counts over the held layer list |
| `held.mjs` | `layerList` (holds each presented answer's layers, counts pictures and the documents pictured), `panelHeld` (sets the world and shows each document whole, holding every answer), `everyDocument` |
| `twins.json`, `twins/core-presents-no-layers/` | the planted core |
| `lane.json` | the folder runs alone; no timed file |
| `BASE-RUN.txt` | the run at the base |

## How to run

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/4215-redraft-5225
```

`deep-show` is DEEP_BIN_DIR's, else this checkout's `target/debug/deep-show`, built by `../3262/side.mjs`'s `showBinary`
when missing. Folders are `/tmp/dh4215-*`, removed after; each process is stopped by its PID.

## Criteria to tests

| Criterion | Test | What it counts | What fails it |
|---|---|---|---|
| AC1 `#4215.cde4b4d2` | `ac1-presented`, render-back | pictures in the held list (precondition, 4), then those written again by the render-back (0) | #4215's merge base; `core-presents-no-layers` (BLOCKED) |
| AC1 `#4215.cde4b4d2` | `ac1-presented`, deep_query | the same, by the `deep_query` | the same |
| AC4 `#4215.9d6dc037` | `ac4-revision`, first test | pictures and documents pictured in the held list, after the whole revision and after the patch (3 and 3) | `core-presents-no-layers` |

A failed criterion is vitest's assertion error. What can't be judged is an `Error` starting `BLOCKED`, never a pass.
