# Acceptance tests for #1724, criterion 2 (blind redraft ac2b)

Written blind at base a636fdc718 from issue #1724, its design sections and the base's earlier suites. It covers one
criterion, `#1724.49880eed`:

> The claim's verdict is PASS from the three checks' runs alone, and a planted twin of the document with an item
> floating 0.2 m above the slab makes `geometry.audit` FAIL and the verdict FAIL, naming the item.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-hook
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-show
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1724-redraft-ac2b --no-file-parallelism --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/1724-redraft-ac2b/tsconfig.json
```

A missing build fails the test `BLOCKED`, naming the command (#1723's `prerequisites`). No model, no network, no paid
call. Every process runs in a temporary HOME (#322's `makeWorld`); the hub has no world file, no plant and no seam.

## Criterion to tests

| Test | What it proves | Wrong programs it fails on |
|---|---|---|
| `ac2.test.ts` first test | The session shows a lit scene of first-party kinds (camera, sun, a slab, a crate) as a whole revision, patches the crate 0.5 m along the slab, saves the scene file, claims with `deep_claim {}` and runs `deep_run` for each of the three spec checks. Each `deep_run` answers `passed`; the claim's runs in the record are only those three checks, each finished `passed`; the claim's last verdict is PASS. | a hub that leaves a claim whose requirements name spec checks pending or INVALID; one that runs any other check on the claim; one that never passes a claim made through `deep_claim` |
| `ac2.test.ts` second test, the planted twin | The same run, but the patch lifts the crate 0.2 m above the slab. `deep_run scene-audit` answers `failed`; every recorded run of `scene-audit` on the claim finished `failed`; its evidence names `crate` with `geometry.floating`; the claim's last verdict is FAIL and its data names `crate`. | a hub that audits the first revision instead of the claim's (the patched one); one that records no issues as evidence; one that passes the claim over a failed run |

## Contracts the implementation must provide

1. **A definition requirement judged by a spec check, by name.** The prompt's handed definition (`DEEP_HUB_TEST_DRAFTS`,
   as #322 hands one) holds three requirements whose `check` is the name of a spec entry in `.deepbuild/done.yaml`:
   `scene-valid`, `scene-audit`, `scene-determinism`. Each such requirement is covered by that spec check's run, so the
   claim's verdict rests on the three spec runs alone. The base covers a requirement only by a drafted check file; this
   is the smallest way for a claim on a locked task to be judged by its spec's document checks and nothing else.
2. **The spec's three document checks** (#1723's entry shape: `kind`, `doc`, `input`):
   - `scene-valid`: `document.validate`, input `{}`;
   - `scene-audit`: `geometry.audit`, input `{"scope":"scene","support":{"floating":["slab","cam","sun"]}}`;
   - `scene-determinism`: `document.determinism`, input `{"at_times":["0s"],"compare":"same_machine"}`.
3. **`deep_show` patch on the agent's own document.** `deep_show {doc, patch}`, the patch as JSON text
   `{patch, doc, base, reason, ops: [{op: "set", id: "crate", path: "items/crate/at/pos", value}]}`, answers
   `outcome: "applied"` at `rev` base + 1 (#1721's shape).
4. **`deep_claim {}`** claims the prompt's open task and answers `{claim: "claim:<id>"}`.
5. **`deep_run {check, claim}`** of each spec check answers `outcome` `passed` or `failed` once the run finishes, and
   runs the check on the revision current when the claim was made (the patched one).
6. **The record**: `run.started` with `data.claim` and `data.check` (the entry's name), `run.finished` with
   `data.outcome` and `data.evidence` (hashes in `<hub root>/evidence`, one holding the audit's issues with `code` and
   `ids`), and `verdict.made` with `data.outcome`; a FAIL's data names the failing item.

## Choices a redraft may revisit

- **The document** is the smallest real lit 3D scene of first-party kinds (camera, sun, slab, crate). The scene run's
  pack recipe, glTF model and `studio@1` look are criterion 1's surface; none of them changes the geometry audit's
  answer about the crate, so this criterion's document leaves them out.
- **"From the three checks' runs alone"** is read as: the claim's recorded runs are only the three spec checks', each
  passed, and its verdict is PASS. The scene file the session saves is the definition's deliverable, read by the
  validity gate, not a check.
- **"Naming the item"** is the verdict's data holding `crate` as a word, and the audit's evidence holding `crate` with
  `geometry.floating`.
- The slab, camera and sun are declared floating in the audit's input; only the crate must rest on something.

## Files

- `helpers.ts`: the criterion's ID, the scene and its patches, the spec entries, the handed definition, the world, and
  the session's calls; reuses `../322/helpers.ts` and `../1723/helpers.ts`.
- `ac2.test.ts`: the PASS run and its planted twin.
- `criteria.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
