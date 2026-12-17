# #1297 AC3: the moved hashes are reported, and #425's taste record is its owner's

Blind redraft of one criterion of #1297, written at the base commit `6926c9064c` (main), where #1297's fix is already
merged. So a right test passes at the base, and its proof is that it fails on its planted wrong programs. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

| ID | Criterion | Test |
|---|---|---|
| AC3 `#1297.a04bad6a` | Any golden, taste or pixel hash that moves in #422, #424 or #425 is reported. #425's `TASTE.json` is left for its owner to re-record. | `moved-hashes.test.ts` (1) |

The ID is `#1297.` plus the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed. The
issue's other two criteria are held elsewhere. One test holds both sentences: a twin may not edit a file under
`tests/`, so a test of the second sentence alone would have no twin to fail on.

## What was read

- Issue #1297, title and body. `AGENTS.md`, and the job brief.
- `docs/evidence/1297/moved-hashes.json`, the report.
- `tests/acceptance/422/`, `424/` and `425/` with its `redraft/`: the taste tests, `castle.test.ts`, the helpers and two
  READMEs; their helpers are imported read only. `tests/goldens/422/`, the `TASTE.json` files of #422 and #425 and the
  `media.json` files of the three issues.
- The history of those records, and of #425's `TASTE.json` with its commits' messages.
- `crates/deep-gpu-layer/src/golden.rs` (what a golden's digest and the fingerprint are) and `cascade_lit` in
  `crates/deep-scene3d-render/src/scene3d.wgsl` (for the twin).
- For form: `tests/acceptance/1832/README.md` (The line form), `tests/acceptance/423-redraft-5806/`,
  `scripts/proof-runs.mjs`, `proof-change.mjs`, `taste.mjs`, `twins-lint.mjs` and `alone-lint.mjs`; in
  `docs/technical-design.md`, the sentences on goldens and taste calls.
- Seen beyond the brief, in git's own output: the message and file list of `ed28a8dce`, the subject lines of the four
  commits that touched `docs/evidence/1297/`, and the list of files PR #1306's merge changed. Nothing under
  `tests/acceptance/1297/` or a `1297-redraft-` folder was opened; only file names in those lists were seen.

## Sentence 1: "Any golden, taste or pixel hash that moves in #422, #424 or #425 is reported"

**Read as.** The three issues hold 19 hashes: #422's four goldens and seven taste pictures, #424's four and #425's four.
A hash has moved when the program in this checkout draws another picture than the one the issue's record held when the
fix was written. The report, `docs/evidence/1297/moved-hashes.json`, names each moved one with the hash recorded and the
hash drawn.

**Held by.** The test builds `deep-gpu` as the owning suites do and makes the calls their own tests make
(`pictures.ts`), so each hash is this run's, not the report's. The recorded hashes are read from git at `5f5791e2d2`
(`records.ts`): a golden's `digest`, a `TASTE.json`'s `screenshots`, and for #424, which keeps no `TASTE.json`, the
SHA-256 of the pictures it committed. `5f5791e2d2` is on main and is the parent of the brief's `ed28a8dce`, which was
never pushed; the two hold the same records. The report's own `recorded` column is judged, never trusted.

**Refuted by.** A picture that draws off its record and that the report leaves out, calls unmoved, or gives other
hashes for; or a move the report names that the program doesn't draw. The report is of main as it stands, so a later
change that moves one of these pictures again fails the test until the report gives the new hash.

Pixels are bound to the machine. Off macOS, or when the `golden` call's fingerprint (`os`, `gpu`, `driver`, `wgpu`) is
not the report's, the test fails with a message that starts `INCONCLUSIVE:`. An OS update has that effect until the
report is drawn again on the new system.

## Sentence 2: "#425's `TASTE.json` is left for its owner to re-record"

**Read as.** The call the record holds is one #425's owner made. #1297's change neither writes its own call there nor
puts new hashes under a call made on other pictures. The owner may make the call again at any time.

**Held by.** `whyNotItsOwnersCall` in `records.ts` takes the record in the checkout and every version git's history
holds. The commit that first brought a call, found by its `when`, is the one that made it. The record is refused when:

- the commit that made the call is #1297's, which is when #1297 is the first issue its message names (`#1297`,
  `tests(1297)` or `tests/acceptance/1297`);
- the record holds another verdict or other pictures than that commit brought with the same `when`, so hashes were
  swapped and no call was made;
- no commit brings the call: the message starts `INCONCLUSIVE:`, as nothing says whose it is.

**Planted in the test.** A wrong `TASTE.json` can't be a twin folder, so the test runs the same function on three
planted histories laid over the real one: new hashes under the old call, and #1297's own new call, must both be refused;
the owner's new call, in a commit for #425 that also mentions #1297, must be accepted.

**Each time #425's owner makes the call again**, the test passes with no edit here: the new call has its own `when` and
a commit of #425's. Until that call is committed the test reads `INCONCLUSIVE:`. The `recorded` hashes stay those of the
fix's time, so a new call doesn't change sentence 1's answer. A change of form that keeps the call, such as #3423 adding
`maker`, passes too.

## Twins

Both are in the line form (`tests/acceptance/1832/README.md`).

| Twin | Wrong program |
|---|---|
| `wider-bias-unreported` | `cascade_lit` pushes a curved face two texels along its normal instead of one and a half: six hashes of #422 and #425 move, and nobody reports it |
| `report-leaves-a-move-out` | The report has no entry for #425's `mesh-levels.png`, which moved |

`TWINS-RUN.txt` also holds a run of the suite on a wrong `TASTE.json`, laid by hand, and the answers of
`whyNotItsOwnersCall` on wrong records committed for real.

## What can't be held

- A re-record by #1297 whose commit names another issue first, or no issue, and gives the call a new `when`, reads as
  the owner's. Git holds nothing else that says whose a commit is.
- Which change moved a hash. The report and the test compare the record of the fix's time with the program as it is, so
  moves by later changes on main are in the report too.
- Pixels on any other machine, and 19 is the count of hashes these issues held when the fix was written: a picture one
  of them adds later isn't covered.

## Run it

The file builds `deep-gpu` twice into the checkout's `target/`, so it runs alone (`lane.json`). `--root` keeps Vitest off the
root config, which needs the workspace packages built.

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu --features test-meter
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 --hookTimeout=600000 --root tests/acceptance/1297-redraft-5931
node node_modules/typescript/bin/tsc -p tests/acceptance/1297-redraft-5931/tsconfig.json
```
