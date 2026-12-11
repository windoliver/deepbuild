# Acceptance tests for #1724, criterion 2: the scene run's claim is judged by its three document checks alone

Written blind at base `a636fdc718` from issue #1724, the design sections `node scripts/design-section.mjs --issue 1724`
prints and canvas primitives' "Geometry audit: scenes", by a job that saw no implementation. The implementing agent does
not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| The claim's verdict is PASS from the three checks' runs alone, and a planted twin of the document with an item floating 0.2 m above the slab makes `geometry.audit` FAIL and the verdict FAIL, naming the item. | `#1724.49880eed` | `verdict.test.ts`: the resting scene (PASS) and its planted twin (FAIL) | a verdict made before or without the three runs; a check other than the three judging the claim; an audit of revision 1 rather than the claim's revision 2 (the twin's crate floats only after the patch); a FAIL that doesn't name `crate` |

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-hook
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1724-redraft-ac2 --no-file-parallelism --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/1724-redraft-ac2/tsconfig.json
```

The tests build nothing; a missing build fails them `BLOCKED`, naming it (#1723's `prerequisites`). No network, no
model, no paid call. Each test starts its own hub in a temp HOME (#322's `makeWorld`, `startHub`), with no world file,
no plant and no handed definition, and stops only what it started, by PID.

## The run, fixed in the test

A stand-in Claude Code session (#1723's `Session`: hooks through deep-hook, `deep mcp` its child) types a prompt, then
calls only the `deep` server's tools:

1. `deep_evidence` of `assets/Box.glb` (the Khronos Box sample pinned in `tests/acceptance/1729/fixtures/`) and of
   `assets/physical_neutral.json` (studio@1's look, `packs/studio-1.0.0/looks/`), both copied into the repo folder.
2. `deep_show` of a whole revision of doc `01JB1724A00000000000000002`: camera, sun, sky, an 8 × 0.2 × 8 m `slab` (top at
   0.2 m), a 0.6 m `crate` resting on it, a `composites.tower@1` recipe and the Box model as `mesh.asset@1`, both
   standing on the slab, in look `physical_neutral@1`.
3. `deep_show` of a patch moving `crate` 1 m along the slab (revision 2). In the planted twin the same patch also raises
   it 0.2 m, so only the claim's revision has the crate floating.
4. `deep_claim` with every field null, then `deep_run` of each spec check for that claim, then Stop.

## Contracts the implementation must provide

1. **The spec**, `.deepbuild/done.yaml` at the base commit, in #1723's form (`claims.done.checks` and one entry per
   check with `kind`, `doc`, `input`): `scene-valid` (`document.validate`, input `{}`), `scene-audit` (`geometry.audit`,
   `{"scope":"scene","support":{"floating":["slab"]}}`) and `scene-determinism` (`document.determinism`, `{}`).
2. **No definition handed.** `DEEP_HUB_TEST_DRAFTS` lists none, so the prompt's task waits for one (ask-tasks: "a claim
   meanwhile is judged on the repo's spec"). The claim made by `deep_claim` is judged on the spec's three checks, and no
   other check runs on it.
3. **Trust without `you`.** The project is trusted by Claude Code's own workspace trust (`projects[<repo>].
   hasTrustDialogAccepted` in the temp HOME's `.claude.json`), not by #348's answer, so the record holds no event by
   `you` (criterion 3).
4. **Assets through the agent's tools.** `deep_evidence {path, kind, origin: null}` stores the file in the hub's evidence
   store and answers its `sha256`; `deep_show` reads the `mesh.asset@1` item's `sha256` and the document's
   `look: {asset: "physical_neutral@1"}`, listed in `assets` by hash, from that store.
5. **The document's form**: `packs: ["deepbuild/composites@1.0.0"]`, `requires.modules` `scene3d` and `building`. The
   whole revision is answered `presented`; the patch (JSON text `{patch: <ULID>, doc, base: 1, reason, ops: [{op: "set",
   id: "crate", path: "items/crate/at/pos", value}]}`) is answered `applied` at `rev` 2.
6. **deep_claim and deep_run**: `deep_claim` answers `claim: "claim:<id>"`; `deep_run {check, claim}` for each name is
   answered without `isError`.
7. **The record** (`events.read`): `run.started` with `data.claim` the claim and `data.check` holding the entry's name;
   `run.finished` with the same `data.run`, `data.outcome` `passed` or `failed`, `data.evidence` hashes in
   `<hub root>/evidence`; `verdict.made` on the claim with `data.outcome`. The twin's audit run names `crate` in its
   finish or its evidence, and its FAIL verdict names `crate` in its data.
8. **The clean scene passes all three checks**: lights, camera and sky aren't solids to the audit, and the tower's
   derived parts, the crate and the model rest on the slab with no overlap past the default tolerance.

## Not covered here

The render-backs, `deep_kinds`, `visible` boxes and readings (criteria 1 and 5), asks (criterion 3), the game run
(criterion 4).
