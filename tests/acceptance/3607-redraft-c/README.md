# Acceptance tests for #3607, criterion 5 alone: blind redraft c

Criterion 5 (`#3607.811d1cd9`): "Every value label is a bound value. A planted label typed as "0.26 A" fails honest
numbers (#406), naming the item."

Written blind at the base `2a831022ca` from the issue (body and comments), the design sections it links (Bound value,
Honest numbers and its check), `AGENTS.md`, ADR 0001 and the owner's surface contract for #3607, by a job that never
saw an implementation, the first draft or the other redrafts. At the base only the helpers of `tests/acceptance/3604/`,
`1181/`, `535/`, `306/`, `411/`, `915/` and `190/`, `crates/deep-canvas/src` (honest numbers, recipe expansion,
`stamp`), `crates/deep-show/src` (`packs`, `eval`'s `texts` and `track`) and circuit@2's `LAYOUT.md` were read.

## Why this redraft exists

Two facts of the base decide what a right program can meet:

- A `deep_show` payload that names an item's `layer` is refused `unknown_field` (`crates/deep-canvas/src/show.rs`,
  `stamp`), while every derived item the expansion reports carries its instance's `layer`. So the planted label is the
  derived JSON with `layer` taken out, and the test first shows the canvas core presents that break-out with its bound
  text kept; only then is the same break-out typed "0.26 A".
- No array of circuit.state@2 holds rms volts, and at 100 steps a second on a 50 Hz supply `v` reads 0 at every step.
  So the label of the volts across the switch is held to being a bound value that shows a number in V, never to a value
  or a change.

## Run

```sh
scripts/lease npm ci     # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3607-redraft-c --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3607-redraft-c/tsconfig.json
```

The file builds `deep-logic` before its tests and `deep-show` (the default, full set) in its first test, both with
`cargo build --locked` in the checkout's target folder, and #416's assembler for #3604's circuit program; so the folder
runs alone (`lane.json`). Evidence stores are temporary folders deleted after each test.

## The surface

- `deep-show run` with the scenario's `packs: [{id: "deepbuild/circuit", dir: "packs/circuit-2.1.0"}]`; each run's first
  call is `packs`, and the row `deepbuild/circuit` `2.1.0` must read `installed`.
- `deep_show` of the lamp film by the agent's session (`../535/helpers.ts`, unchanged): its `outcome`, `issues` and
  `expansions` row of `diagram` (`kind: circuit.diagram@1`, `pack: deepbuild/circuit@2.1.0`, `derived`).
- `eval` at step k's time, k × 705,600,000 ÷ 100 flicks, with `texts: true` and the fixture's `track`: the text each
  drawn text item shows, by ID.

## The document (`lamp.ts`)

A film 960 × 540 pinning `deepbuild/circuit@2.1.0`, requiring `graph`, `input` and `logic` `^1`, with a camera, the
document slider `sw` (0 to 1), the logic item `power` (#3604's `circuitProgram` and `itemParams` on the circuit below,
100 steps a second, reading `sw`, writing circuit.state@2's 14 arrays, linking circuit@2's reference library from
`circuitLib`) and the instance `diagram` of `circuit.diagram@1`:
`{circuit: "power", at: [40, 40], size: [880, 460], draws: {lamp: lamp}, values: {mains: p, sw: v, lamp: i_rms}}`.

The circuit is the owner's lamp: `mains`, 230 V 50 Hz `source_ac` from `live` to `neutral`; `sw`, a switch from `live`
to `lamp_in` closed by `sw`; `lamp`, 60 W at 230 V to `neutral`. Track: `sw` 0 at step 0, 1 at step 20. The values
worked by hand: closed, the lamp carries 230 ÷ (230² ÷ 60) = 6/23 = 0.26087 A, "0.26 A" to 2 places, and the source
gives 230 × 6/23 = 60 W; open, `i_rms` is 0 for an open part and the loop carries nothing, so 0.00 A and 0 W.

## Criterion to tests

| Criterion | Test (`ac5-value-labels.test.ts`) | What it asserts |
|---|---|---|
| AC5 `#3607.811d1cd9` | every value label is a text@1 whose text is a bound value reading the frame's solve, and honest numbers raises nothing | The lamp film is presented with no `number_unsourced`. The derived value labels are exactly `diagram.value.0`, `.1` and `.2` (mains, sw, lamp), each `text@1` whose `params.text` is an object holding a `counter`. At step 10 (open) and 40 (closed) `eval` draws the lamp's label "0.00 A" then "0.26 A"; the source's power label reads 0 then 60 in W, within half a unit of the last place it shows; the switch's volts label shows a number in V at both |
| AC5 `#3607.811d1cd9` | a planted label typed as "0.26 A" fails honest numbers, naming the item, where the same label broken out as the expansion gave it is presented | From the first test's expansion, `diagram.value.2`'s JSON without `layer` is broken out (`broken_out: ["diagram.value.2"]`, the item held under its ID). Kept as derived, the film is presented with no `number_unsourced`. With `params.text` typed "0.26 A", `number_unsourced` names `diagram.value.2` (its `ids` or a path under `items/diagram.value.2`) |

## Planted programs

| Name | How it is built and reached | Its wrong behaviour | Must |
|---|---|---|---|
| `typed_label` | The lamp film with `diagram.value.2` broken out as the expansion gave it, `layer` taken out and `params.text` the string "0.26 A"; shown by `deep_show` in `deep-show run`, beside the same break-out with its counter kept | A label that shows the lamp's current as typed text, sourced by nothing | Fail honest numbers: `number_unsourced` naming `diagram.value.2`, where the kept break-out is presented with none |

Wrong programs the assertions also fail: a recipe that types a value label as a string, or a symbol's rating as text
(the text is no counter, or honest numbers raises `number_unsourced` on the clean film); a label bound to another part or
array, in another unit or at another precision (not "0.26 A", not 60 W); a label computed once at expansion rather
than read from the frame's solve (the same text open and closed); a value label left out, or one for a part `values`
doesn't name; a break-out the canvas core can't present; and a check blind to a typed number.

## Readings where the issue leaves a choice

- "The value beside the lamp reads 0.26 A" from the first step after the input turns on: read at step 40, well after
  step 20, and the open state at step 10, so the test doesn't hang on which of steps 20 and 21 is first.
- `p` in W has no precision in the contract, so its reading is parsed and held to the value within half a unit of the
  last place shown.
- `kwh` needs a meter, which the lamp circuit doesn't have, so no label of it is drawn here.

## Base

`BASE-FAILURE.txt` is the run at the base, through the throttle: both tests fail at their assertion, since
`packs/circuit-2.1.0` doesn't exist there and `deep-show` refuses `deepbuild/circuit`. Everything before that ran:
circuit@2 was read from the first-party packs, #3604's program assembled, and `deep-show run` answered the scenario.
