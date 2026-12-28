# Blind redraft a of #3607's acceptance tests: criterion 4's planted twins and criterion 5

Written blind from issue #3607 ("A circuit's diagram drawn from the circuit…": its body; it has no comments), the
design sections it links (`node scripts/design-section.mjs --issue 3607`: Logic: library interfaces, Pack: kinds in any
pack, Graph and layout memory, Route, Bound value, Check input: extension reads, Honest numbers), AGENTS.md, ADR 0001,
the owner's surface contract for #3607 as the redraft's brief gave it, and the base commit `2a831022ca`, by a job that
never saw the first draft of these tests, the implementation or any other worktree, branch, pull request or later
commit. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

At the base, for surfaces only: `tests/acceptance/3604/` and `1181/` (circuit@2 programs, `circuitLib`, `refPiece`,
`playbackCall`, the readout and `number_unsourced` in `ac14-readout.test.ts`), `511/` and `packages/checks/lipsync/` (a
check installed in an extension host and run with `runCheck`), `411/` (`openCanvasCore`, the world), `306/` (the
`expansions` row and break-out), `535/`, `190/`, `405/` and `915/` helpers, `packages/extension-host/src/host.ts`
(`runCheck`), `crates/deep-show/src/main.rs` (`eval`'s `texts`, `paths` and `track`),
`crates/deep-canvas/src/show.rs` (`stamp`) and `crates/deep-canvas/src/document/packs/expand.rs` (a derived item's
fields, `broken_out`).

## Why this redraft exists, and how its plants stay presentable

The first draft sent each planted document with a derived item copied whole from the clean expansion's `derived`
JSON. At the base every derived item carries its instance's `layer` (`expand.rs` writes it on each derived item), and
`deep_show` refuses any payload item that names a `layer` as `unknown_field` at `items/<id>/layer`, since the layer and
its writer come from the connection (`show.rs`, `stamp`). No program could present those plants.

Here every plant is built by `brokenOut` (helpers.ts): it takes the clean document's `deep_show` reply, reads the
`expansions` row of `diagram` (`kind: circuit.diagram@1`, `pack: deepbuild/circuit@2.1.0`), copies each derived item
it plants without its `layer`, which the connection stamps again, and without a `parent` that names the instance,
edits it, holds it in the document's `items` under its own ID and lists that ID in the instance's `broken_out`
(#306). A derived item's other fields (`id`, `kind`, `name`, `order`, `params`, `at`, …) are kept as the expansion
gave them. Each AC4 plant is then presented by the canvas core first, and the test asserts `outcome: presented`
before it runs `circuit.drawn` on the revision the reply names, so a plant a right program can't present fails as
unpresentable, not as a check result. The AC5 plant is a document honest numbers refuses; the test reads
`number_unsourced` naming the typed label, which a payload refused for its `layer` would never reach.

Why `parent` too: a recipe step with `parent: "instance"` writes the instance's ID as the derived item's `parent`, and
at the base `deep_show` refuses that held item as `ref_unresolved` at `items/<id>/parent`, though the instance is in
the document. Read once at the base with `deep-show run` and the first-party flow pack (`flow.sankey@1`'s derived
`flows.graph`, one edge's `b` edited, `broken_out: ["flows.graph"]`): kept whole, `unknown_field` at `layer`; without
`layer`, `ref_unresolved` at `parent`, also with `parent` set to `flows` by hand; without `layer` and `parent`,
`presented` with no issue, the expansion row then deriving nothing. The diagram instance has no `at` of its own, so an
item that hangs from it stands where one at the document's root does; dropping that `parent` moves nothing. A
`parent` naming anything else is kept.

## Run them

macOS, Node 24 and rustup's cargo on `PATH`.

```sh
scripts/lease npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3607-redraft-a --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3607-redraft-a/tsconfig.json
```

A `--root` run leaves Vitest's cache in `tests/acceptance/3607-redraft-a/node_modules`; delete it.

- **Builds**, honoring `CARGO_TARGET_DIR`: `deep-logic` (../190's helpers), #416's assembler (`../416/interfaces/wat.ts`)
  and `deep-show`, the full set (../535's helpers), all imported unchanged, each built inside a file's first test
  after its first assertion, so a base run builds nothing. In `ac04-twins.test.ts` they build under the caller's
  `HOME` (`world.ts`, `asCaller`, from ../511's `caller-env.ts`, imported before ../411's helpers), and only then do
  ../411's helpers give the canvas core and the extension host their temporary `HOME`.
- **One at a time:** `lane.json` puts the folder in `alone`: ac04 opens the supervisor for an extension host (the
  sandbox log stream) and keeps a canvas core open; both files build with cargo. No file is timed.
- **Safety:** every folder is a temporary one removed after its test or file; the canvas core is stopped by its PID
  and the extension host closed; nothing is stopped by name or port; nothing leaves the machine; no model is called.

## Files

| File | What it holds |
|---|---|
| `ac04-twins.test.ts` | criterion 4's three planted twins, in two tests |
| `ac05-values.test.ts` | criterion 5: every value label bound, and the typed "0.26 A" label |
| `circuits.ts` | the lamp, the lamp with a meter, and the board, as the logic item's `circuit` holds them, with their tracks |
| `helpers.ts` | criterion IDs, the document, the expansion's reader, `brokenOut`, `rebound`, `typedText`, the wiring's reader |
| `world.ts` | ac04's world: the canvas core with the pack, the extension host with `packages/checks/circuit`, `runCheck` |
| `twins.json` | criterion IDs to their planted programs |
| `lane.json` | the folder runs alone |
| `BASE-FAILURE.txt` | the run at the base |

## The surface the tests drive

As the owner's contract for #3607 gives it; nothing here is chosen beyond the readings below.

- **The pack** `packs/circuit-2.1.0` (`deepbuild/circuit@2.1.0`), installed as `packs: [{id: "deepbuild/circuit", dir:
  <checkout>/packs/circuit-2.1.0}]`: the scenario's field in `deep-show run`, read `installed` in a first `packs` call
  (ac05), and the canvas core's world entry (ac04).
- **The document**: a film 960 × 540 with a camera, the logic item `power` (#3604's circuit program at 100 steps a
  second, the fixture's `reads`, circuit.state@2's arrays as `writes`, its `circuit`, linking circuit@2's reference
  library from the build's first-party packs) and the instance `diagram` of `circuit.diagram@1`, `params: {circuit:
  "power", at: [40, 40], size: [880, 460], draws, values}`; `packs: ["deepbuild/circuit@2.1.0"]`, `requires.modules:
  {graph, input, logic: "^1"}`, one document slider for each input (0 to 1, `plug` 0 to 20,000).
- **The expansion**: `diagram.wiring` (the `graph@1` item; `params.graph.edges` rows `{id, a, b, a_port, b_port}`),
  `diagram.open.<i>`, `diagram.closed.<i>`, `diagram.arrow.<w>`, `diagram.value.<i>`; i a part's index in
  `circuit.parts`, w an edge's row in `params.graph.edges`. A state item holds `power.on[<i>]` and an arrow
  `power.i_rms[<i>]` in its own JSON, and `controls/<name>/value` in its place reads the control.
- **The check**: `packages/checks/circuit` (`deepbuild.json`: `id: deepbuild/circuit`, `checks: ["circuit.drawn"]`),
  installed first-party in an extension host whose canvas core is `deep-show canvas` with the pack, granted the test
  documents, and run as `runCheck("circuit.drawn", {kind, runner: "deepbuild/circuit", inputs: [], depth: "journey",
  oracle: "code", contract: null, circuit: {doc: "<doc>@<rev>", diagram: "diagram", track, steps}})`. The tests read
  `outcome`, `failures[].message` and `circuit.found`: `circuit.drawn.wire {wire, nodes}`, `circuit.drawn.state {part,
  step, drawn, on}`, `circuit.drawn.arrow {wire, step}`.
- **Honest numbers** (#406): `number_unsourced` in a `deep_show` reply's issues, naming the item (../535's `namesItem`).
- **Texts**: `eval` with `texts: true` and the fixture's `track` at t = k × 705,600,000 ÷ 100 flicks.

## The circuits

All on a 230 V, 50 Hz `source_ac` `mains` from `live` to `neutral`.

- **The lamp** (`LAMP`): `sw`, a switch from `live` to `lamp_in` closed by `sw`, and `lamp`, 60 W to `neutral`; `sw`
  turns on at step 20; 40 steps. Drawn as a lamp.
- **The metered lamp** (`METERED`, ac05): the lamp with a meter on it, so the diagram can show every quantity `values`
  names: `{mains: p, sw: v, lamp: i_rms, meter: kwh}`.
- **The board** (`BOARD`): `main` on `main_sw`, a 30 mA `rcd` (`live: [main_out, l_bus]`, `neutral: [neutral, n_bus]`)
  and four rungs from `l_bus` to `n_bus`: `cb_lights` (B16) and `lights` 100 W, `cb_sockets` (B16) and `sockets` set
  by `plug` (1 to 20,000 W), `cb_heater` (1 A, curve D) and `heater` 3,220 W, `cb_bell` (B16) and `bell` 100 W. Entries
  `main_sw` 1, `plug` 100 and `reset` 1 at step 0, `plug` 18,400 at step 20; 100 steps.

## Expected values

The nodes a wire's ends lie on come from the circuit (`sw.to` is on `lamp_in`, `mains.from` on `live`). The step
`cb_heater` trips and the step `cb_sockets` opens are the first steps each one's `on` reads 0 in `playback` of the
logic item over the same track (../3604's `refPiece`), never read from the diagram. The lamp's label reads its
`i_rms` from the same `playback`, to 2 places with A: "0.00 A" at step 10 and "0.26 A" (6/23 A) at step 30.

## Criteria to tests

| AC | ID | Test | What it holds, and the wrong program it fails on |
|---|---|---|---|
| 4 | `#3607.b437c845` | `ac04-twins.test.ts` (1) | `patched_wire` is presented, then `circuit.drawn` reads `failed` with a `circuit.drawn.wire` naming the patched wire's ID and the nodes `live` and `lamp_in`, and a failure whose message starts with that code. Fails on the base (no `packages/checks/circuit`); a check that never reads the drawn wiring, or reads it from the circuit; one that names the wire but not the nodes its ends lie on. |
| 4 | `#3607.b437c845` | `ac04-twins.test.ts` (2) | `rebound_breaker` is presented, then fails `circuit.drawn.state` naming `cb_heater`, the step its `on` turns 0, `on: 0` and what is drawn; `kept_arrow` is presented, then fails `circuit.drawn.arrow` naming the wire and the step `cb_sockets` opens; each a failure starting with its code. Fails on the base; a check that reads a state from the part's `on` and never from what is drawn; one that judges only step 0 or the track's entries, not each change of the closed set (the heater trips with no entry); one that holds arrows to the source's current. |
| 5 | `#3607.811d1cd9` | `ac05-values.test.ts` (1) | The metered lamp's diagram, presented with the pack installed: exactly one `diagram.value.<i>` for each part `values` names, each a `text@1` whose `params.text` is a counter, never a string; no `number_unsourced`; at steps 10 and 30 the lamp's label shows "0.00 A" and "0.26 A" as `playback` gives its current, every label ends in a number and its unit, and the source's power and the switch's volts change when the switch turns on. Fails on the base (no pack); a recipe that writes a value as a string, or as a counter of a constant; a label without its unit or at another precision. |
| 5 | `#3607.811d1cd9` | `ac05-values.test.ts` (2) | `typed_label`: honest numbers raises `number_unsourced` naming `diagram.value.2`, while the clean diagram raises none. Fails on the base; honest numbers blind to a broken-out label typed as a number. |

## Planted programs

Each is a document built from the clean document's expansion by `brokenOut`: `layer` left to the connection, and a
`parent` naming the instance dropped.

| Name | AC | How it is built and reached | Its wrong behaviour | It must fail |
|---|---|---|---|---|
| `patched_wire` | 4 | The lamp's `diagram.wiring` broken out, the wire joining `mains` and `sw` (`wireBetween`) given the port `to` at its `sw` end (`withPort`); presented by the canvas core, checked over the lamp's track for 40 steps | a wire from the source's live terminal ends on the switch's far port, on `lamp_in` | `circuit.drawn.wire` naming the wire's ID and the nodes `live` and `lamp_in` |
| `rebound_breaker` | 4 | The board's `diagram.open.7` and `diagram.closed.7` (`cb_heater`) broken out, `power.on[7]` replaced by `controls/reset/value` (`rebound`); presented, checked over the board's track for 100 steps | the heater's breaker draws closed after it trips, since `reset` stays 1 | `circuit.drawn.state` naming `cb_heater` and the step its `on` turns 0 |
| `kept_arrow` | 4 | The board's `diagram.arrow.<w>` broken out for the wire joining `cb_sockets` and `sockets`, its `power.i_rms[<b>]` replaced by the source's `power.i_rms[0]`; presented, checked over the board's track | the sockets rung keeps its arrow after its breaker opens | `circuit.drawn.arrow` naming the wire and the step `cb_sockets` opens |
| `typed_label` | 5 | The metered lamp's `diagram.value.2` broken out, its `params.text` the string "0.26 A" (`typedText`); sent through `deep_show` in `deep-show run` | the lamp's value typed, bound to nothing | honest numbers, `number_unsourced` naming `diagram.value.2` |

## Readings where the contract leaves a choice

- **w** in `diagram.arrow.<w>` is the wire's row, its index in `params.graph.edges`.
- **Both** state items of `cb_heater` are rebound, so the breaker draws closed alone after it trips.
- **The kept arrow** reads the source's current, which stays above 1e-9 A after `cb_sockets` opens. The binding
  replaced is the one for the part at the wire's `b` end, as the wiring gives it.
- **`nodes`** is compared as a set; **`drawn`** is read as present, its form being the implementation's.
- **Units**: a label ends in a digit, a space and its unit (white space collapsed).
- **Criterion 5's "every value label"** is read on the metered lamp, so a label of each quantity (`i_rms`, `p`, `v`,
  `kwh`) is held.
