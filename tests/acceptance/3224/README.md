# Acceptance tests for #3224: `document.changes`, an edit held to the items it names

Written first and blind, from issue #3224 (Scope, seven acceptance criteria, Proof), the design sections it links
(Decided, Revision, Patch, Check input, Film brief), the texts of #310, #99, #98, #393, #2427, #403, #96 and #384, and
base commit `eebfcf019790cb491bf5bee9ca193d74eaf94223`. No implementation existed or was read. The implementing job
does not edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft.

## Run

From the checkout's root, one file at a time (`lane.json`: the folder runs alone, `ac7-budget.test.ts` is timed):

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-show
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3224 --no-file-parallelism <file>
node node_modules/typescript/bin/tsc -p tests/acceptance/3224/tsconfig.json
rm -rf tests/acceptance/3224/node_modules
```

The tests run `deep-show` from `DEEP_BIN_DIR`, else `target/debug`; without it each fails `BLOCKED:`, naming the
build. They build nothing, but `ac7-budget.test.ts` builds a release binary where the timing can be judged, and is
`BLOCKED:` there without cargo. Folders are temporary and deleted. The only processes are `deep-show` runs, each
ended when it has answered.

## Criteria to tests

IDs as `criterionId` in `scripts/proof-change.mjs` computes them. One test a criterion; its name starts with its ID.

| # | ID | Test | Passes when |
|---|---|---|---|
| 1 | `#3224.f73b817c` | `ac1-door.test.ts` | Within `[door]`, the revision that sets only `door`'s `material` is PASS, `changed: [door]`, the other 39 IDs unchanged. With `window_2` also 0.04 m lower it is FAIL: `document.changed_outside` names `window_2` once and no other ID, at `items/window_2/at/pos` or under it. Its fix, sent as a patch, is `applied`; the revision it makes has the door-only revision's hash; the check is then PASS with the door-only lists. `PLANTED.idsPresent` reads the lowered window PASS and fails the same judgements, a failure naming `window_2` |
| 2 | `#3224.39754967` | `ac2-material.test.ts` | Within `[door]`, the revision that darkens `wall_paint` is FAIL: `document.changed_outside` names `wall_paint` once and no other ID; `changed: [wall_paint]`, the 12 walls among the 39 unchanged. `PLANTED.evaluatedColors` names the 12 walls and fails the same judgement, a failure naming `wall_01` |
| 3 | `#3224.c6133bf9` | `ac3-driver.test.ts` | On the house with the driver `lamp_follows_door`, within `[door]`: the revision that turns `door` 75° is PASS, `changed: [door]`, with `lamp` and the driver among the 40 unchanged, while `deep_query` reads `items/lamp/at/rot` more than 1° apart before and after at each of 0 s, 1 s and 2 s |
| 4 | `#3224.6f766a21` | `ac4-twin.test.ts` | The twin has the house's revision hash and is PASS: 0 changed, 0 created, 0 removed, 40 unchanged. The twin with `door`'s `material` changed is PASS with `changed: [door]` alone. `PLANTED.filesText` reports 40 changed on the twin and fails the same judgement |
| 5 | `#3224.8a59e92a` | `ac5-removed-created.test.ts` | Within `[door]`: the revision without `rug`, sent with `removes: [rug]`, is presented and is FAIL under both `created` values, naming `rug` once, `removed: [rug]`. With `door_handle` created: PASS under `allow` with `created: [door_handle]`; FAIL under `refuse`, naming `door_handle` once. That fix, sent as a patch, is `applied`; the revision it makes has the house's hash; the check is then PASS under `refuse` |
| 6 | `#3224.5e138a09` | `ac6-history-bound.test.ts` | A document the record holds at two revisions: while the evidence store holds both, the requirement is PASS; once the bytes of the revision `since` names are gone it is BLOCKED, and an entry of the row's `blocked` or `issues` holds that hash. The bound `[door, window_2]` is PASS as the definition gives it; the same check input with `by: "agent"` is not PASS, and an entry of the row's `blocked` or `issues` holds the word `within` |
| 7 | `#3224.0a5393b3` | `ac7-budget.test.ts` | On any machine: the 10,000-tile board with one tile moved is PASS, 1 changed and 9,999 unchanged, and the row reports `timing.check_ms`. On a reference Mac at rest: a release build, one warm-up, five fresh processes, and `judgeLimit` on the five `check_ms` against 50 ms reads PASS. FAIL fails; any other reading fails `INCONCLUSIVE:` |

## The surface

The issue names the kind `document.changes`, its input `{since, within, created}`, the lists `changed`, `created`,
`removed` and `unchanged`, the code `document.changed_outside {ids, path}` and a fix that is patch ops. The base gives
`deep-show run` (#393) with its `deep_show`, `revisions` and `deep_query` calls, #96's patch call, #403's scenario
`claims` with `requirements: [{id, check}]` and its `verdict` call, and, for criterion 6, the hub's canvas side
`deep-show canvas`, whose world lists what the record holds of a document in `docs.<id>.recorded` (#1721).

Assumed where the issue names no surface. All of it is in `helpers.ts` (`ASSUMED`, `readingOf`, `changesCheck`,
`editedByWorkingAgent`). The judgements in `judges.ts` read only a `Reading`, so the same ones run on the shipped
check's row and on each planted check.

1. **The requirement.** A claim's requirement holds the check input, `{kind: "document.changes", since, within,
   created}`. `since` is a revision's hash as `revisions` lists it. Every test writes `created`.
2. **The lists.** On the requirement's row, under the names `deep_show`'s reply gives them: `changed`, `created`,
   `removed`, `unchanged`. Each is a list of bare IDs sorted by code point, a driver's ID among them, and every ID is
   in exactly one.
3. **The issue.** In the row's `issues`, with `code`, `ids` (bare IDs) and `path` on the issue itself. One issue may
   name several IDs; over all of them each ID outside the bound is named once.
4. **The fix.** `fix_ops` on the issue when it is a list, else `fix` as a list or as `{ops}`, as #1938's and #1941's
   suites read a fix. The ops are what #96's patch call takes, such as `{op: "set", id, path: "items/<id>/…",
   value}` and `{op: "delete", id}`. The test sends them from the working agent's session, based on the revision the
   verdict judged.
5. **BLOCKED.** `result: "BLOCKED"`, and the JSON of an entry of the row's `blocked` or `issues` holds the `since`
   hash.
6. **An edit by the working agent's session.** `by: "agent"` on the check input, as #3263's need, #184's bot and
   #194's catalog input say it. Refused means `result` is not PASS and the JSON of an entry of the row's `blocked` or
   `issues` holds the word `within`.
7. **The time.** `timing: {check_ms}` on the row, in ms: the check's own time, as #405's and #1700's rows report
   theirs.

## Planted checks

All three are test code, in `planted.ts`; the implementing job supplies none. Each reads the two documents as the
test sent them and returns a `Reading` in the row's shape.

| Planted check | What it does | What its test reports |
|---|---|---|
| `idsPresent`, criterion 1 | Lists an ID unchanged whenever both documents hold it | Reads the lowered window PASS; fails criterion 1's judgements, a failure naming `window_2` |
| `evaluatedColors`, criterion 2 | Lists an entry changed when the `base_color` of the material it names differs | Names `wall_01` to `wall_12` and not `wall_paint`; fails the judgement, a failure naming `wall_01` |
| `filesText`, criterion 4 | Lists an entry changed when its JSON text differs between the two files | Reports 40 changed on the twin; fails the judgement on `lists 40 changed, not 0` |

Criteria 3, 5, 6 and 7 name no wrong program. Theirs is the base, where each fails at its assertion; mutants of the
added lines are the mutation lane's.

## On the base

`BASE-FAILURE.txt` is the run at `eebfcf019`. No module registers `document.changes`, so each requirement's row is
BLOCKED with `{code: "module_missing", kind: "document.changes", ids: []}`: no lists, no issue, no timing. Each test
fails at `none(…)` in `helpers.ts`, on its first judgement of such a row, after its fixture guards pass.

The base presents every fixture with no error issue. It gives the twin the house's hash, the patched revisions the
hashes the tests expect, and `[0, 37.5, 0]` for the lamp once the door turns. Its `deep_show` reply lists `wall_paint`
and `window_3` as changed for the twin, since it compares entries as written.

## Fixtures (`fixtures.ts`)

- **The house.** A scene of 40 items and no other entry keyed by ID: 6 `material@1` and 34 `mark.box@1`. `wall_01` to
  `wall_12` name `wall_paint` and nothing else does. `door` names `oak`; `red_paint` is there at `since`.
- **Its revisions.** `doorRed` sets `items/door/material` to `red_paint`. `windowLowered` sets `window_2`'s
  `at.pos[1]` from 1.4 to 1.36. `wallsDarker` halves `wall_paint`'s `base_color`. `withoutRug` leaves `rug` out.
  `withHandle` adds `door_handle`, a child of `door`.
- **The driver.** `houseWithDriver` adds `drivers.lamp_follows_door`: target `items/lamp/at/rot/1`, `a * 0.5`, `a` the
  door's `at/rot/1`. It is a 41st entry, so criterion 1's house holds none. `doorTurned` sets the door's `at.rot` to
  `[0, 75, 0]`.
- **The twin.** `twinOf` writes every object's keys in the reverse order, `wall_paint`'s `metallic` at its default 0,
  and `window_3`'s x, 4.12, as 4.119999885559082, the same f32. The float is on `at.pos` because at the base
  a material's `roughness` written that way changes the revision's hash.
- **The board.** 10,000 `rect@1` tiles; `bigDoc(true)` moves `tile_00000` by 1 px.

Each test holds every fixture it shows to `presented`, with no error issue and no item skipped, and holds the
revisions of criteria 1, 2, 3 and 5 to `deep_show`'s own reply lists.

## Readings

- **"`door`'s material param"** is the item's `material` field.
- **"Hashes as it did at `since`"** is read on the whole revision: after the fix its hash equals the door-only
  revision's, which holds `window_2` as `since` does. A revision's hash is the SHA-256 of its canonical bytes.
- **"Reads 0 changed"** is asserted on the twin itself. The twin and the house share one hash, so `since` may name
  either. The second scenario, the twin with `door` changed, has a hash of its own, and holds the other 39 entries
  to unchanged whichever revision `since` resolves to.
- **"The history can't rebuild"** is a revision the record lists whose canonical document the evidence store no
  longer holds. The base then opens the document from the first revision after it.
- **"Is refused"** fixes no verdict beyond never PASS, since the design gives INVALID, BLOCKED and INCONCLUSIVE to a
  run that proves nothing.
- **"At every checked time"** is 0 s, 1 s and 2 s, read by `deep_query` on each revision.

## Not asserted

No criterion says these: the definition job's output, and a definition with no bound; a collection in `within`; the
first path that differs for an ID inside the bound; the fix for a changed material or a removed item; another
writer's layer; an issue's `severity`, `what` and text `fix`; a `created` left out; the Decided row.

## Limits

- Criterion 7 is judged only on a reference Mac on mains power, thermal state nominal, at a load under its cores.
  A budget window proves it only once a task of `benchmarks/budgets.json` names `#3224.0a5393b3`, which is the
  owner's.
- The planted checks are this suite's own programs, not twins of the shipped check's lines.
- Past its first judgement, each test was run only against a stand-in outside the repo, never a shipped check.
