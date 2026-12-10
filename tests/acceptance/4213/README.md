# Acceptance tests for #4213: a presented revision rasterizes only the writer layers that changed

Written first, blind, from issue #4213 (its body, Scope, four acceptance criteria and Proof), the design sections it links
(`docs/canvas-primitives.md`: Invalidation and damage, Admission and latch), `docs/technical-design.md` (Dogfooding),
`AGENTS.md` (Proof) and the base commit `f982cff48a` (`origin/main`). No implementation of #4213 was seen. The implementing
agent doesn't edit these files; a dispute goes to a blind redraft of this job.

Criterion IDs (`scripts/proof-change.mjs`, `criterionId`): AC1 `#4213.c4b95b56`, AC2 `#4213.9ab319bb`, AC3 `#4213.656806e0`,
AC4 `#4213.d0019d8a`. Every test's name starts with its criterion's tag.

## The surface

The canvas core is `deep-show canvas`, driven as the hub drives it: one JSON line in (`{"world": …}` or `{"call": …}`), one
answer line out, `{ok, reply, presented, held}`. The core, its world, its documents and its panel set-up are #4215's suite's
(`../4215/core.mjs`: `openSide`, `world`, `show`, `figure`, `panelOfMany`); the binary is `DEEP_BIN_DIR`'s or this checkout's
`target/debug/deep-show` (`../3262/side.mjs`, `showBinary`). Each document is #4215's six-item board, its own in size.
`panel.mjs` holds this suite's own helpers.

## Counting rasterizations (AC1, AC4)

The core has no count of rasterizations, and none is invented here. A writer layer's picture is PNG-encoded and kept in the
evidence store by its hash, written only when its file is missing (`evidence::put`), so a picture rasterized and encoded is
a PNG file in the store. `panel.mjs`'s `picturesIn` lists the store's PNG files (by their first eight bytes).

- AC1 sets up 64 documents on the main panel (each shown while its panel is hidden, then the world moves them all onto
  `main`, as #4215's AC2 does), presents one whole revision of document 2 so every writer layer has had its picture once,
  takes every PNG out of the store, then sends a whole revision of document 1 and counts the PNG files in the store. A
  writer layer whose picture is looked up writes nothing; one rasterized and encoded writes its file again. On the merge
  base it reads 64; the criterion is 1.
- AC4 shows four documents, puts a look in the store (#1719's `ownLook` with its ink and brick swapped), and sends a whole
  revision of document 1 that names it (`look: {asset}`, `assets`). The look is the hub's from then on, so every writer
  layer's picture changes: the test asserts the revision presents every writer layer, none with the picture it had before,
  and that each listed picture is a PNG the revision wrote, four in all.

## The timed reading (AC2)

`ac2-service.test.ts` is the lane's timed file. For 1 and then 256 documents on the panel it sets up the panel as AC1 does,
presents one untimed whole revision of document 1, then times five more (each a different revision), as the time from the
line sent to its answer line, and compares the medians (at most 1.5 times). Each reading is printed with the 1-, 5- and
15-minute load.

## Comparing with the merge base (AC3)

`pictures.mjs` plays each scenario on a `deep-show canvas` of its own: #806's suite's scenarios (#393's and #384's as #806
plays them, and #806's two sessions on one panel: `../3262/scenarios.ts`, `TRANSCRIPTS`, those named from #393, #384 and
#806) and #3222's 16-session script (`../3262/script.mjs`, `playScript(16)`). For every answer that carries `presented` it
keeps the call's number, the document, the revision and each writer layer listed (`doc` and `layer`) with its `picture`.
`fixtures/base-pictures.json` holds what the merge base presented (layer keys and hashes in two tables, each presented
revision's writer layers as index pairs), recorded by `record-base.mjs` on a build of the base commit, whose hash it names.

What the base presents there (`fixtures/base-pictures.json`, 66 presented revisions over 14 scenarios): a show that asks
for pixels is answered by the `screen` call's own reply, with no `presented`, and a patch of the script's 2D boards is
answered with none either, so the script's 48 presented revisions are its 3D documents' whole revisions, each listing every
writer layer on the panel (1,416 in all, the 2D boards' with no picture). Two writer layers' pictures change within a
scenario: #393 AC7's (three pictures) and #806's two sessions' (two).

The test asserts each scenario presents the same revisions (call, document, revision) as the base did, and that every
writer layer a presented revision lists has the picture the base's presented revision gave that writer layer. A presented
revision may list fewer writer layers than the base's; each it lists is compared. A difference is reported naming the
scenario, the call, the document and revision, and the writer layer (document, layer ID and name).

Re-record only on the merge base, never on a change: `DEEP_BIN_DIR=<base build> node tests/acceptance/4213/record-base.mjs`
from the checkout's root (it loads the scenarios through vite, as vitest does, since the scenarios it imports are TypeScript).

## Planted programs

`twins.json`: AC3 to `core-keeps-a-layer-picture`, a core whose answer gives every writer layer the first picture it ever
presented for it (`canvas_side.rs`, `answer`), so a writer layer whose document changed keeps a stale picture. AC4 to
`core-keeps-pictures-across-a-look`, a core whose answer gives every writer layer of a document other than the one
presented the picture it last had, as a cache that leaves out the look would. AC1 and AC2 fail on the merge base itself.
Neither twin was built or run by this job: its two builds of them got no build grant in 30 minutes each (INCONCLUSIVE).

## Run them

```sh
DEEP_BIN_DIR=<a deep-show build> node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/4213 --testTimeout=600000
```

Each test makes its folders under `/tmp/dh4215-*` (#4215's `scratch`) and stops only the processes it started, by PID.
`BASE-FAILURE.txt` is the run on the merge base.
