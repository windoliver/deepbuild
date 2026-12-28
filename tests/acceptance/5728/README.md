# Acceptance tests for #5728: a patch and a flat render-back use their own document's look

Written first and blind, at base commit `b8b1a69ded`, from issue #5728 (its report, its scope and its four acceptance
criteria), the design sections it links (`docs/canvas-primitives.md`: Document envelope; Patch) and the base, by a job
that never saw an implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding).

Read at the base, for call shapes and facts and never for an expected value: `crates/deep-show/src` (`main.rs`'s scenario,
its calls and its `planted`; `scene3d/look.rs`; `shared/minted.rs`; `shared/calls.rs`; `hub/revise.rs`),
`crates/deep-canvas-marks/looks/clean.json`, `scripts/proof-change.mjs` (`criterionId`), and the suites `5715`, `1719`,
`1721`, `1401` and `2133`.

## Run it

On macOS, from the repo root, with `node_modules` installed:

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 40 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5728 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5728/tsconfig.json
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`, `CARGO_TARGET_DIR` honored) and copies it to a
temporary folder; the first line above only makes that build quick. It then starts `deep-show run` once for each order of
calls, 20 times in all. Vitest may write `node_modules/.vite/` under `--root`; delete it.

## Criterion to tests

IDs are `#5728.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`), computed from the live issue.

| Criterion | ID | Test in `own-look.test.ts` | Wrong programs it fails on |
|---|---|---|---|
| AC1 a flat document and a 3D one, each with an item in a role only its own look has, take a patch to that item's name after another document was shown in a look without the role | `#5728.a93659df` | For each kind: show the first, show the second, dry-run the patch, send the patch. Both answer `applied` | the base; `patch_in_held_look`; a hub that gets only one kind right; one that gets the patch right and not its dry run |
| AC2 a patch that fills an item in a role the document's own look lacks is refused after a document whose look has the role was shown | `#5728.f9584a4f` | For each kind: show the first, show the second, send the patch. It is refused at the leaf's fill, with `role_unresolved` (flat) or `ref_unresolved` (3D) | the base; `patch_in_held_look`; a hub that lets any role through |
| AC3 a render-back of the first of two flat documents has the same snapshot as with the second never shown, before a patch to it and after one | `#5728.60f1c0eb` | Show the first, show the second, render back; the same with a patch to the first before the render-back. Each snapshot hash is the one the same calls give without the second document | the base; `render_back_in_held_look`; a hub that draws right only until a patch, or only after one |
| AC4 planted twins: a patch checked in the held look fails the first two criteria, and a flat render-back drawn in it fails the third | `#5728.477608c9` | Two tests run the scenarios and readings of AC1 to AC3 under each planted name and hold the wrong answer in every case | a plant that changes nothing, one that breaks another thing, and one `deep-show` doesn't know (BLOCKED) |
| Scope, third line: neither call changes the look another document is checked or drawn in | none | `scope`: show the first, show the second, patch the first, render it back, show a third that names no look. The third has the outcome, issues and snapshot hash it has without the patch and the render-back | a hub that takes the first document's look for either call and leaves it there |

The `scope` test passes at the base, which changes its look for neither call.

## The surface

| What | How |
|---|---|
| A show | `{"call": "deep_show", session, doc, document, t: "0s", size: [320, 240], include: ["issues", "pixels"]}` on one line of `deep-show run`, each document in a visible panel of its own |
| A patch | `{"call": "deep_show", session, doc, patch: {patch, doc, base: 1, reason, ops: [{op: "set", id: "leaf", path, value}]}}`, by the session that showed the document; its dry run has `dry_run: true` in the patch |
| A render-back | `{"call": "render_back", session, doc, t: 0, rev, size: [320, 240]}`: revision 1, or revision 2 after the patch |
| The flat document | one `rect@1`, `leaf`, filled in one role |
| The 3D document | one `mark.box@1`, `leaf`, filled in one role, a camera and a sun; it binds no status |
| A look | `look: {asset: "<id>@1"}`, `assets.<id>.sha256`, and the look's bytes in the scenario's evidence store under that hash |
| **The planted programs** | the scenario's `"planted"`: `patch_in_held_look`, where a patch is checked in the look the hub holds, and `render_back_in_held_look`, where a flat render-back is drawn in it. The base answers both `{"ok": false, "code": "bad_input"}` |

Each look is the clean look under its own ID. `moss-gold` adds the role `moss` as `#f0d070`, `moss-blue` adds it as
`#b0c8f0`, and `no-moss` adds nothing; a leaf in a look without the role is filled in `muted`. Both colors are more than
0.1 in OKLab from every status color of both themes, so the status guard takes them.

A document with a look that isn't shown with one snapshot and no error reads BLOCKED: without it nothing after it says
anything. So does a first document whose render-back has the second one's picture before the second is ever shown.

## At the base: not run

**This suite has not run at the base.** Its cold build of `deep-show` at `b8b1a69ded` didn't finish in the job's
30 minutes and was stopped, so there is no `BASE-FAILURE.txt`. In its place each test's scenarios were played by hand, through
the functions of `helpers.ts` and outside Vitest, on a debug `deep-show` built earlier from `2af6756ebd`, an ancestor of
the base. They read, on 14 December 2026:

| Scenarios | Reading | So the test |
|---|---|---|
| AC1, flat and 3D | the patch and its dry run are `refused`, with `role_unresolved` (flat) and `ref_unresolved` (3D) at the leaf's role, as the issue measured | fails |
| AC2, flat and 3D | the patch is `applied` | fails |
| AC3, before a patch and after one | the render-back has the picture of the second document's look | fails |
| AC4, each planted name | `{"ok": false, "code": "bad_input"}` | reads BLOCKED |
| `scope`, flat and 3D | `presented`, no issue and one snapshot hash, with the two calls and without them | passes |

Every document with a look was presented. With the second document left out, the AC1 patch and its dry run are
`applied`, the AC2 patch is refused with the code and path the test asks for, and the render-backs at revisions 1 and 2
have the show's own hash. The document that names no look has another hash when the hub holds `moss-gold` than when it
holds `moss-blue`, so `scope` can fail.

## Readings, where the issue leaves a choice

1. **The dry run** is held with the patch in AC1: the issue says it is wrong in the same way, and the Patch section says
   a dry run returns the patch's outcome.
2. **The refusal's code** is the one the issue's table gives for a role the look lacks, one for each kind, at a path under
   `items/leaf/params/paint/fill`.
3. **The snapshots are compared by hash** with the same calls in a scenario where the second document is never shown. No
   hash is written down here.
4. **AC3's second case** renders back the revision the patch made. The patch changes only the leaf's name.
5. **A document that names no look** is only shown, in `scope`. That a patch to one is still checked in the look the hub
   holds, as the scope's first line says, has no test here.

## Files

`helpers.ts` (the looks, the documents, the scenarios and what each reads), `own-look.test.ts` (the six tests),
`twins.json`, `lane.json`, `tsconfig.json`.
