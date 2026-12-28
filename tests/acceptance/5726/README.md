# Acceptance tests for #5726: a dry run answers as the show does, whatever was shown before

Written first and blind, at base commit `9be50aab47` (origin/main), from issue #5726, the two design sections it links
(`docs/canvas-primitives.md`: Document envelope, Revision) and the base. The implementing agent does not edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Read this first.** The suite has not run at the base: it waited from minute 13 of this job to minute 30 and got no
throttle grant, so every criterion is INCONCLUSIVE as a run, and there is no `BASE-FAILURE.txt`. What the tables below
say of the base was read by a probe: `helpers.ts`'s own judges, with only the build step and the `vitest` import
replaced, on a `deep-show` built from `15d8bd24ee`, a parent of the base commit. `crates/deep-show` is the same in both;
some crates it draws through are not. Run the suite at the base once a grant comes.

## How to run

On macOS, from the repo root, with `node_modules` installed (`npm ci --ignore-scripts`):

```sh
node scripts/throttle.mjs test --wait 20 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5726 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5726/tsconfig.json
```

The suite builds `deep-show` with `cargo build --locked --bin deep-show` (`CARGO_INCREMENTAL=0`,
`CARGO_PROFILE_DEV_DEBUG=0`, `CARGO_TARGET_DIR` honored) and runs a copy of it from a temporary folder, so it runs alone
(`lane.json`). Its 3D documents draw on the Metal device.

## Criterion to tests

IDs are `#5726.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed. `twins.json`
maps each criterion to its planted names.

| Criterion | ID | Test in `dry-run.test.ts` | Wrong programs it fails on |
|---|---|---|---|
| AC1 a role only the document's own look has | `#5726.aba3c225` | flat and 3D, as the first call and after a document whose look lacks the role: `checked`, the show's issues, the show `presented` | the base, `dry_run_in_held_look` |
| AC2 a role the document's own look lacks | `#5726.192d5683` | flat and 3D, after a document whose look has the role: `refused`, the show's issues, the show `refused` | the base, `dry_run_in_held_look` |
| AC3 a show after a dry run | `#5726.a376101b` | flat and 3D, two documents that name no look, shown with and without a dry run before them: one outcome, one list of issues, one snapshot hash | `dry_run_keeps_look` (the base passes) |
| AC4 the planted twins | `#5726.08059f8a` | each twin fails every case of its criteria | the base: it knows neither name, so the test stops at `BLOCKED` |

What the probe read:

- **AC1.** All four dry runs `refused`, `role_unresolved` on the flat document and `ref_unresolved` on the 3D one; all
  four shows `presented` with no issue.
- **AC2.** Both dry runs `checked` with no issue; both shows `refused`.
- **AC3.** All eight cases the same with and without the dry run. With the dry run replaced by a show of the same
  document, which leaves its look with the hub as `dry_run_keeps_look` would, all eight differ: the `accent` documents
  in their snapshot, the `moss` documents in their outcome.
- **AC4.** Both names answer `{"ok": false, "code": "bad_input"}`, which the tests read as `BLOCKED`.

## Surface choices

1. **The call** is `deep-show run`'s `deep_show` with `include: ["issues", "pixels"]`, and `dry_run: true` for a dry run.
   Each case is a scenario of its own, with a hub of its own. The dry run and the show it is held to are the last two
   calls, of one document under one doc ID.
2. **The looks** are two copies of `crates/deep-canvas-marks/looks/clean.json`, each with one palette color and one role
   of its own (`mossy` has `moss`, `ferny` has `fern`) that `accent` also takes.
3. **The same issues** is the whole `issues` list, field for field and in order.
4. **AC2** also holds the show's refusal to the code the issue measured: `role_unresolved` on the flat document and
   `ref_unresolved` on the 3D one.
5. **AC3's later documents** name no look. One is filled in `accent`, which every look has: it is presented, and its
   snapshot shows which look the hub holds. The other is filled in `moss`, which only the dry run's look has: it is
   refused. Both run with nothing shown before, where the hub holds the built-in look, and after `ferny` was shown, so
   a hub that goes back to the built-in look after a dry run fails too.
6. **A twin** must fail each case, not only one, and for the dry run's own answer: a show that answers otherwise than the
   criterion says stops the test.

## Files

- `helpers.ts`: the build, the looks, the documents, the scenario and each criterion's judge, which takes a planted name.
- `dry-run.test.ts`: the five tests.
- `lane.json`, `tsconfig.json`, `twins.json`.
