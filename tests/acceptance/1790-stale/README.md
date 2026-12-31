# Acceptance tests for #1790, criteria 9 to 11: outputs made from an input that changed

Written first and blind, from the body of issue #1790 as it stood on 2026-12-31, `docs/canvas-primitives.md` (Patch;
Revision; Carried state: the cache manifest), AGENTS.md and base commit `3cbfd06126` (main), which holds criteria 1 and
2 and nothing of `made_from`, `derived_stale` or `stale`. Nothing was run on the drafting machine: no build, test, type
check or lint. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| Criterion | ID | File |
|---|---|---|
| 9: "In `closure.scene` the stub job's mesh lists 1 `made_from` entry. …" | `#1790.5f2b0cc7` | `stale-output.test.ts` |
| 10: "A new fixture `closure.chain` holds three stub jobs in a row …" | `#1790.ec3fc661` | `chain.test.ts` |
| 11: "In `closure.scene`, swapping the first bytes back after the swap …" | `#1790.5ba580a2` | `swapped-back.test.ts` |

**These tests don't prove any of the three criteria whole.** The clauses under Blocked have no test.

## Blocked: clauses with no named surface

- **The swap as a patch, and the reply's `stale: [{entry, job}]` (criteria 9 and 10: "the patch's reply lists 1 job",
  "lists 3 jobs in order", "2 after", "0 after").** At the base a patch op reaches only items (`op_path` in
  `crates/deep-canvas/src/document/apply.rs`: "a patch reaches only items"), and the design's path sections hold no
  `assets`, so no patch can change an asset record's `sha256`. Question: which call swaps an asset record and enters a
  job's new output, a new patch op (its op and path) or a whole `deep_show` revision, and does that call's reply carry
  `stale`, with `job` holding which value?
- **"a second pass starts 0 processes" (criterion 10).** Question: what is the second pass (which call), and which field
  of its reply counts the processes it started?
- **"with 0 job runs" (criterion 11).** `deep-show run` takes finished `scenario.jobs` replies and reports no count of
  job runs. Question: which reply field counts the job runs?

## What stands in for the patch

Scope says `document.closure` raises `derived_stale` "when the revision holds that asset under another hash". The tests
bring that revision about by the one existing surface that can change an asset record: a second whole revision through
`deep_show` (design: Revision). Each test title says "revision" or "swapping", never that a patch did it. If the answer
names a patch op, the swap in these tests is redrafted with it.

## Run them

```sh
npm ci                          # once, if node_modules is missing: the export runs its gltf-validator
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/1790-stale --no-file-parallelism
npx tsc -p tests/acceptance/1790-stale/tsconfig.json
```

They run on Linux. `lane.json` runs the suite alone. Each file builds `deep-show` twice through `../579/helpers.ts`'s
`useShows`, with `full` and with `full,<planted feature>`. Nothing is timed.

## The surfaces read

One `deep-show run` a test. For each revision in turn: `deep_show` with the whole document, `verdict` on a claim whose
one requirement is `{kind: "document.closure"}`, and `export` of a still as glTF into that revision's own folder.

- `made_from` is read from the `job_output` entry of the listing the show reply's `closure` names.
- A stale output is an issue of the `document.closure` row with `code` `derived_stale` and, beside it, the fields Scope
  gives: `entry`, `input`, `was`, `now`.
- "Writes 0 files" is an export folder with no file in it and an outcome other than `exported`; "completes" is
  `exported` with `scene.glb` in the folder.

`closure.scene` is `../1790/fixture.ts`'s. Its swap puts another 1 MiB box mesh in the `src_mesh` record and in the item
that names those bytes by hash. `closure.chain` (`fixture.ts`) is a source mesh and three outputs, `first_mesh`,
`second_mesh` and `third_mesh`, each with `made_by.input` naming the one before by asset ID, all four drawn, with done
`scenario.jobs` replies for the outputs before and after the swap.

## The planted checks (Cargo features of `deep-show`, each built with `full`)

| Feature | Criterion | Wrong program |
|---|---|---|
| `test-closure-check-reads-back-only` | 9 | The check, and the export's gate on it, test only that every listed entry reads back whole. |
| `test-closure-check-direct-inputs-only` | 10 | The check compares only an output's direct inputs with the hashes the revision holds. |
| `test-closure-check-stores-stale-flag` | 11 | The check stores a stale flag when the swap lands and reports it from then on. |

## What this job assumed

- `entry` names the output by its asset ID or its hash, as text or as an object's `name` or `sha256`; `input` holds the
  input's asset ID; `was` and `now` are the bare hashes.
- `document.closure`'s own result on a stale revision is not asserted, since the issue doesn't give it. With the first
  bytes back it reads PASS, as on the listing of criterion 1.
- `derived_stale` is the issue's whole `code`, with no `document.` prefix.

## Where each test fails at the base

- Each first test: the row for `document.closure` has no `derived_stale` issue after the swap; criterion 9's also lacks
  `made_from`, and its export after the swap writes `scene.glb`.
- Each planted test: the feature doesn't exist, so it fails at `deep-show builds with --features full,…`.
- Read, not run: that the base exports these documents as glTF. A refusal there fails criterion 9 at `closure.scene
  exports before its source is swapped`, which would be the fixture's fault, not the criterion's.
