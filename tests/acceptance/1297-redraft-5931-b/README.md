# #1297 AC3: every moved hash of #422, #424 and #425 is reported, and #425's taste record is left to its owner

Blind redraft of one criterion of #1297, for #5931, written at the base commit `6926c9064c`. #1297's fix is already on
that base, so these tests pass there; their twins and the planted changes below prove them. The issue's other two
criteria are held elsewhere. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
another blind redraft.

> Any golden, taste or pixel hash that moves in #422, #424 or #425 is reported. #425's `TASTE.json` is left for its owner to re-record.

`#1297.a04bad6a` is the first 8 hex digits of SHA-256 of that text, trimmed, white space collapsed.

## What was read

- Issue #1297, its title and body only, and this job's brief.
- `AGENTS.md`, and `tests/acceptance/1832/README.md` (The line form).
- The report under test, `docs/evidence/1297/moved-hashes.json`, and the two `media.json` files under
  `docs/evidence/1297/` and `docs/evidence/424/`.
- The owning suites' files that draw and hold the pictures: `tests/acceptance/422/` (`helpers.ts`, `castle.test.ts`,
  `taste.test.ts`, `TASTE.json`), `tests/acceptance/424/` (`helpers.ts`, `taste.test.ts`), `tests/acceptance/425/`
  (`helpers.ts`, `TASTE.json`, `redraft/`) and `tests/goldens/422/`.
- The records those issues held when #1297's fix was written, with `git show`: first at the fix's own commit, which was
  never pushed, then at its parent `5f5791e2d2`, which is on main and holds the same records. Of the fix's commit, only
  the names of the files it changed were seen, not its diff or its message.
- The subjects of the commits in `git log -- tests/acceptance/425/TASTE.json`.
- To learn the surfaces: `crates/deep-gpu-layer/src/golden.rs` (the `golden` call), `cascade_lit` in
  `crates/deep-scene3d-render/src/scene3d.wgsl` (where the twin goes), `scripts/taste.mjs`, `scripts/proof-runs.mjs`,
  `scripts/bays.mjs` and the two lints. `tests/acceptance/423-redraft-5806/` was read for its form.

Nothing in `tests/acceptance/1297/` or in another `1297-redraft-` folder was read.

## How each sentence is read

**"Any golden, taste or pixel hash that moves in #422, #424 or #425 is reported."** Nineteen pictures are held by hash:
#422's four goldens and seven taste pictures, #424's four and #425's four. A hash has moved when the picture drawn now
hashes to something else than what its issue held when #1297's fix was written. It is reported when
`docs/evidence/1297/moved-hashes.json` has an entry for that picture that says what was held (`recorded`), what is drawn
(`drawn`) and that it moved (`moved`). What refutes it: a picture the report leaves out, one whose reported `drawn` isn't
the hash it draws, one whose `recorded` isn't what its issue held, or one whose `moved` says otherwise than those two.

`moved-hashes.test.ts` holds it. It draws the nineteen pictures with the owning suites' own helpers and calls, reads what
each issue held from `5f5791e2d2`, the commit on main that the fix was written on, and compares both with the report.
What was held is #422's golden digests, the hashes in #422's and #425's `TASTE.json`, and for #424, which has no
`TASTE.json`, the SHA-256 of its pictures in `docs/evidence/424/`. A failure names every picture that is wrong, with the
hashes found and the hashes reported.

**"#425's `TASTE.json` is left for its owner to re-record."** #1297's change may say that #425's pictures moved; it may
not make #425's taste call again, nor put other hashes under the call that was made. What refutes it: a change for #1297
that alters the call; an edit of the hashes or the verdict with no later call; a deleted record; or a report that gives
#425's new hashes as the ones its call held, which hides the move.

`taste-left.test.ts` holds it, with no build and no GPU:

1. The report's `recorded` for #425's four pictures are the hashes #425's call held at `5f5791e2d2`.
2. Every change to `tests/acceptance/425/TASTE.json` since then is judged: each commit up to `HEAD` against its parent,
   and the file on disk against `HEAD`. A change to the verdict, the time or the hashes fails when the commit says it is
   for #1297 (its message has a line that starts `#1297`, a line that ends `(#1297)`, or `Closes`, `Fixes`, `Resolves` or
   `Part of #1297`), and fails when the new call's `when` is no later than that of the call it replaces.
3. The same judge runs on a planted history in a temporary repository that starts from #425's record: a commit for #1297
   that makes the call again and an uncommitted edit that swaps the hashes under a call already made both fail, and the
   owner's later call between them, whose message mentions #1297, doesn't.

## When #425's owner makes the call again

Nothing here needs an edit. A call with a later `when`, in a commit that isn't for #1297, passes whatever hashes,
verdict, maker or note it holds, and so does the next one. Its hashes are not compared with the report or with the
pictures drawn now: that is #425's own taste test. `recorded` in the report stays the hash held before #1297's fix, so a
new call never changes what the report should say. Adding a field such as `maker`, or rewording `who` or `note`, isn't a
new call and passes too. The base's history holds one of each: `8dbff3bdbc` added `maker`, and `0cd7294deb` made the call
again on 16 December.

When a later change of the renderer moves one of the nineteen pictures, `moved-hashes.test.ts` fails and names it until
the report's `drawn` and `moved` are written again for that picture. That is the first sentence at work.

## Twins

`twins.json` names two, both in the line form.

| Twin | Wrong program | What fails |
|---|---|---|
| `curved-faces-lose-their-normal-push` | `cascade_lit` biases a smooth-shaded curved face toward the sun, as a flat one, so pictures move and the report still holds the old hashes | `moved-hashes.test.ts`, naming the six pictures that moved (the castle at t2, its golden and its orbit, and #425's `mesh-levels`, `band-blend` and `orbit-zoom`) |
| `report-takes-425s-new-picture-as-its-record` | the report gives the hash `mesh-levels.png` draws now as the one #425's call held | both tests, naming `mesh-levels.png` |

A wrong `TASTE.json` can't be a twin folder, since the lanes refuse a twin that replaces a file under `tests/`. The
planted history in `taste-left.test.ts` stands for it.

## What can't be held

- Pixels are bound to a machine. Off macOS, or where the `golden` call gives another fingerprint than the report's (an
  OS update is enough), `moved-hashes.test.ts` fails with a message that starts `INCONCLUSIVE:`. It never passes or
  skips there. The report is then drawn again on the new machine.
- A change for #1297 that makes a whole new call under a later time, in a commit that doesn't say it is for #1297, can't
  be told from the owner's own call by the file or its history.
- Which earlier hash moved because of #1297 and which because of a later change isn't told apart. The report gives one
  step, from what was held to what is drawn now.

## Run it

```sh
npm ci
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-gpu
scripts/lease cargo build --locked --bin deep-gpu --features test-meter
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1297-redraft-5931-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

The recorded runs used `--root` on this folder. Without it vitest loads the repository's `vitest.config.ts`, which needs
the workspace packages built first (`npm run build --workspaces`); this job didn't build them, so a run under that config
is unproven here. `moved-hashes.test.ts` draws for about 40 s once both binaries are built, and `taste-left.test.ts` takes
under a second.

`BASE-RUN.txt` is the run on the base and `TWINS-RUN.txt` the run on each twin. Both were made before the suite was
changed to read the records at `5f5791e2d2`; the base run after that change got no grant, so it is still to be made.
