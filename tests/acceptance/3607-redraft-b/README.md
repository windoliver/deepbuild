# Acceptance tests for #3607, blind redraft b: criterion 4's planted twins and criterion 5

Written blind from issue #3607 (body; no comments), the design sections it links, `AGENTS.md`, ADR 0001, the owner's
surface contract for #3607 and the base commit `2a831022ca`. The first draft of these tests was never read.

## Why this redraft exists

The first draft built each planted document from the clean expansion's own `derived` JSON, `layer` included, and sent
it as a `deep_show` document. At the base a derived item carries its instance's `layer`
(`crates/deep-canvas/src/document/packs/expand.rs`), and a payload naming an item's `layer` is refused `unknown_field`
at `items/<id>/layer` (`crates/deep-canvas/src/show.rs`, `stamp`: the layer comes from the connection). So no program
could present those plants.

Here every plant is the clean document with one or two derived items broken out (#306): the instance `diagram` lists
their IDs in `broken_out`, and the document holds each under its ID as the expansion gave it, with `layer` taken out
(`documents.ts`: `asWritten`, `rebound`, `withPortMoved`, `brokenOut`) and one edit. The connection stamps the layer as it stamps every item, so a
right program presents each plant; every AC4 test asserts the canvas core's `deep_show` outcome is `presented` before
it runs the check. A probe at the base through `deep-show run` with #411's door pack read the same: its derived item
sent back with `layer` was refused `unknown_field` at `items/door.leaf/layer`, and sent without it, edited and listed
in `broken_out`, was presented, the instance no longer deriving it.

## Criteria

| Criterion | File (tests) | What it asserts |
|---|---|---|
| 4 `#3607.b437c845` (its planted twins) | `ac04-twins.test.ts` (2) | (a) `patched_wire` is presented and fails `circuit.drawn`: outcome `failed`, a failure whose message starts `circuit.drawn.wire`, and a `found` entry naming the wire's edge ID and the nodes `live` and `lamp_in`. (b) `rebound_breaker` fails with `circuit.drawn.state` naming `cb_heater`, the step its `on` turns 0 and `on: 0`; `kept_arrow` fails with `circuit.drawn.arrow` naming the wire's edge ID, first at the step `cb_sockets` opens. Both steps come from `playback` of the logic item over the same track (../3604's `refPiece`), never from the diagram |
| 5 `#3607.811d1cd9` | `ac05-values.test.ts` (2) | (a) In the lamp's and the board's diagrams, the value labels are exactly one `diagram.value.<i>` for each part `values` names, each a `text@1` whose `params.text` is a counter object, never a string; neither document raises `number_unsourced`; the lamp's label reads something other than "0.26 A" with the switch open (step 10) and "0.26 A" with it closed (step 30), from `eval`'s `texts`. (b) `typed_label` raises `number_unsourced` naming `diagram.value.2` |

## Planted programs

| Name | Criterion | How it is built and reached | Its wrong behaviour | It fails |
|---|---|---|---|---|
| `patched_wire` | 4 | The lamp's document with `diagram.wiring` broken out and, in its `params.graph.edges`, the end of the wire on the switch's port `from` moved to its port `to`; presented to the canvas core as its own document | A drawn wire joins the source's `live` terminal to the switch's far side, `lamp_in`, nodes the circuit never joins | `circuit.drawn.wire` naming that edge's ID and the nodes `live` and `lamp_in` |
| `rebound_breaker` | 4 | The board's document with `diagram.open.7` and `diagram.closed.7` (`cb_heater`) broken out, each with the string `power.on[7]` replaced by `controls/reset/value`; `reset` reads 1 from step 0 | The third breaker draws closed after it trips on its own overload | `circuit.drawn.state` naming `cb_heater`, the step its `on` turns 0, and `on` 0 |
| `kept_arrow` | 4 | The board's document with the arrow of the wire from `cb_sockets`'s `to` to `sockets`'s `from` broken out, the string `power.i_rms[<its b part>]` replaced by `controls/plug/value` (100, then 18,400) | The arrow stays on the second rung after its breaker opens and it carries nothing | `circuit.drawn.arrow` naming that edge's ID, first at the step `cb_sockets` opens |
| `typed_label` | 5 | The lamp's document with `diagram.value.2` broken out and its `params.text` typed as the string "0.26 A"; shown through `deep-show run` | A number on screen with no source | Honest numbers' `number_unsourced` naming `diagram.value.2` |

## Fixtures

`circuits.ts`, from the contract: the lamp (`mains` from `live` to `neutral`, `sw` from `live` to `lamp_in` closed by
`sw` from step 20, a 60 W lamp; 40 steps) and the board (`mains`, `main` on `main_sw`, a 30 mA `rcd` across both rails,
then four rungs declared `cb_lights`/`lights` 100 W, `cb_sockets`/`sockets` set by `plug`, `cb_heater` (1 A, curve D) /
`heater` 3,220 W, `cb_bell`/`bell` 100 W; entries `main_sw` 1, `plug` 100 and `reset` 1 at step 0, `plug` 18,400 W at
step 20; 100 steps). The RCD's `test_by` is the control `test`, which no entry moves, so it reads 0. Both run at 100
steps a second on circuit@2's reference library through ../3604's program and `itemParams`. `documents.ts` writes the
contract's film: 960 × 540, a camera, the logic item `power`, the instance `diagram` of `circuit.diagram@1`, pinning
`deepbuild/circuit@2.1.0`, one document slider per input.

## Run

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3607-redraft-b --testTimeout=600000 --no-file-parallelism
```

`ac04-twins.test.ts` builds deep-show, deep-logic and the assembler under the caller's HOME (it restores it around the
builds), then keeps `deep-show canvas` with the pack and an extension host with `packages/checks/circuit` installed
first-party, granted the five test documents, as #511's suite does. `ac05-values.test.ts` uses `deep-show run`.
