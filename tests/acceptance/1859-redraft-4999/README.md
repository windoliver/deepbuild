# #1859's listing criterion, redrafted blind for #4999

Redrafted blind at base `c6973c2d0` (`c6973c2d0b8753398962df70c5eac4f87523745d`).

Read for this draft:
- issue #1859 (closed), its scope and its acceptance criteria;
- `docs/canvas-primitives.md`, the sections the issue links (Vector and formula `vector@1`, Document envelope) and the
  `deep_kinds` and interface-digest paragraphs of Registry and seal;
- the base source: `crates/deep-canvas-vector/src/module.rs` (vector@1's params), `crates/deep-show/src/kinds.rs`
  (`deep-show kinds --dump`, `dump_value`, `listing`), `crates/deep-canvas/src/registry/mod.rs` (the interface digest);
- `tests/acceptance/2359-redraft-4948/`, `tests/acceptance/2059/` and `tests/acceptance/3532/` for layout and for how
  a suite builds deep-show and a merge base's tree.

Nothing under `tests/acceptance/1859/` or any other `1859-*` folder was read, and nothing of any implementation of #1859.

## Criterion

#1859.76255b25: vector@1's kinds listing and interface digest equal the merge base's; a planted fix that drops `lines`
and `hotspot` from the kind passes the first criterion and fails this one, naming the params.

| Test | File | Asserts |
|---|---|---|
| vector@1's kind@1 entry equals the merge base's | `listing.test.mjs` | the base dump holds `vector@1` in `kind@1` with `lines` and `hotspot` among its params, and this checkout's entry has no param removed, added, changed or reordered and no other key (`digest`, `since`, `stability`, `origin`, `description`, ...) changed |
| vector@1's interface digest equals the merge base's | `listing.test.mjs` | the base dump's `interfaces` row `vector@1` has a digest, and this checkout's equals it |
| planted: drops lines and hotspot | `planted.test.mjs` | the base entry with `lines` and `hotspot` taken out of its params fails the same comparison with exactly `vector@1 param lines removed` and `vector@1 param hotspot removed` |
| planted: adds one param | `planted.test.mjs` | the base entry with one param added (`planted_param`) fails with exactly `vector@1 param planted_param added` |
| planted: lists a param twice | `planted.test.mjs` | the base entry with `hotspot` listed a second time fails with exactly `vector@1 param hotspot listed 2 times, the base lists it 1` |
| planted: alters the interface digest | `planted.test.mjs` | a copy of the base dump's `interfaces` with vector@1's digest's last hex digit changed fails `interfaceDifferences` with exactly `interface vector@1 digest changed: <base> -> <altered>` |

## Surface

`deep-show kinds --dump <dir>` (what `deep kinds --dump` runs): its `kinds.dump@1` file's `kind@1` registry entry
`vector@1` is the kinds listing, and its header's `interfaces` row `vector@1` carries the interface digest. The base
listing is the dump of the base tree's own deep-show: the suite exports `c6973c2d0` with `git archive` into
`$TMPDIR/deep-1859-redraft-4999/trees/c6973c2d0` and builds it with `CARGO_TARGET_DIR=$TMPDIR/deep-1859-redraft-4999/target`,
kept between runs. An export holds no `.git` and none of the ignored player files, so before each base build the
suite lays every file `crates/deep-player/web/dist/sets.json` names (each set's `wasm` and `glue`) into the exported tree
from this checkout's git (`git cat-file blob <commit>:<path>`) and checks its sha256 against `sets.json`; a commit this
checkout lacks throws `BLOCKED` naming `git fetch origin refs/player/<set>:refs/player/<set>`. This checkout's deep-show builds in its own target folder (`CARGO_TARGET_DIR` when set). Both are
default-feature (`full`) debug builds. A build that fails throws `BLOCKED`, and a base listing with no `vector@1`
entry or digest fails, so nothing missing passes.

## Interpretation

- "Kinds listing" is read as the whole `vector@1` entry of the dump, every key, params by name, by how many times each is listed, and in order. The dump
  leaves out each field's `grammar`, `forms` and `form`, as `dump_value` does; a change to a param's form text still
  moves the interface digest, which the second test compares.
- The planted twin is a copy of the base listing, not a build of planted code: dropping `lines` and `hotspot` from the
  kind (the issue's planted fix) and adding one param, each compared with the real base listing.

## Run

Under the machine's throttle, both files build deep-show:

```sh
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/1859-redraft-4999/listing.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/1859-redraft-4999/planted.test.mjs
```

On an implementation branch, `listing.test.mjs` passes when vector@1 is unchanged; `planted.test.mjs` passes on any
tree, since it compares copies of the base listing.
