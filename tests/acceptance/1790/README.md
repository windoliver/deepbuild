# Acceptance tests for #1790, criteria 1 and 2: the closure listing and `document.closure`

Written first and blind, from issue #1790 as it stood on 2026-12-30 (its Scope with the Surface lines, criteria 1 and
2), the design sections it links (`docs/canvas-primitives.md`: Revision; Carried state: the cache manifest; Pack:
retired and missing; `docs/technical-design.md`: Evidence), AGENTS.md and base commit `9be67cf7e9` (main), which holds
no implementation of this issue. Nothing was run on the drafting machine: no build, test or lint. The other nine
criteria are other jobs'. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

| Criterion | ID | File |
|---|---|---|
| 1: "`closure.scene` at revision 1 lists exactly 16 entries: …" | `#1790.061bedb8` | `listing.test.ts` |
| 2: "Dropping any one of the 16 entries from the listing fails `document.closure` …" | `#1790.22c83b3c` | `dropped-entry.test.ts` |

The IDs are `scripts/proof-change.mjs`'s `criterionId` of each checkbox's text.

## Run them

```sh
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/1790 --no-file-parallelism
npx tsc -p tests/acceptance/1790/tsconfig.json
```

`lane.json` runs the suite alone and names both files slow. Each file builds `deep-show` in its `beforeAll` through
`../579/helpers.ts`'s `useShows` (`cargo build --locked -p deep-show --bin deep-show --features full`, and for
`listing.test.ts` also `--features full,test-closure-lister-follows-nothing`), copying each binary out. Nothing else is
built first. Each test has its own temporary folder (`../138/helpers.ts`'s `useEvidence`); nothing is timed and no
process is started but `cargo` and `deep-show run`, each waited for.

## What was read at the base

- The scenario's keys and the verdict call: `crates/deep-show/src/main.rs` (`scenario`: `evidence`, `packs: [{id,
  dir}]`, `jobs` as an array, `claims`; the `verdict` call takes `claim`), `crates/deep-show/src/verdict.rs`
  (`verdict_call`; a kind outside `CORE_CHECK_KINDS` that no module registers reads BLOCKED with `module_missing`),
  `crates/deep-canvas/src/registry/mod.rs` (`CORE_CHECK_KINDS`, which lacks `document.closure`).
- How a suite runs a core check kind through the verdict call: `tests/acceptance/3224/` (`helpers.ts`, `judges.ts`,
  `fixtures.ts`): the claim's shape, the `deep_show` call, a row's `id`, `result` and `issues`.
- Planted code as a Cargo feature: `tests/acceptance/579-sequence/` and `579/` (`useShows`, `twins.json`, `lane.json`).
- The store's layout and generated assets: `tests/acceptance/1729/helpers.ts` (`seed`, `png`, `boxGltf`, `assetEntry`,
  `mesh.asset@1` by `params.sha256`), `1729/maps.test.ts` (`material@1`'s `params.maps` by sha256, `requires.kinds:
  ["material@1.1"]`), `crates/deep-canvas/src/refs.rs` (`asset_hash`: an asset field names an asset ID or a hash),
  `tests/acceptance/5255/helpers.ts` and `1372/fixtures.ts` (`image@1`'s `params.asset`; a `scene` document that
  requires `scene3d` and `marks2d`).
- Packs: `tests/acceptance/1957/` (its `study@1.0.0`, `lamp@1.0.0`, `shelf@1.2.0` manifests and recipes, the document's
  `packs: ["acme/study@1.0.0", …]`), `crates/deep-canvas/src/document/packs.rs` (a manifest may hold `assets`), the
  design's Pack and Pack: assets fetched on first use for an asset row's fields.
- Jobs: `crates/deep-show/src/generator.rs` (`outputs_of`: a done run is `{status: "done", receipt: {key}, outputs:
  {name: {sha256}}}`); the design's `made_by {tool, version, input}`.
- The rules for a suite: `scripts/wait-ratchet.mjs`, `scripts/twins-lint.mjs`, `tests/acceptance/1832/README.md`,
  `scripts/proof-guard.mjs`, `docs/adr/0001-code-carries-no-comments.md`, `docs/parallel-proof.md` sections 1 to 8a.

## The fixture, `closure.scene` (`fixture.ts`)

Built at test time into the test's own evidence folder, blobs at `<2 hex>/<62 hex>`:

- A `scene` document with 9 items: 7 `image@1`, each naming an envelope asset (`img_a` … `img_g`) by its hash, since
  the base's `image@1` refuses any `params.asset` that is not 64 hex digits (`bad_asset`,
  `crates/deep-canvas-marks/src/scene/placed.rs`, `asset_named`; repaired after the suite's one return); one
  `mesh.asset@1` naming the envelope asset `src_mesh` by its hash; one `material@1` whose `params.maps.base_color` and
  `params.maps.emission` name 2 more images by hash, listed nowhere else.
- Envelope `assets`: the 7 images, `src_mesh`, and `made_mesh` with `made_by: {tool: "stub-mesh", version: "1.0.0",
  input: "src_mesh"}`.
- `packs: ["acme/study@1.0.0", "acme/lamp@1.0.0"]`; the scenario offers `acme/shelf`, `acme/study` and `acme/lamp`
  from folders written at test time. `study` requires `shelf@1.2.0`; `study` and `lamp` each list 1 asset; `shelf`
  lists none.
- The stub job: one `scenario.jobs` entry, done, whose output `mesh` is `made_mesh`'s hash.
- 12 assets of exactly 1,048,576 bytes: 11 PNGs (508 × 512 RGBA noise from a seeded generator, padded to the byte by
  one `tEXt` chunk before `IEND`) and the source mesh (a JSON glTF box padded by a root `extras.pad` string). The stub
  job's output is a small glTF box. 3 more blobs of 1,024 noise bytes lie in the store and nothing names them.

## What each test reads

Every reading is one `deep-show run`: a `deep_show` of the document and a `verdict` on a claim whose requirements are
`{kind: "document.closure"}` and, where a test plants listings, `{kind: "document.closure", listing: <sha256>}`. The
show reply must read `presented` with no error issue at `rev` 1 and carry `closure`, a sha256; the listing is the JSON
blob under that hash in the evidence folder.

- **Criterion 1, clean build.** 16 entries with `count` 16 at `rev` 1; 12 of role `asset` whose hashes are exactly the
  8 + 2 + 2 above, each of 1,048,576 bytes, summing to 12,582,912; 3 of role `pack` named `acme/study@1.0.0`,
  `acme/lamp@1.0.0` and `acme/shelf@1.2.0`, each by a sha256; 1 of role `job_output` with the stub mesh's hash; none of
  the 3 unnamed blobs; and the `document.closure` row reads PASS.
- **Criterion 1, planted lister** (the Cargo feature `test-closure-lister-follows-nothing`, named in `twins.json`): its
  listing holds 11 entries and none of the 5 the clean listing gives for the 2 maps, the 2 pack assets and
  `acme/shelf@1.2.0`; its `document.closure` row reads FAIL, and for each of the 5 one issue holds the entry's hash and
  its role.
- **Criterion 2, 16 planted listings.** For each entry of the clean listing the test writes the listing without it
  (`count` and, when a number, `bytes` lowered to match) into the store by hash and judges all 16 in one verdict beside
  the revision's own: each of the 16 rows reads FAIL with an issue holding the dropped entry's hash and role, no issue
  of that row holds the hash of an entry still listed, and the own row reads PASS.
- **Criterion 2, identity.** With the emission map replaced by another generated 1 MiB image, exactly one entry is gone
  (the old map's) and one is new (the new map's, 1,048,576 bytes), compared by role, name, hash and bytes. With the
  evidence folder renamed, 0 entries differ.

## What this job assumed, where the issue, the design and the base don't say

Each is the smallest reading, and a different one is a redraft, not an edit:

- The listing blob is JSON text of `closure {doc, rev, entries, count, bytes}`; a planted listing is that object
  re-serialized with one entry removed.
- A row "names" an entry when one object of its `issues` holds the entry's `sha256` and its role as a JSON string.
- The planted lister's feature name, `test-closure-lister-follows-nothing`, built with `full`.
- A pack entry's `name` uses the owner the scenario installs it under (`acme/…`), as #1957's documents name packs.
- The stub job's entry beyond `status`, `receipt.key` and `outputs` (`job`, `receipt.tool`, `receipt.version`,
  `receipt.inputs`), and `made_by.input` naming the source by its asset ID.
- Not verified by a run, only by reading: that the base's check presents this document (7 `image@1` beside
  `mesh.asset@1` and an unused `material@1` in one `scene`, two listed packs with no instance, pack manifests with
  `assets`), and that its intake takes a PNG with a `tEXt` chunk and a glTF with root `extras`. A refusal there fails
  the tests at `closure.scene is presented`, before any closure is read.

## Where each test fails at the base

- `listing.test.ts`, first test, and both tests of `dropped-entry.test.ts`: the `full` build succeeds and the show
  reply has no `closure`, so `readClosure` fails at `the show reply for the revision carries closure, the listing's
  sha256` (`helpers.ts`). The verdict row for `document.closure` reads BLOCKED with `module_missing` at the base, which
  the tests never reach.
- `listing.test.ts`, planted test: the feature doesn't exist, so the build fails and the test fails first at `deep-show
  builds with --features full,test-closure-lister-follows-nothing` (`../579/helpers.ts`), as #579's sequence suite
  fails for its features.
