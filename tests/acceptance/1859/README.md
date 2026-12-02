# Acceptance tests for #1859: fields nothing evaluates are refused, not accepted (vector@1's lines and hotspot)

Written first, blind, by a job that saw only the issue (its body; it has no comments), the design and the base commit
`f555c1195` (origin/main). No implementation existed and none was designed here. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (technical design: Dogfooding).

## What was read

- Issue #1859: Scope, the four acceptance criteria, Proof.
- `AGENTS.md`; `docs/technical-design.md` "Dogfooding"; `docs/canvas-primitives.md` "Vector and formula `vector@1`",
  "Document envelope" (`node scripts/design-section.mjs --issue 1859`) and "Assembly".
- Base sources, for the surfaces the issue names: `crates/deep-canvas-vector/src/module.rs` (the kind, its params, its
  registered fixtures); `crates/deep-canvas/src/document/check.rs` (`check_params`: `module_missing` for a param whose
  module a build lacks, `unknown_field` for one the kind doesn't define; the envelope's `assemblies`, now read by
  `check/check_assemblies.rs`); `crates/deep-canvas/src/kinds.rs` (`Entry`, `Param`) and `registry/mod.rs`
  (`Sealed::kinds`, `Sealed::interface_of`, `SealedInterface::digest`, `Sealed::fixtures`); `crates/deep-show/src/kinds.rs`
  (`kind_rows`, `listing`: where the `deep_kinds` listing is built); `crates/deep-player/src/seal.rs` (which modules seal
  vector); `crates/deep-show/gallery/figure.json` (a shipped assembly).
- How proofs run and read tags: `scripts/proof-change.mjs` (`criterionId`: `#<issue>.` + the first eight hex digits of
  SHA-256 of the criterion's text, whitespace collapsed; tags read per test from its name), `scripts/proof-runs.mjs`
  (twins as `lines.json`, the before lane runs twins only for tagged tests that pass on the base; untagged tests are
  ignored by the lanes), `scripts/twins-lint.mjs`, `scripts/lanes.mjs` (`lane.json`), and the merged suite
  `tests/acceptance/1858/`, whose mechanics this suite copies.

What the base does (seen in `BASE-FAILURE.txt` and scratch runs): `lines: {"#000": "brush"}` and `hotspot: [4, 4]` on a
vector@1 item check clean (no issue at all); both params are in the kind as `Json` forms with no module, so the check
only matches their forms. An `assemblies` entry checks clean too.

## Run them

```sh
source ~/.nvm/nvm.sh && nvm use 24
node --test tests/acceptance/1859/*.test.mjs
```

From the checkout root, the arm64 cargo first on `PATH`. The first file to run builds the probe (unoptimized, no debug
info) into `target/acceptance-1859` (about 10 minutes cold on a loaded Mac); a probe that can't be built or prints no
report fails its test as `BLOCKED`. No file is timed. `lane.json` runs the folder alone: every file builds the probe.

## The surface under test

`probe/` is a small Rust program outside the workspace that calls the canvas crates through their public entries and
prints one JSON line. `helpers.mjs` lays a copy at `target/acceptance-1859/probe` (paths rewritten from there) and builds
it with `--locked`, falling back to `--offline` and then plain. Its build is sealed (`BuildSet::Full`) from text, look,
marks2d, data, graph, motion, scene3d (as #1858's suite sealed) and vector. Modes:

| Mode | Calls | Used by |
| --- | --- | --- |
| `check` | `deep_canvas::document::check_in` with that build | AC1, AC4, the AC2 guard |
| `listing` | `Sealed::kinds().entry("vector")` (every version's params: name, form, unit, default, min, max, minor, module, operator), the kind's description, draws and draws_as from the vector module's registered kind, and `Sealed::interface_of("vector")` (`vector@1`'s digest, and the module digest) | AC3 |
| `fixtures` | `Sealed::fixtures`, each checked with `check_in` in that build | AC4 |

Issues are matched by `path`, `code` and `severity` only; no message wording is asserted.

The suite's code holds no comments (the comment ratchet, `scripts/comment-ratchet.mjs`, gives every file under
`tests/acceptance/` a ceiling of 0); what they said is here. `helpers.mjs` exports `AC` with AC1's, AC3's and AC4's IDs
only; `check` is the probe's `check` mode, one result per document; `vectorDoc` is a figure with one vector@1 item
beside the design's required fields; `builtFixtures` is the `fixtures` mode. The AC1 tests use two item IDs, so the
path is seen to name the item rather than a fixed word.

## Criteria

### AC1 `#1859.80262624` (`ac1-refused.test.mjs`)

Two tests. A figure with one vector@1 item (ID `mark`) whose params add `lines: {"#000": "brush"}` is refused
`module_missing`, severity `error`, at `items/mark/params/lines`, and `ok` is false; one (ID `pin`) with
`hotspot: [4, 4]` likewise at `items/pin/params/hotspot`. Each first asserts the same document without the param
checks clean (no issue), so the refusal is the param's. The Scope's "naming the param and saying this build doesn't
evaluate it" is tested as: the path names the param, and the code is `module_missing`, the code the core gives a field
this build has nothing to evaluate (its `follow_stream` precedent); the wording is left open. Base: both fail at their
assertion, the check returning `[]` (the defect the criterion names).

### AC2 (`obsolete-assemblies.test.mjs`, untagged): obsolete

AC2 asked that an `assemblies` entry be refused. The user ruled, in their words: "(a) Mark AC2 obsolete". #504, now
closed, evaluates assemblies on main, so that refusal is obsolete. No test carries AC2's criterion ID, so trace never
counts AC2 as proven. One untagged regression guard shows the obsolete refusal was not added: a figure with one entry
in `assemblies` (`rig`, written as `crates/deep-show/gallery/figure.json` writes its assembly, fields from the design's
"Assembly") raises nothing at `assemblies` or under it, and the same figure with `assemblies: {}` checks clean. Base:
passes. The lanes ignore untagged tests, so it needs no twin; none was written.

### AC3 `#1859.76255b25` (`ac3-listing.test.mjs`)

The probe's `listing` equals `base-listing.json`, the probe's own output on the merge base, recorded verbatim. The test
compares the param names first (a failure names the dropped and added params), then the whole kind entry, then the
interface name and `vector@1`'s digest (`0de50548…df4f62` on the base). Base: passes. Twin `kind-drops-lines-hotspot`:
the criterion's planted fix, which drops `lines` and `hotspot` from the kind and refuses them `module_missing` in
`check_params` (so it passes AC1, as the criterion says): AC3 fails naming them.

The surface: the `deep_kinds` listing row is built in `deep-show` (`kind_rows`, `pub(crate)`, behind a running hub),
from this same kind registry entry (`schema_of`, `fields_of` over the version's params), the kind's description and
`entry_digest` over them. The probe reads the entry and the interface digest at their public source in `deep-canvas`
instead of building `deep-show`. See Open questions.

### AC4 `#1859.ceb8188c` (`ac4-still-clean.test.mjs`)

`helpers.mjs` lists every tracked JSON file in a `fixtures/`, `examples/` or `gallery/` folder, or under
`benchmarks/canvas/`, leaving out `twins/` folders (planted wrong documents), `crates/deep-show/kit-corpus/` (kit cases),
`node_modules`, archived `reports/` and `docs/` copies, and this suite; it takes every document in them (an object with
`format: 1`, a `profile` and `items`, at any depth), and adds the sealed build's own registered fixtures. At the base:
384 documents in 326 files, plus 38 registered fixtures. Of these, 69 check clean (no issue) in the probe's build; their
keys are in `base-clean.json`, recorded from that base run. The test asserts each still checks clean on the change
(fewer than 60 recorded is `BLOCKED`), and that the scan still finds the 10 vector documents the base held (else
`BLOCKED`). Base: passes. Twin `every-form-refused`: an overreaching fix that refuses every set structured param of
every kind as `module_missing`.

Honest scope, recorded: no vector document checks clean on the base in this build. The 10 found
(`tests/acceptance/{221,1162,2061}/fixtures/…` and the vector module's `stored-paint`, `formula`, `paint`) each already
raise issues there (no `layers`, an `id` out of range, a kind out of range or bad item IDs), so the "vector fixture"
half of AC4 holds no document at the base and this test can't catch a change that breaks only vector documents. AC1's
own control documents (vector items without lines or hotspot, clean on the base and asserted clean) are the only clean
vector documents this suite checks. See Open questions.

## Twins

Each is a `lines.json` (`scripts/twins-lint.mjs`), its `find` lines taken from the base. Only AC3's and AC4's are
needed by the before lane (their tests pass on the base); AC1's tests fail on the base itself. Each was run by hand on
the base: laid by a script that applies `lines.json` as `proof-runs.mjs` does, the named tests run, then restored with
`git checkout -- <file>` (and touched, so cargo rebuilds), `git status` clean apart from this folder after each. After the comment-free redraft, the suite and both twins were run again the same way in a
fresh GitHub clone checked out at `f555c1195` with this folder copied in, with the same results.

| Twin | Files | Test run | Result on the twin |
| --- | --- | --- | --- |
| `kind-drops-lines-hotspot` | `crates/deep-canvas-vector/src/module.rs`, `crates/deep-canvas/src/document/check.rs` | `ac3-listing`, `ac1-refused` | `ac3-listing` fails at its first assertion: "dropped [\"lines\",\"hotspot\"], added []"; both `ac1-refused` tests pass, as the criterion says the planted fix does |
| `every-form-refused` | `crates/deep-canvas/src/document/check.rs` | `ac4-still-clean` | fails at its assertion, naming `crates/deep-gpu-layer/fixtures/parity/relation/exposure-doubles.json#/sides/base/doc` refused `module_missing` at `items/cam/params/far` and more |

## Open questions

1. AC3's "kinds listing" is read at the kind registry entry and the interface digest, not the `deep_kinds` row itself:
   a change that alters only `deep-show`'s row (for one, `crate::forms::of` or a hand-written description for
   `vector@1`) would pass here. Building `deep-show` for the row was judged too heavy for this lane.
2. AC4's vector half is empty at the base (above). Whether "every vector fixture" should instead mean "raises no issue
   it didn't raise on the base", or the vector fixtures should be made clean first, is the user's call.
3. "Checks clean" is "no issue of any severity" in this suite's build (eight canvas modules). A shipped document that
   needs another module (media, sheet, cells, effects, physics…) is not clean here and isn't covered; a full-build check
   needs `deep-show`'s seal.

## Files

| File | What |
| --- | --- |
| `ac1-refused.test.mjs`, `ac3-listing.test.mjs`, `ac4-still-clean.test.mjs` | the tagged tests |
| `obsolete-assemblies.test.mjs` | the untagged guard for the obsolete AC2 |
| `helpers.mjs` | builds and runs the probe; the vector document; issue matching; the AC4 scan |
| `base-listing.json`, `base-clean.json` | the merge base's values, from the probe run there |
| `probe/` | the Rust probe and its lockfile |
| `twins.json`, `twins/<name>/lines.json` | the planted wrong programs |
| `lane.json` | alone: every file builds the probe |
| `BASE-FAILURE.txt` | the base run's output |
