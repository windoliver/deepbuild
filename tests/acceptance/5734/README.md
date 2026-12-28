# Acceptance tests for #5734: an export of a flat document draws in the look its document names

Written first and blind, at base commit `f3fcdbd234`, from issue #5734 (its report, its two scope lines, its two
acceptance criteria and its proof), the design sections it links (`docs/canvas-primitives.md`: Export; Render-back) and
the base, by a job that never saw an implementation. The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Read at the base, for call shapes and facts and never for an expected value: `crates/deep-show/src` (`main.rs`'s
scenario and its `planted`; `time.rs` and `export.rs`, the `export` call; `export/run.rs`; `kit/lease.rs`;
`scene3d/look.rs`), `crates/deep-codecs/src/export.rs` (a PNG sequence's frame names),
`crates/deep-canvas-marks/looks/clean.json`, `scripts/proof-change.mjs` (`criterionId`), and the suites `5728`, `5726`,
`5715`, `1042` and `1163`.

## Run it

On macOS, from the repo root, with `node_modules` installed:

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 40 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5734 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5734/tsconfig.json
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`, `CARGO_TARGET_DIR` honored) and copies it to a
temporary folder; the first line above only makes that build quick. It then starts `deep-show run` once for each order
of calls, 8 times in all, 7 of them with an export. Vitest may write `node_modules/.vite/` under `--root`; delete it.

An export draws under the machine's one GPU lease and waits for it as long as another process holds it. Each
`deep-show run` is given 45 minutes; one that doesn't answer in them reads BLOCKED, never a pass. Each test is given
3 hours.

## Criterion to tests

IDs are `#5734.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`), computed from the live issue.

| Criterion | ID | Test in `export-look.test.ts` | Wrong programs it fails on |
|---|---|---|---|
| AC1 with two flat documents shown in looks that give one role two colors, a `png_seq` export of the first has the same frame bytes as with the second never shown; the merge base gives other bytes | `#5734.8e98f551` | Three scenarios: show the first and export it; show the second and export it; show the first, show the second, export the first. The third export's `000000.png` has the bytes of the first's | the base; `export_in_held_look`; a hub that draws the first document's export after the second in neither look |
| AC2 planted twin: an export drawn in the look the hub holds fails the first criterion | `#5734.8190fd91` | AC1's three scenarios under `planted: "export_in_held_look"`. The third export's `000000.png` has the bytes of the second document's export | a plant that changes nothing, one that breaks another thing, and one `deep-show` doesn't know (BLOCKED) |
| Scope, second line: an export doesn't change the look another document is checked or drawn in | none | `scope`: show the first, show the second, export the first, show a third that names no look. The third has the outcome, issues and snapshot hash it has without the export | a hub that takes the first document's look for the export and leaves it there |

`twins.json` maps each criterion ID to the planted name its twin uses.

## The surface

| What | How |
|---|---|
| A show | `{"call": "deep_show", session, doc, document, t: "0s", size: [320, 240], include: ["issues", "pixels"]}` on one line of `deep-show run`, each document in a visible panel of its own |
| An export | `{"call": "export", doc, out, range: {still: {t: 0}}, video: {codec: "png_seq"}}`, after the document was shown; `out` is a fresh folder for each scenario |
| Its frame bytes | the SHA-256 of the file `000000.png` the export writes under `out`, read only when the reply's `outcome` is `exported` |
| The documents | `figure`s of 320 × 240 with one `rect@1`, `leaf`, filled in the role `moss`; the first names the look `moss-gold`, the second `moss-blue`, the third no look |
| A look | `look: {asset: "<id>@1"}`, `assets.<id>.sha256`, and the look's bytes in the scenario's evidence store under that hash |
| **The planted program** | the scenario's `"planted": "export_in_held_look"`, where an export is drawn in the look the hub holds. The base answers it `{"ok": false, "code": "bad_input"}`, which reads BLOCKED |

Each look is the clean look under its own ID with the role `moss` added: `#f0d070` in `moss-gold`, `#b0c8f0` in
`moss-blue`. These are 5728's looks.

What reads BLOCKED, and never a pass: a document with a look that isn't presented with one snapshot and no error; an
export of a document shown alone that writes no `000000.png`; the two documents' exports, each shown alone, with equal
bytes (then nothing tells the two looks apart); in `scope`, the export not `exported`; and a `deep-show run` that answers
no line for each call, or not at all in 45 minutes.

## At the base

The suite ran once at the base, under a test grant, on 14 December 2026 (`BASE-RUN.txt`): 21 s from the command to its
exit, with the GPU lease free and `deep-show` already built (4 min 50 s under `scripts/lease`).

| Test | At the base |
|---|---|
| AC1 | fails: the first document's export after the second was shown has the second document's frame |
| AC2 | BLOCKED: `{"ok": false, "code": "bad_input"}` for `export_in_held_look` |
| `scope` | passes: the base changes no look for an export |

A probe that plays the same scenarios outside Vitest read the frames: the first document exported alone `4de556fca0`,
the second alone `2a410ebd73`, the first after the second `2a410ebd73`. The document that names no look is drawn
`4de556fca0` when the hub holds `moss-gold` and `2a410ebd73` when it holds `moss-blue`, so `scope` can fail.

## Readings, where the issue leaves a choice

1. **Frame bytes** are the bytes of the file `000000.png`, the frame the issue's table names, compared by SHA-256. No
   hash is written down here: each is compared with the same export in another scenario.
2. **"As with the second never shown"** is the scenario with the second document left out: show the first, export it.
3. **The twin's wrong answer** is the second document's frame, read from the second document's own export, so a plant
   that breaks the export some other way does not pass as the twin.
4. **The export's call** is the smallest the base takes: a still at `t` 0, the document's own size, no session, no
   `frame_rate` (60 fps by default). `svg`, `pdf` and `exr_seq` are left out, as the issue found they give no reading.
5. **The scope's first line** ("a document that names no look draws in the look the hub holds, as today") has no test
   here: the criteria name only documents with looks of their own.

## Files

`helpers.ts` (the looks, the documents, the scenarios and what each reads), `export-look.test.ts` (the three tests),
`twins.json`, `lane.json`, `tsconfig.json`, `BASE-RUN.txt` (the run at the base).
