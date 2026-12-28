# #4075 redraft: media rows found by bytes, not by name

Blind redraft of the first draft's `tests/acceptance/4075/tree.test.mjs` tests for criterion `#4075.5983a305`, on the owner's Dec 7 ruling: a merge-base media file counts as listed when some row of its folder's `media.json` has its SHA-256 and byte count and the row's commit holds those bytes at `docs/evidence/<n>/<row name>`, whatever that name is. Written from the issue, the design and base `218b175a7f` with the first draft; no implementation seen. Nothing is imported from the first draft.

Run: `node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4075-redraft-rows/tree.test.mjs`

## Criterion → test → file

Criterion `#4075.5983a305`: after the change `docs/evidence` is under 110 MB in main's tree, and every media file its merge base held there that the keep list doesn't name has a row whose commit holds the same bytes.

| Test | Reads | Fails on the wrong program when |
|---|---|---|
| `#4075.5983a305 docs/evidence in the change's tree is under 110 MB` (`tree.test.mjs`) | sizes of the files `git ls-files` tracks under `docs/evidence`, summed | the media stays in the tree: the sum is 110 MB or more (base: 583 MB) |
| `#4075.5983a305 every media file the merge base held under docs/evidence that the keep list doesn't name has a row in its folder's media.json with its SHA-256 and bytes whose commit holds those bytes at the row's name` (`tree.test.mjs`) | the merge base's media under `docs/evidence` (`git ls-tree -r -l`), less the keep list's paths; each folder's `docs/evidence/<n>/media.json` rows | a merge-base file has no row of its byte count, none of those has its SHA-256, or no such row's commit holds its blob at `docs/evidence/<n>/<row name>` (missing commit included); names the file and why |
| `#4075.5983a305 planted twin: a row with the file's name, SHA-256 and bytes whose commit holds other bytes under that name leaves the file unlisted` (`tree.test.mjs`) | a scratch repository: merge base with `docs/evidence/7/shot.png`; a commit holding other bytes of the same size at that name | the reading trusts a row's name, hash and bytes without the commit's bytes |
| `#4075.5983a305 planted twin: a row under another name whose commit holds the file's bytes at that name lists the file` (`tree.test.mjs`) | the same scratch repository, the row named `renamed-shot.png`, its commit holding the picture there | the reading finds rows by the merge-base file's name, as the first draft did |

The two real-tree tests are the whole of the first draft's `#4075.5983a305` tests: its 110 MB test is copied unchanged in what it reads.

## Kept from the first draft

- The merge base is `git merge-base HEAD origin/main`; media is the issue's extensions.
- The keep list is the tracked or untracked `.json`/`.jsonc` file outside `tests/acceptance/` and `docs/evidence/<n>/media.json` that names a picture `brand/surfaces.json` names and names `brand/surfaces.json` itself; every `docs/evidence/...` path in it is exempt.
- A row's shape is read by value: a 40-hex string is its commit, a 64-hex string (optionally `sha256:`) its SHA-256, a string with a media extension its name, an integer its bytes. Rows are a top-level array or the first array of objects in a top-level object. A name starting `docs/evidence/` is a full path; otherwise it sits in the row's folder.

## What isn't tested

- A row's name without a media extension isn't read as a name, as in the first draft.
- A merge-base file in a subfolder (`docs/evidence/<n>/a/b.png`) is owed by folder `<n>`'s `media.json`.
- The commit's bytes are compared by blob id against the merge base's blob, not hashed again; the row's SHA-256 is compared against the merge-base blob's SHA-256.
- The first draft's other tests in `tree.test.mjs` (`#4075.97a6721a`, `#4075.60bea399`, `#4075.742dfa78`) aren't redrafted here.

## Records

- `BASE-FAILURE.txt`: one run at base `218b175a7f`.
- `TWINS-RUN.txt`: the twins on this reading, and on two wrong readings (by name, as the first draft; and without the commit check), run once each.
