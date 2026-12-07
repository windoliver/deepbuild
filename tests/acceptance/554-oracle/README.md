# Acceptance tests for #554, Oracle lane: the upstream sync-test session, run against our copies

Written first, blind, from issue #554's Oracle line ("upstream tests, pinned by commit, for 1 of 5 criteria … A linked
test counts only when run against our output (#136). Without a runner the lane is BLOCKED with one unblock ask"), its
Oracle page `doneright/oracles/issues/554.md` on branch `doneright` of `DeepBuildAI/deepbuild`, the upstream file that
page pins (its vendor copy), and the #554 suite's surface (`../554/README.md`, written by the same job) at the base
`8499761b0`. No implementation of #554 was seen, and no other worktree, branch or pull request was read. #136's rule
applies: each case is our document and our `match` call, and asserts on what our copies report. The runner is the test
relay behind `match`, so the lane isn't BLOCKED for want of one. The implementing agent doesn't edit these files.

The page links an upstream test to criterion 4 alone; criteria 1, 2, 3 and 5 stay with `tests/acceptance/554/`.

## Source

| Criterion | Upstream, pinned | File and tests | Use | What it checks | Here |
|---|---|---|---|---|---|
| 4 `#554.144b88ca` | the upstream rollback library, `d8e2cf1e16abe5c761ee6b01bab2888084c5e74c` | `tests/test_synctest_session.rs`: `test_advance_frame_with_rollbacks`, `test_state_is_deterministic`, `test_advance_frames_with_random_checksums` | port | with a check distance of 2 every frame loads an earlier saved state and resimulates; a deterministic game passes and two sessions agree; a game whose state doesn't survive a load fails with a mismatched checksum | `synctest.test.ts` |

No upstream code is copied or run; the cases are re-expressed as our document and calls, so no notice is carried.

## Re-expressed

On the #554 suite's paged walk (`../554/fixtures.ts`: #211's walker over a 32 × 32 torus of world pages, 8 slots, in a
two-player match at 60 Hz, window 8, a hash every step), with no input delay.

- **Rollbacks every frame** (first test). Upstream: both players give input i at frame i, a check distance of 2, 200
  frames. Ours: each player's `steer` at 0.25 × ((i + player) mod 4) at every step i, every message held back exactly 2
  steps, 200 steps, so every message brings a late entry and each copy rolls back over the page map about every step.
  **Expected**: net.rollback passes; each copy rolls back at least 180 times; its hashes equal the on-time run's at every
  confirmed step, and a second run's.
- **A game whose state doesn't survive a load** (second test). Upstream's random checksums fail with a mismatched
  checksum. Ours: the #554 suite's planted `net_keeps_replaced_map_entry`, a rollback that keeps a replaced step's
  page-map entry. **Expected**: net.rollback fails, a failure naming the first step its copies part from the on-time
  run and the page.

## Left out, and why

The rest of the file (session builders, sparse saving, single-player sessions, check distance 1, delayed input): the
page links only the cases above; the page map itself has no upstream test, as the page says.

## Run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci && npm run build --workspaces      # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/554-oracle synctest.test.ts --testTimeout=600000 --hookTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/554-oracle/tsconfig.json   # type check
rm -rf tests/acceptance/554-oracle/node_modules                                      # vitest's cache after a --root run
```

It builds `deep-show` (`full`) and the #544 assembler and plays five matches in process. `lane.json` runs it alone,
slow. Its run at the base is in `../554/BASE-FAILURE.txt`.
