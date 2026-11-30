# Acceptance tests for #1823: a document's `spring_chain` constraint is refused with `module_missing` until its bake lands

Written first, blind, from issue #1823 (its opening paragraph, Scope, two acceptance criteria and Proof line), the
design section it links (canvas primitives, Constraint: spring chain), its Oracle page, what the inputs hold of the
issues it names (#74, #489, #165, #225) and base commit `9cfbd1cd77f42a8c4b34c47447d9a8e7fdc36b18` (`origin/main` when
the job started; its last merge is #3594), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The job ran twice. Its first run wrote the tests, seven files: the three test files, `helpers.mjs`, `judges.mjs`, the
recording and its script. A second, fresh run wrote `lane.json`, `BASE-FAILURE.txt` and this README from those seven
files and the base, changed no byte of the seven, and ran each test file once at the base. What is said here of the
tests is read from the files, and of the first run's probes from that run's logs and notes.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-refused.test.mjs` | `#1823.0be25731` | one `deep-show run`: `deep show` of three whole documents with `include: ['issues']` |
| `ac2-registry.test.mjs` | `#1823.de7c0d5e` | two tests, each one `deep-show run` that answers `registries` and one that shows the three documents |
| `judges.test.mjs` | none | no program: the judges on the recording's bytes with a fault made in them, and on made-up replies |
| `judges.mjs` | | the judges, plain functions of what a test read that return findings, and the reader that cuts a reply by its bytes |
| `helpers.mjs` | | where `deep-show` is taken from, the scenario, the three documents, the merge base's listing |
| `merge-base-registry.json`, `record-merge-base.mjs` | criterion 2 | the merge base's `constraint@1` listing, byte for byte, and the script that recorded it |
| `lane.json` | | the folder runs alone |
| `BASE-FAILURE.txt` | | each test file run once at the base |

## What was read

- The issue, its Oracle page (no upstream test checks either criterion) and the design section it links; of #225,
  #489 and #165, the lines that name `follow_stream`, `module_missing` and `spring_chain`.
- At the base, for shapes and conventions: `check_constraints` in
  `crates/deep-canvas/src/document/check/check_assemblies.rs` and `Issue::error` in `document/mod.rs` (what
  `follow_stream`'s refusal holds); `constraint_owner` in `registry/core_lists.rs`; `KINDS` and `entries` in
  `crates/deep-canvas-motion/src/kit.rs` and the registration in `module.rs`; `tests/acceptance/225/ac4-without-data.test.ts`
  and `tests/acceptance/489/constraint-kinds.test.ts`; the suites `3612/` and `3524/`; `scripts/proof-runs.mjs`
  (`atAssertion`, `twinsOf`, `twinOverlay`, `before`), `lanes.mjs`, `lanes-lists.mjs`, `alone-lint.mjs`,
  `proof-guard.mjs` (a lane file's shape), `repo-rules.mjs`, `studied-names.mjs`; AGENTS.md, GLOSSARY.md.
- The first run's logs, probes and notes in `<inputs>/scratch/`.
- Not read: any other checkout, branch or ref, GitHub, the web, and nothing of the work.

## Run them

Node 24. With `DEEP_BIN_DIR=<a folder holding deep-show>` the files drive that binary, as the proof run supplies it.
Without it each tagged file builds `deep-show` in this checkout (`cargo build --locked --bin deep-show`, with the
lanes' profile) and runs `target/debug/deep-show`, taken exactly as #3612's `common.mjs` takes it.

```sh
node --test tests/acceptance/1823/ac1-refused.test.mjs
node --test tests/acceptance/1823/ac2-registry.test.mjs   # DEEP_1823_BASE=<a built merge base> where the recording doesn't stand
node --test tests/acceptance/1823/judges.test.mjs         # no binary
```

`ac2-registry` needs git and `origin/main` (`git merge-base HEAD origin/main`). No test starts a hub, an app or a
browser, uses the network or a GPU, or reads a clock. Each tagged test carries its own limit, 10 minutes, and each
`deep-show run` its own, 2 minutes, after which it is stopped by its PID and the test reads `INCONCLUSIVE`. The
scenario's evidence folder, under the system's temporary folder, is removed.

At the base on the supplied binary the three files took 0.36 s, 0.60 s and 0.04 s at a one-minute load of 2.5, and
0.44 s, 0.79 s and 0.06 s at a load of 34: about a second and a half for the folder. The first run read 4 s for the
binary's first start.

What can't be judged isn't a failure of an assertion: `BLOCKED:` (no binary, a `deep-show` that exits non-zero or
doesn't take the scenario, no merge base git can read, a recording that no longer stands), `INCONCLUSIVE:` (no answer
in time) or `INVALID:` (a recording that can't be read; a build that drops `spring_chain` and isn't the planted fix).
A build whose seal is refused fails the assertion: it checks no document and lists no registry.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`, computed from the issue's body. Each tagged test's name starts
with its criterion's ID, and so does each failure message.

| ID | Test | What it reads and asserts | Wrong programs it fails |
|---|---|---|---|
| `#1823.0be25731` | `ac1-refused.test.mjs`: "a document with a spring_chain constraint on an item is refused at check with module_missing, naming the constraint's kind field as follow_stream's refusal does, while the same document checks clean with a follow_path constraint and without its constraint" | One `deep-show run` shows three documents. The one whose constraint `sway` on the item `tail` is a `spring_chain`: its `outcome` is `refused`, and an error issue has the code `module_missing`, the `path` `constraints/sway/kind`, `ids` `["sway"]` and `actual` `"spring_chain"`. The same document with `sway` a `follow_path`, and without its constraint: `outcome` `presented` and no error issue. It reads nothing of the registry | the merge base, where the document checks clean (`BASE-FAILURE.txt`); the five named below |
| `#1823.de7c0d5e` | `ac2-registry.test.mjs`: "the constraint registry's listing equals the merge base's byte for byte, on a build that still checks a document with no spring_chain clean" | The `registries` reply lists one registry named `constraint@1`, and its row's bytes equal the merge base's. A difference names each entry gone, added or changed and the byte where it differs. The two documents with no `spring_chain` check clean | the planted fix (below); any byte of the row moved; no `constraint@1`; a build that refuses every document |
| `#1823.de7c0d5e` | `ac2-registry.test.mjs`: "the constraint kit's results for spring_chain equal the merge base's byte for byte, and a build that drops spring_chain from the registry fails here, naming the kind, while it passes the first criterion" | The row's `spring_chain` entry equals the merge base's byte for byte; a difference names `spring_chain` and the part, its kit result or its kit fixture. On a build whose row holds no `spring_chain` it first judges the three documents as criterion 1's test does, and reads `INVALID` when they fail: that build isn't the planted fix. The two documents with no `spring_chain` check clean | the planted fix (below); one byte of `spring_chain`'s kit result or fixture moved; no `constraint@1`; a build that refuses every document |
| none | `judges.test.mjs`, five tests | The registry judges pass the merge base's own listing; fail it with the `spring_chain` entry taken out, naming the kind; fail it with one byte of that entry's kit result or of its kit fixture changed, naming the kind and which; pass a changed byte in another entry's kit result for `spring_chain`'s results; and fail a reply with no `constraint@1`. The refusal judge and the clean judge pass a right reply and fail each wrong one of criterion 1's row | a judge that passes a wrong reply |

Criterion 2 says what stays as it is, so its tests pass on the merge base, and each fails on the planted fix.

## The wrong programs

**Criterion 1.** The merge base is the one the issue names. The test also fails on each of these, each the work with
one fault:

| The wrong fix | What the test says |
|---|---|
| The refusal carries another code than `module_missing`, such as `unknown_kind` | `…has no error issue with the code module_missing: its errors are "unknown_kind" at "constraints/sway/kind"` |
| The issue names the constraint and not its `kind` field: its `path` is `constraints/<id>` | `no module_missing issue of … names the constraint's kind field, constraints/sway/kind: one is at "constraints/sway" with ids ["sway"]` |
| The refusal is made for every constraint, whatever its `kind` | `the same document with sway a follow_path, another of motion's kinds, doesn't check clean: its outcome is "refused", not presented` |
| Every document is refused | the line above, and the same for `the same document without its constraint` |
| The issue is at the `kind` field without `follow_stream`'s `ids` and `actual`: no ID, or an `actual` that isn't the kind | `the module_missing issue at constraints/sway/kind doesn't hold what follow_stream's holds, ids ["sway"] and actual "spring_chain"` |

It fails as well on a warning in place of the error, on an error issue beside an `outcome` of `presented`, and on a
`deep-show` that answers each call with nothing.

**Criterion 2.** The issue names one planted fix: the work with `spring_chain` dropped from `constraint@1`, which
still refuses the document as criterion 1 says. The job built none (no cargo), and its lines are the work's, so the
implementer adds, once the work exists:

- `tests/acceptance/1823/twins/drops-spring-chain/lines.json`, the wrong lines in the form `twinOverlay`
  reads (`{ "<repo path>": [{ "find": [lines], "wrong": [lines] }] }`, each `find` matching the work's file at one
  place; `tests/acceptance/3524/twins/` is an example). On the base the entry comes from `KINDS` in
  `crates/deep-canvas-motion/src/kit.rs`, which `module.rs` registers. There the twin would be two edits, each
  matching the base's file at one place (counted, not built): `pub const KINDS: [(&str, &[&str]); 10] = [` with its
  `10` made `9`, and the line `("spring_chain", &["chain.bake", "self.local"]),` taken out. The work's lines may
  differ.
- `tests/acceptance/1823/twins.json`: `{ "#1823.de7c0d5e": ["drops-spring-chain"] }`.

Both tests of `ac2-registry.test.mjs` hold `#1823.de7c0d5e` in their names, the key `twins.json` gives the twin
under. The proof lanes run on a tag's twins each test with that tag that didn't fail at its assertion on the merge
base; both pass there, so both run on the twin, and each must fail at its own assertion. They do, naming the kind and
the registry:

- `#1823.de7c0d5e: constraint@1 holds no entry spring_chain, which the merge base's listing holds`
- `#1823.de7c0d5e: constraint@1 holds no entry spring_chain, so the constraint kit gives no result for spring_chain; the merge base's is {"verdict":"PASS","entry":"spring_chain","rules":[…]}`

The lanes don't run criterion 1's test on the twin (it fails on the merge base), so "passes the first criterion" is
held inside the second test. If dropping the entry makes the check refuse the kind another way, that test reads
`INVALID`, saying why, and the twin proves nothing for it.

Shown without a build: `judges.test.mjs` fails the judges on the base's own listing with the entry taken out and with
one byte changed. The first run also ran both tagged files against stand-ins it kept in `<inputs>/scratch/`, the
base's `deep-show` with its replies rewritten: the fix passed all three tests; the planted fix passed criterion 1's
and failed both of criterion 2's with the two lines above; each wrong fix of the table failed criterion 1's with its
line; and a reply with no `constraint@1`, a kit result one byte off and a refused seal each failed criterion 2's.

## The recording

`merge-base-registry.json` holds the merge base's `constraint@1` row as `deep-show run` printed it in its reply to
`{"call": "registries"}`: `listing`, its 16,851 bytes as text (15 entries), with their `sha256`; `commit`, the base
above; `binary`, `deep-show` and the SHA-256 of the build it came from, the supplied debug build of the unedited base
with its default features; and `command`. It stands while the merge base's files under `crates/`, `vendor/`,
`Cargo.toml` and `Cargo.lock` are the recorded commit's. Once main is merged in and they aren't, `ac2-registry` reads
`BLOCKED`, naming `DEEP_1823_BASE`: a git checkout at `git merge-base HEAD origin/main` of this checkout, other than
this checkout, with no change under those four paths, holding its debug build at `target/debug/deep-show`. With it the
merge base's listing is printed in the same test as the change's.

A reader makes the recording again in a checkout of the merge base, and compares:

```sh
DEEP_BIN_DIR=<the merge base's debug build> node tests/acceptance/1823/record-merge-base.mjs <file to write>
```

A second recording at the base, from the supplied binary, gave the same file byte for byte.

## Readings where the issue is silent

The suite drives no surface the base lacks: `deep-show run`, its `deep show` and `registries` calls and the
`module_missing` issue are all there. `DEEP_1823_BASE` is this suite's own. Where the issue leaves a choice:

- **"Refused at check"** is read where #225's suite reads `follow_stream`'s refusal: `deep-show run`, `deep show` of
  a whole document with `include: ['issues']`. The reply's `outcome` is `refused` and its `issues` hold the error;
  another error issue beside it is no finding. "Checks clean" is `outcome` `presented` with no issue of severity
  `error`; a warning is allowed.
- **"Naming the constraint's `kind`"**, in the Scope "naming the constraint's `kind` field, as `follow_stream` is", is
  what `check_constraints` gives `follow_stream` on a build without the data module: `path`
  `constraints/<id>/kind`, `ids` the constraint's ID alone, `actual` the kind. No supplied binary shows that refusal
  live, so the shape is the source's.
- **"A `spring_chain` constraint on an item"** is a film of two `rect@1` items, `head` and `tail`, with one
  constraint `sway` whose `owner` is `tail` and whose `bones` are `['tail']`. It checks clean on the base.
- **"The constraint registry listing"** is the `constraint@1` row of the `registries` reply (#200), whole: the
  registry's own fields, its kit's rules, its planted entries and every entry.
- **"The constraint kit's results for `spring_chain`"** are that row's `spring_chain` entry, whole: its `kit` result
  (the verdict and each rule's), its `value.fixture` (the kit fixture the Scope names), and the entry's other fields:
  its name, reads, writes, origin, module and digest.
- **Fewest surfaces.** By the first run's probes the base names a `constraint@1` entry in five places: `registries`;
  `deep_kinds` with the op `search`, which names the entry and nothing of the kit; `resolve` with a `registry` and a
  `name`, one entry through a document's packs; `deep-show kinds --dump`; and a refused seal, which names the entry
  that fails its kit. `registry`, `kinds`, `schedule`, `fixtures`, `costs` and `kit` don't name `spring_chain`. Only
  `registries` holds the whole listing with each entry's kit result, so that one call holds both halves of
  criterion 2. (`resolve` and `--dump` are here by the first run's note and the base's source; the rest by its logs.)
- **"Byte for byte"** compares the printed bytes: `judges.mjs` cuts the row and the entry out of the reply's line by
  their place, and parses only to find them.
- **The build** is `deep-show` with its default features, the full build set. No other feature set was supplied.

## Not asserted

- The issue's `what` and `fix` texts, and which module the refusal says is missing: `follow_stream`'s names the data
  module, and the issue names none for `spring_chain`.
- That #165 lifts the refusal, the bake, and that the constraint draws nothing today.
- A rig's `springs`, which the design says expand into `spring_chain`; `spring_chain`'s other fields.
- `deep-motion`, which no test starts; a build without the data module.

## Not run

- Nothing on the work or on a built planted fix: neither existed, and the job builds nothing. The twin is not
  written.
- A file's own `cargo build` (every run here had `DEEP_BIN_DIR`), and `DEEP_1823_BASE` with a built merge base.
- The proof lanes, `affected.mjs`, `lanes.mjs`, `alone-lint.mjs` and a preflight. `lane.json`'s shape was held by hand
  to what `lanes-lists.mjs` and `lanes.mjs` read: its path, its keys and the first word of its `why`.

## What the implementer adds outside the seven files

- `twins.json` and `twins/drops-spring-chain/lines.json`, as above.
- Nothing outside this folder: no line in `scripts/lanes-lists.mjs` (the folder is alone by its own `lane.json`, with
  no timed or slow file) and none in a `Cargo.toml` (the suite holds no Rust test).

## What the base does

`BASE-FAILURE.txt` has each file's run at the base: criterion 1's test fails at its own assertion, saying the
document checks clean, and criterion 2's two tests and the five judge tests pass.
