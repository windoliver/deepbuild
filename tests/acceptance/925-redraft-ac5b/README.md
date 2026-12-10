# Blind redraft of #925.e5a9d2ee, its second sentence: a swap links again and reruns exactly nav.lib@1's fixtures

Written blind at base `a56345392` (main) from: issue #925's body, as saved for this job; `docs/technical-design.md`
(Linked libraries, Library interfaces); `docs/canvas-primitives.md` (Logic: linked libraries, Logic: library interfaces
and its "as built" notes, Logic: library interfaces: nav.lib@1 with its "as built (#925)" note); `AGENTS.md`;
`GLOSSARY.md`; and, in the base tree, to find the surface: `crates/deep-logic/src/main.rs`, the call list in
`crates/deep-logic/src/lib.rs` (`Logic::handle`, `check`), the receipt in `crates/deep-logic/src/piece.rs`
(`Item::checked`), `crates/deep-logic/src/fixtures.rs` lines 95 to 170 (the `fixtures` and `verify` methods: where an item's
libraries' interface fixtures are asked for, and `ran`), `packs/navlib-1.0.0/pack.json` and its `src/*.wat`,
`scripts/navlib-pack.mjs` (how `nav.astar` is compiled), and `tests/acceptance/416/interfaces/` (`helpers.ts` and
`ac04-claims-swap.test.ts`: the piece and pack shapes `check` takes, and the receipt's `interfaces` records).
`tests/acceptance/1832/README.md` and `tests/acceptance/1018-redraft-ac5b/` for the folder's form. Nothing under
`tests/acceptance/925*`, no linker or interface code (`links.rs`, `interfaces*`), and no history, branch or PR of #925.
Its helpers are written here; nothing is imported from another suite.

## What it proves

Only the second sentence of `#925.e5a9d2ee`: "a piece that swaps `nav.astar` for another `nav.lib@1` library links
again and reruns exactly that interface's fixtures". The first sentence (the planted library fails or the pack is
refused) is not drafted here.

| Test (`swap.test.ts`) | Observation |
| --- | --- |
| `#925.e5a9d2ee ... links again: the same program, the other library, a new merged module` | after the swap the item's receipt names the other library by its hash in place of `nav.astar@1.0.0`, its program is the same, and its merged module (`linked.sha256`) differs from the one before; an item beside it that still links `nav.astar` keeps its merged module |
| `#925.e5a9d2ee ... reruns exactly nav.lib@1's fixtures, on the swapped library` | in the check after the swap, the interface fixture runs marked `ran: true`, over every item and library of the piece, are exactly `nav.lib@1`'s fixtures as `first_party` lists them, each on the swapped library and `PASS`; none on the unchanged `nav.astar` |

Why these. "Links again" is read from the design's Linked libraries: the linker "merges the program and its libraries
into one module" and the receipt names "its libraries, each with its name@version and hash", so a link done again on
the new library shows as a new merged module and the new library's hash under the same program. "Reruns exactly that
interface's fixtures" is read from Library interfaces ("A kit names interfaces where it can, so swapping a library
links the program again and reruns exactly that interface's fixtures"; fixtures run "once per library hash and
interface digest"): both pieces are checked in one `deep-logic` process, so a run is fresh only where the library hash
is new. The receipt's per-library `interfaces` records carry `ran`, true only at the run. "Exactly" is checked both
ways: every one of the interface's fixtures ran on the swapped library, and nothing else ran, so the unchanged
`nav.astar` beside it was not run again. The library's own fixtures are not counted: they are the library's, not the
interface's.

"Another `nav.lib@1` library" is `nav.walks@1.0.0`: the pack's own `src/nav.rs`, compiled by `rustc` at opt-level 2 in
place of the pack script's opt-level 3, so its code and hash differ while its answers are the same (the base ships no
second library of the interface that passes). It comes in an installed pack `walks@1.0.0` that the piece carries,
claiming `implements: ["nav.lib@1"]`, with one fixture of its own: `nav.astar`'s own fixture with its import renamed
to `lib:nav.walks` and its link to the new library. The piece's item `seek` is the interface's `paths` fixture item
(its program imports `lib:nav.lib@1`), linking `nav.astar@1.0.0` before the swap and `nav.walks@1.0.0` after; the item
`stay` is the same item linking `nav.astar@1.0.0` in both.

## Surfaces

The `deep-logic` binary's JSON-line calls `first_party` (the `navlib` pack, its `nav.lib@1` fixtures, `nav.astar`'s
asset and own fixture) and `check` (the item receipts: `program`, `linked`, `libraries[].name/hash/interfaces`), built
from this checkout with `cargo build --locked --bin deep-logic`; and `rustc` with the `wasm32-unknown-unknown` target
of `rust-toolchain.toml` for the second library.

## Wrong programs (`twins.json`)

- `swap-skips-interface-fixtures`: the check asks no interface fixtures of a linked library (`fixtures.rs` sets an
  item's interface records empty), so the swapped library links with `nav.lib@1`'s fixtures unrun. The second test fails:
  no interface fixture ran.
- `swap-reruns-every-library`: the check forgets which libraries' fixtures it has run before each piece, so the swap
  reruns every library's fixtures, the unchanged `nav.astar`'s included. The second test fails: runs on `stay`'s
  `nav.astar@1.0.0` appear beside the swapped library's.

## Run

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/925-redraft-ac5b --no-file-parallelism --testTimeout=600000
```

`cargo` and `rustc` must be the arm64 toolchain on an arm64 Mac (put `~/.rustup/toolchains/<channel>-aarch64-apple-darwin/bin`
first on `PATH` where `~/.cargo/bin` holds x86_64 shims). It runs alone (`lane.json`): it builds `deep-logic` into the
shared `target/`.

## Readings

At the base `a56345392` on an arm64 Mac at a one-minute load of about 17: both tests PASS in 53 s (the opt-level 2
build of `nav.rs` and the five `nav.lib@1` fixtures on it are most of it). Each twin fails only the second test, at
its assertion.
