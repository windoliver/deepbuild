# Acceptance tests for #1783, Oracle lane: the upstream renderer's matte manifest tests, pinned by commit, run against our output

Written blind, by a job that never saw an implementation of #1783, from:

- issue #1783 (its Scope, eight criteria, Proof and Oracle lines and its suggested identity case);
- its design sections (`node scripts/design-section.mjs --issue 1783`): Export, Asset job: imports, Object: see-through
  order and Look `look@1`: samples, read for what the `exr` target, its manifest, its check and its reader do;
- its Oracle page, `doneright/oracles/issues/1783.md` on branch `doneright` of `DeepBuildAI/deepbuild`, which links one
  upstream test file to criterion 5 (`#1783.a5c29861`) with "Port: the manifest's lookups and the malformed cases";
- that file, read from its vendor copy under `doneright/oracles/vendor/` on the same branch;
- for surfaces only, on branch `blind-1783` (the base `725132a902` plus the blind suite): `tests/acceptance/1783/`
  (README, `helpers.ts`, `file.test.ts`, `tool/exr_header.py`), whose helpers this suite imports;
  `tests/acceptance/3991-oracle/README.md`, for an Oracle suite's shape; and, at the base,
  `crates/deep-canvas/src/grammar/id.rs` (the ID grammar) and `crates/deep-canvas/src/document/check.rs` (an item's
  `name` is any string).

No other worktree, branch, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so every case presents a document, exports it through `deep-show run` with an
`exr` export's `mattes`, and reads the written file with the pinned reader (1635's `readExr` for the layers, 1783's
`readHeader` and `manifestOf` for the header's `manifest`), or reads the export's reply where its reader fails it. No
upstream engine is called. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

Scope: criterion 5 only, as the page says. The other seven criteria have no upstream test and stay with
`tests/acceptance/1783/`.

## Sources

| Criterion | Upstream, pinned | File | Cases | Use | License |
|---|---|---|---|---|---|
| 5 | the upstream renderer's repository, commit `0a185570987c77ae54d4f77fa7888f08609e2b96` | its kernel library's matte manifest test, the one file the Oracle page links | `layer`, `layer_quoted`, `layer_from_manifest`, `session_from_stamp_data`, `extract_layer_name`, `parsing_malformed_manifests` | port: `manifest.test.ts` | GPL-2.0-or-later |
| 5 | the same commit | the same file | `meta_data_key`, `extract_layer_hash_from_metadata_key` | not ported | GPL-2.0-or-later |

The upstream file is GPL: no code and no test data of it is copied. Each case below was read for what it checks, then
written again against our surface with this suite's own values, so no file carries a license notice, and a blind
suite's file carries no comment: this table is the test file's provenance.

## Upstream's cases as ours

The fixture (`manifest.test.ts`, `threeChairs`) is 1783's scene (an orthographic camera 4 m wide over 64 × 64 px, a
black sky, unlit materials, its look at 256 samples with a 1 px box filter) holding three 0.75 m boxes on row 32:

| Item ID | Display name | x (m) | Column read | `order` | Material |
|---|---|---|---|---|---|
| `42` | `Chair "front"` | 1.25 | 52 | `b003` | `m-oak` |
| `x_7` | `Chair\back` | −1.25 | 12 | `b002` | `m-oak` |
| `hall.chair-2` | `/stage/chair — 椅子` | 0 | 32 | `b001` | `m-ash` |

The document lists the drawn items `42`, `x_7`, `hall.chair-2` (a JSON object puts a key of digits alone first), their
IDs sort the same way, and their draw list runs `hall.chair-2`, `x_7`, `42`. The export's `mattes` are
`[{name: "row2seat10", items: ["x_7", "42"]}, {name: "2026", material: "m-ash"}]`: neither the mattes nor a matte's
members are in sorted order.

- **layer** (each name added to a manifest maps to its own ID): the ID layer's value at each chair's pixel looks up in
  the manifest's `ids` to that chair's own ID (`#1783.a5c29861 three items whose IDs use a dot, a dash, an underscore
  and digits alone…`). The ID `42` must come back as the text `"42"`, not a number, and no lookup may reach a display
  name.
- **layer_quoted** and **layer_from_manifest** (names holding a quote survive the manifest's JSON; a manifest reads
  back whole): our manifest maps ID-layer values to item IDs, and the ID grammar keeps IDs free of every character
  JSON escapes, so the names that need escaping are the items' display names, which hold a quote, a backslash, slashes
  and text outside ASCII. The manifest must still parse as strict JSON (`manifestOf`'s `JSON.parse`) and every lookup
  must reach the ID.
- **session_from_stamp_data** (two layers, each with its own name and manifest, stored and read back): two mattes, one
  by items and one by material, read back from the manifest's `mattes` equal to the call's, in order and with their
  members in the order written, and the file holds a layer `matte.<name>` for each.
- **extract_layer_name** (a layer's name is cut from its channel names' trailing digits): our layer is `matte.<name>`
  whole, so a name with digits inside and at its end (`row2seat10`) and a name of digits alone (`2026`) each read back
  with every digit, in the manifest and as the layer's name.
- **parsing_malformed_manifests**, its escaped slashes and keys out of order: the manifest is read by a strict JSON
  parser, which takes any escape JSON allows, and the lookups hold whatever the order of the draw list, the listing
  and the sorted IDs, which all differ here. Its twin is the planted `manifest_by_document_order`
  (`#1783.a5c29861 planted manifest_by_document_order names the wrong item at one of the three chairs and fails`):
  numbering by the listing gives `42` 1, `x_7` 2 and `hall.chair-2` 3, where the base's ID layer, numbered by the draw
  list, holds 1 inside `hall.chair-2`, so the lookup there reaches `42` and fails, naming the pixel.
- **parsing_malformed_manifests**, its manifest cut short: upstream reads the entries before the cut and goes on; our
  design's reader checks the manifest against the layers, so a manifest that lacks a value the ID layer holds fails
  the export. Its twin is the planted `manifest_lacks_value` (`#1783.a5c29861 planted manifest_lacks_value, a manifest
  cut short of one value…`): the export answers `outcome: "failed"` and names one of the three values the plain
  export's ID layer holds at the chairs.

## Not ported

- **meta_data_key** and **extract_layer_hash_from_metadata_key**: they test the upstream's own spelling of metadata
  keys from a hash of the layer's name. Our manifest is one header string attribute, `manifest`, with no hashed key.
- **layer**'s empty manifest, `{}`: the design says what a manifest holds for each value in the ID layer and each
  matte, not what it holds when nothing is drawn and no matte is asked.
- **layer_from_manifest**'s whitespace variants: they test the upstream's own manifest parser. Our writer, not a test,
  picks the whitespace, and the reader is a standard JSON parser.
- **session_from_stamp_data**'s hash and conversion fields: our manifest has no hash name or conversion; an ID layer
  value is an unsigned integer, not a hash stored as a float.
- **parsing_malformed_manifests**'s recovery of the entries before a cut: our design refuses such a file rather than
  read part of it (above).

## Planted programs

None added. The two twins are 1783's, defined in `tests/acceptance/1783/README.md`:

| Name | Where | What it does wrong |
| --- | --- | --- |
| `manifest_by_document_order` | `deep-show run` | numbers the manifest 1, 2, 3 over the drawn items in the order the document lists them, not by the values the ID layer holds |
| `manifest_lacks_value` | `deep-show run` | writes a manifest missing one value the ID layer holds |

## Readings

- The surface is 1783's: `mattes` on the export call, the layer `matte.<name>`, the header's string attribute
  `manifest` holding JSON `{ids: {"<ID-layer value>": "<item ID>"}, mattes: [<the call's mattes as written>]}`, and
  the reader's failure as `outcome: "failed"`.
- Item IDs that need escaping in JSON are not tested: the base refuses them with `bad_id` (an ID is 1 to 8 segments of
  `[a-z0-9][a-z0-9_-]{0,47}` joined by `.`, and never holds `/`, `#`, `:`, `@`, `~` or a space). The case uses every
  other form the grammar allows: a dot, a dash, an underscore and digits alone.
- Matte names that need escaping in JSON are not tested: the design gives `name` no grammar and the base has no
  mattes, so neither says such a name is accepted, and a right program may hold matte names to the ID grammar, since
  each becomes a layer's name and a refusal names it. The names used here, `row2seat10` and `2026`, are in the ID
  grammar.
- A manifest that is not JSON at all (cut inside a string) has no reachable surface: only the writer makes the header,
  the export's reader can't be handed another file, and no planted writer that breaks the JSON is named. A planted
  program for it would be invented beyond the issue, so none is added.
- Two mattes with one name, the design's other refusal that keeps a manifest unambiguous, is the check's (Scope; the
  family of criterion 8), not criterion 5's, so it stays out of this suite.
- "Naming the value" is read as 1783 reads it: some field of the failed reply is the value as a number, or a string
  holds it as a whole number. Since the values are small integers, a reply whose only number is an unrelated count
  equal to one of them would also pass this assertion.
- Which value the ID layer holds for an item is left to the program; the lookups read it from the file. The twin
  `manifest_by_document_order` fails only when the ID layer is not numbered by the listing; the draw list and the
  sorted IDs both differ from the listing here, so it fails under either.

## Run

```sh
npm ci                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1783-oracle --no-file-parallelism --silent=false --reporter=verbose --testTimeout=7200000
node node_modules/typescript/bin/tsc -p tests/acceptance/1783-oracle/tsconfig.json
```

The file builds deep-show full once through 1635's `buildShow` (`scripts/throttle.mjs build` into
`target/acceptance/1635/show-target`) and reads each file with 1635's pinned OpenEXR 3.4.4 Python binding in a uv
Python. `lane.json` runs the folder alone. `BASE-FAILURE.txt` is the run at the base.

## Legs that read BLOCKED or INCONCLUSIVE

- Every test needs a reference Mac (1635's `onReferenceMac`); elsewhere each is INCONCLUSIVE, and an export answering
  `unsupported_platform` is too.
- No build grant in 120 minutes is BLOCKED (1635's `throttledCargo`); uv unable to make the reader's Python is BLOCKED
  (1635's `python`).
