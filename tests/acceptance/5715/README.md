# Acceptance tests for #5715: a look that can't be resolved is answered for itself

Written first and blind, at base commit `d4164943b0` (origin/main), from issue #5715 (its report, its scope and its three
acceptance criteria), `docs/canvas-primitives.md` (Look `look@1`; The status-color rule; Status binding; Status guard;
Writer layer; Render-back), `docs/technical-design.md` (the MCP tools, the issue shape) and the base, by a job that never
saw an implementation. The issue links no design section. The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Read at the base, for call shapes and facts and never for an expected value: `crates/deep-show/src` (`scene3d/look.rs`,
`hub.rs`, `snapshot.rs`, `main.rs`'s scenario and its `planted`), `crates/deep-canvas-marks/src/look.rs`
(`resolve_in`, `Refusal`), `looks/clean.json`, `scripts/proof-change.mjs` (`criterionId`), and the suites `382`, `388`,
`464`, `1003`, `1719` and `5294`.

## Run it

On macOS, from the repo root, with `node_modules` installed:

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 40 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5715 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5715/tsconfig.json
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show`, `CARGO_TARGET_DIR` honored) and copies it to a
temporary folder; the first line above only makes that build quick. It then starts `deep-show run` seven times. Vitest
may write `node_modules/.vite/` under `--root`; delete it.

## Criterion to tests

IDs are `#5715.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`), computed from the live issue.

| Criterion | ID | Test in `look.test.ts` | Wrong programs it fails on |
|---|---|---|---|
| AC1 the document in a look whose `stale` and `idle` are 0.06 apart gets the same issue shown first and shown after another document: at `look/asset`, naming `stale`, `idle` and their distance; no issue names an item's role | `#5715.b7d0ba8e` | Two scenarios: the document alone, and the document after another. Each reply has an issue at `look/asset` holding both states and their distance; no issue of either names an item's role; the two replies' issue lists and outcomes are equal | the base; `keeps_last_look`; a hub that reports only that the look is refused; one that adds the look's issue beside the floor's |
| AC2 a look refused for a label's contrast, and one refused for a font the build doesn't ship, each get an issue at `look/asset` that names the state or the font | `#5715.dfbd513d` | The document shown first in each look: an issue at `look/asset` naming `inconclusive`, and one naming `marginalia` | the base; a hub that carries only the status pair's facts; one whose issue says `font_unshippable` with no font |
| AC3 planted twin: a hub that keeps the last document's look fails the first criterion | `#5715.ca2003bf` | AC1's own scenarios and check under `planted: "keeps_last_look"`: the check must fail, on an item's role named or on two replies that differ | a plant that changes nothing, and one `deep-show` doesn't know (BLOCKED) |

## The surface

| What | How |
|---|---|
| Showing a document | `deep-show run`, one scenario line in, one answer line out: `calls` of `{"call": "deep_show", session, doc, document, t: "0s", size: [320, 240], include: ["issues", "pixels"]}`, each document in a visible panel of its own |
| Shown first | a scenario whose only call is that one |
| Shown after another document | a scenario whose first call shows another document (its own ID) in a look that resolves and has the same role names, and whose second shows the document |
| The document | a lamp and a floor (`mark.box@1`, fills in the roles `lamp` and `floor`), a camera and a sun; `status_bindings` binds `items/lamp/params/paint/badge` to a verdict, whose state the scenario's `record` gives as `pass` |
| Its look | `look: {asset: "<id>@1"}`, `assets.<id>.sha256`, and the look's bytes in the scenario's evidence store under that hash |
| What is read | each reply's `issues` and `outcome`; of the control's reply also `snapshots` and `notices` |
| **The planted program** *(chosen)*: `keeps_last_look` | the scenario's `"planted": "keeps_last_look"`, the field `deep-show run` already reads its module plants from (as `render_back_drops_look`, #1719). Under it a document whose look can't be resolved leaves the hub the look it has, the built-in one or the last document's, and the document is checked and evaluated in it, as the base does; nothing else changes. At the base the name is unknown: `{"ok": false, "code": "bad_input"}` |

## The looks

One look, `porch-one`, resolves: the clean look's light status colors on a white ground, four roles (`ground`, `ink`,
`floor`, `lamp`), one shipped font, the same in both themes. The other three each change one thing of it, and
`brokenRules` in `helpers.ts` computes every status contrast, label contrast, status pair, role distance and font file
and stops the test as BLOCKED when a look breaks anything but the rule it is for.

| Look | Change | What it breaks |
|---|---|---|
| `porch-two` | `stale` `#326c6f` | `stale` and `idle` (`#636464`) are 0.0599 apart in OKLab, under `min_distance` 0.1 |
| `porch-three` | `inconclusive` `#c8509a` | a label on it keeps 4.14:1 in the ground and 4.07:1 in the ink, under 4.5:1; it keeps 3:1 on the ground |
| `porch-four` | a font `marginalia`, family `Marginalia`, file `Marginalia-Regular.ttf` | no such file among the fonts the build ships |

**The control.** The same document in `porch-one` must be presented with one snapshot, no error issue and no
`snapshot_blank` notice. It is AC1's other document, and a run of its own in AC2. A control that isn't drawn reads
BLOCKED, never a pass and never the criterion's failure.

## Readings, where the issue leaves a choice

1. **Where a fact sits.** The path `look/asset` is exact. The states, the distance and the font are looked for anywhere
   in that one issue (`code`, `actual`, `what`, `fix` or another field), a state as a whole word, in any case.
2. **The distance** is any number in the issue within 0.005 of the suite's own OKLab distance, so 0.06 and
   0.0599 both do, and `min_distance` (0.1) doesn't.
3. **The font's name** is its key in the look's `fonts`, its family or its file: all three hold the word `marginalia`.
4. **The state a label's contrast names** is `inconclusive`. That the issue says which contrast, or its theme, isn't
   asked: the criterion names only the state.
5. **"The same issue both times"** holds the two replies' whole issue lists equal, in order, and their outcomes equal,
   since the scope says the reply doesn't depend on what was shown before. Other fields of the reply aren't compared.
6. **The outcome** may be `refused` or `not_presented`. `presented` fails, since the scope has such a document evaluated
   in no other look.
7. **"No issue names an item's role"** refuses any issue that holds a path `items/…/role`, and any at a path under
   `items/` that speaks of a role. Another issue, at another path, is allowed.
8. **The code** isn't pinned: the criteria name none.
9. **AC2 shows each look first.** That the reply is the same after another document is AC1's to hold.

## Files

`helpers.ts` (the looks and their rules, the document, the scenario, the checks), `look.test.ts` (the three tests),
`twins.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` (the run at the base).
