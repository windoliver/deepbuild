# Blind redraft of #925's criterion 5: a swap links again and reruns exactly nav.lib@1's fixtures

Criterion `#925.e5a9d2ee`, its second sentence: "a piece that swaps `nav.astar` for another `nav.lib@1` library links
again and reruns exactly that interface's fixtures".

Written blind on main at `ef3f30b63` with the first blind suite (`../925/`, from base `d80cb4477`) on top, by a job that
saw only the issue, the design sections it links and that tree. No implementation, branch, pull request or other
worktree was read. Nothing in `../925/` is edited; this folder replaces one test there.

## What it replaces, and why

It replaces the third test of `../925/ac5-interface.test.ts`, which the implementer disputed. That test swapped in
`nav_copy@1`, nav.astar's object with one custom section appended, and asserted the merged module's sha256 differs.
#190's linker (`crates/deep-logic/src/links.rs` `merge`, through `deep_canvas_sandbox::link`) doesn't carry a library's
custom sections into the merged module, so such a copy merges into the same bytes, and the item's `hash` (the rewritten
module's) is the same too. A library whose code differs and still passes every fixture would mean rewriting
nav.astar's relocatable object or writing a second search, funnel, follow and clamp in this suite, and the planted
libraries fail a fixture, so they can't link under the claim.

## What "links again" means here

Design (Logic: linked libraries): at check the linker merges the program and the libraries it links into one module,
once per program and library set, and the receipt names the item's libraries, each with its name@version and hash;
(Logic: library interfaces) a library's interface fixtures run once per library hash and interface digest. So a swap
is seen in the receipts of two checks of the same piece, nav.astar's first, in one `deep-logic` process:

- the first names nav.astar and its hash, the second `nav_copy@1` and its own hash, and nothing else;
- the second carries a merged module and the time its link took (`linked`, `link_ns` > 0): the program was linked again
  against the new set; whether the merged bytes differ isn't asked, since the copy's code is nav.astar's;
- the second's `nav_copy@1` record lists fixture runs for exactly one interface, nav.lib@1, every one of its fixtures
  with `ran: true` and `PASS`. Run after nav.astar's in the same process, a core that keyed interface runs by anything
  but the library's hash would show them as not run.

`nav_copy@1` is a library a correct implementation can ship: its exports and code are nav.astar's, its object bytes and
hash are its own, it claims `nav.lib@1` from an installed pack with an own fixture (`../925/helpers.ts` `libPack`).
The first draft had no planted twin for this sentence; its planted library for the criterion's first sentence stays in
`../925/` unchanged.

## Surface

`../925/`'s `navlib()`, `libPack`, `piece`, `offsets`, `clampProgram`, `clampWrites`, `withCustomSection` and the strip
graph; #190's `checkCall`, `admitted` and its receipt (`libraries`, `linked`, `link_ns`); #416's `interfaceRuns`.

## Run it

```sh
npm ci                                                      # once, in a fresh worktree
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/925-redraft-ac5 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/925-redraft-ac5/tsconfig.json
```

`BASE-FAILURE.txt` holds the base run: the test fails at `navlib()`'s first assertion, since no first-party pack
declares `nav.lib@1` at the base.
