# Acceptance tests for #3607: a circuit's diagram drawn from the circuit, and `circuit.drawn` (criteria 1 to 9)

Written first, blind, from issue #3607 (its body and comments), the design sections `node scripts/design-section.mjs
--issue 3607` prints (Logic: library interfaces; Pack: kinds in any pack; Graph and layout memory; Route; Bound value;
Check input: extension reads; Honest numbers), AGENTS.md, ADR 0001 and the base commit `2a831022ca` ("Merge pull
request #5554 …"), by a job that never saw an implementation. At the base, only the suites and sources that show how a
surface is driven were read: `tests/acceptance/` 915 (the closest model: a pack kind backed by a recipe, its layout
entry, its kit and its taste call), 3604 (circuit@2, its fixtures, programs and readout), 1181, 511 (a check extension
in the hub), 411, 535, 405, 227, 306 (break-out), 399 and 1040; `packages/checks/` (README, lipsync);
`packages/extension-host/src/host.ts`; `crates/deep-show` (query, frames, packs); `crates/deep-canvas/src/document/packs.rs`;
`packs/circuit-2.0.0` and `packs/flow-1.0.0`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

## How to run

```sh
scripts/lease npm ci                                   # once, when node_modules is missing
scripts/lease npm run build --workspaces               # once: the hub's record and evidence read packages/*/dist
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3607 --testTimeout=600000 --no-file-parallelism
```

Every file builds `deep-show` and `deep-logic` with `cargo build --locked` (../535 and ../190's helpers, honouring
`CARGO_TARGET_DIR`) and runs them on JSON lines. `ac04-drawn.test.ts` and `ac07-budget.test.ts` also keep a canvas core
(`deep-show canvas`, ../411's `openCanvasCore`) and an extension host open, as #511's suite does; they build under the
caller's HOME before ../411's helpers give the processes a temporary one. Pictures go to `target/acceptance/3607/`.

## Readings: the surface the implementation builds

Where the issue leaves a choice, this is the one the tests read. The implementation builds exactly this.

**The pack.** A new version of the circuit's pack, `packs/circuit-2.1.0`, pack.json `name: circuit`, `version: 2.1.0`,
id `deepbuild/circuit@2.1.0`. It holds the kind `circuit.diagram@1` and its recipe, the symbol table, its kind rules,
examples and planted twins (the kind kit), and the `graph.layout@1` entry `ladder`, a `gen@1` provider listed with
`origin: first_party` and `pack: deepbuild/circuit@2.1.0`. Every `deep-show run` here installs it as the scenario's
`packs: [{id: "deepbuild/circuit", dir: "packs/circuit-2.1.0"}]` and reads it `installed` in a `packs` call first; the
canvas core's world takes the same entry. Whether it repeats circuit@2's interface and library is the implementation's
choice: the tests' logic items link circuit@2's reference library from the build's first-party packs (../3604's
`circuitLib`), as #3604's readout does.

**The document.** A film 960 × 540 holding a camera, the logic item `power` (`logic@1`: 3604's circuit program, the
fixture's `reads`, `writes: circuit.state@2`, its `circuit`, linking the reference library) and the instance `diagram`
of `circuit.diagram@1`, `params: {circuit: "power", at: [40, 40], size: [880, 460], draws, values}`. It pins
`packs: ["deepbuild/circuit@2.1.0"]` and `requires.modules: {graph, input, logic: "^1"}`; each input is a document
slider control of the same name (0 to 1, or 0 to 20,000 for `plug`). The logic item runs at 100 steps a second
(1,000 for the budget circuit); step k is at t = k × 705,600,000 ÷ rate flicks, and an input entry at step k's time
is read at step k (#1181's `entry`). Each `eval` passes the fixture's track.

**The expansion** (the `deep_show` reply's `expansions` row of `diagram`: `kind: circuit.diagram@1`, `pack:
deepbuild/circuit@2.1.0`, and `derived`, each derived item's JSON by ID). With i a part's index in `circuit.parts` and
w an edge's row:

| Derived item | What it is |
|---|---|
| `diagram.wiring` | the one `graph@1` item. `params.graph.nodes`: one row a part shown, `id` the part's ID, `item: diagram.symbol.<i>`, and its `w` and `h` (u); and one row a circuit node that three or more terminals share, `kind: junction`. `params.graph.edges`: one wire a node of two terminals, from terminal to terminal, and one wire a terminal at a junction, each `{id, a, b, a_port, b_port}` (a junction end has no port), `a` upstream and `b` downstream round the loop from the source's first terminal. `params.layout.algo: ladder`; its route is orthogonal with `crossing: hop` |
| `diagram.symbol.<i>` | the part's symbol. `items/diagram.symbol.<i>/at/pos` at t is its centre, where `ladder` put it |
| `diagram.open.<i>`, `diagram.closed.<i>` | a switch's, connector's, fuse's, breaker's or RCD's two states: closed while its `on` is 1 |
| `diagram.at_a.<i>`, `diagram.at_b.<i>` | a changeover's arm, at a while its `on` is 1, at b while 2 |
| `diagram.lit.<i>` | a load lit, while its `p` is above 0 |
| `diagram.arrow.<w>` | wire w's arrow, from `a` to `b`, drawn while the terminal at its `b` end carries an rms current above 1e-9 A (at a junction `b`, the terminal at its `a` end): a two-terminal part's `i_rms`; a changeover's `common` its `i_rms`, its `a` its `i_rms` while `on` is 1, its `b` while 2; an RCD's `live` poles its `i_rms` and `neutral` poles its `i2_rms`; a transformer's `primary` its `i_rms` and `secondary` its `i2_rms` |
| `diagram.value.<i>` | a `text@1` whose `params.text` is a bound value (a counter, never a string): `i_rms` in A to 2 places ("0.26 A"), `p` in W, `v` in V, `kwh` in kWh |

Terminal names (the ports): `from` and `to`; a changeover's `common`, `a`, `b`; an RCD's `live.0`, `live.1`,
`neutral.0`, `neutral.1`; a transformer's `primary.0`, `primary.1`, `secondary.0`, `secondary.1`. A meter and a wire
have none. A part's first terminal is the first named.

**Drawn.** An item is drawn when `eval`'s `paths` reads `items/<id>/adjust/opacity` as a finite number above 0.5, and
not drawn below it; a read that isn't a finite number fails.

**Bindings.** Each state and arrow item holds what it reads in its own JSON, as the string `power.<array>[<index>]`
(a state's `power.on[<i>]`, an arrow's `power.i_rms[<i>]` or `power.i2_rms[<i>]`), so a piece that breaks the item out
and edits that string rebinds it, as the issue's rebound switch is made, and `controls/<name>/value` in its place reads
the control. How a value label reads the solve is the implementation's: its text is a bound value, never a string,
and reads the frame's solve.

**Break-out.** A piece breaks a derived item out by listing its ID in the instance's `broken_out` and holding the
item under that ID (#306), its JSON as the expansion gave it, edited.

**The check.** `circuit.drawn` is registered through `deep.registerCheck` by the extension package
`packages/checks/circuit` (`deepbuild.json`: `id: deepbuild/circuit`, `checks: ["circuit.drawn"]`, requiring
`deep.canvas.read`), sharing no code with the recipe. The issue puts the kind and the check in the circuit's pack: the
kind, its layout and its symbols live in `packs/circuit-2.1.0`, and the check lives in the circuit's extension package,
since a check registers only from a package the hub loads, and the canvas core gains nothing. The tests install it
first-party in a hub whose canvas core is `deep-show canvas` with the pack, granted the test documents, and no
replica, so it reads through `deep.canvas.read` alone, passing the input's `track` on to `deep_query`. It runs as
`runCheck("circuit.drawn", {kind: "circuit.drawn", runner: "deepbuild/circuit", inputs: [], depth: "journey", oracle:
"code", contract: null, circuit: {doc: "<doc>@<rev>", diagram: "diagram", track: [entry], steps: n}})`, over steps
0 … n − 1. Its result is a `CheckResult`, `passed` when it finds nothing and `failed` otherwise, with the read's
content keys as its evidence, plus `circuit: {diagram, changes: [{step, t}], found: [...]}`. `changes` lists step 0 and
each step whose `on` array differs from the step before's: each change of the closed set, where it holds the drawing.
Each entry of `found` is also a failure whose message starts with its code:

| Code | Names |
|---|---|
| `circuit.drawn.wire` | `wire` (the edge's ID) and `nodes` (the two circuit nodes its ends lie on) |
| `circuit.drawn.state` | `part`, `step`, `drawn`, `on` |
| `circuit.drawn.arrow` | `wire`, `step` |

Its codes for a missing or doubled symbol, a wire through a symbol and two symbols overlapping are the
implementation's; no test names them.

**Ground truth.** Each `on`, trip and change step the tests expect is read from `deep-logic`'s `playback` of the same
logic item over the same track (#3604's `refPiece`), never from the diagram.

## The circuits

All run on a 230 V, 50 Hz `source_ac` `mains` from `live` to `neutral`, so `live`, its first terminal, is up.

- **The lamp** (`LAMP`): `mains`; `sw`, a switch from `live` to `lamp_in`, `closed_by: sw`; `lamp`, a 60 W load to
  `neutral`. `sw` turns on at step 20. Three wires, no junction; the lamp carries 6/23 A, "0.26 A".
- **The board** (`BOARD`): `mains`; `main`, a switch on `main_sw`; `rcd`, 30 mA, `live: [main_out, l_bus]`,
  `neutral: [neutral, n_bus]`; four rungs from `l_bus` to `n_bus`, declared in this order: `cb_lights` (B16) and
  `lights` 100 W drawn as a lamp, `cb_sockets` (B16) and `sockets` set by `plug` (1 to 20,000 W) drawn as a socket,
  `cb_heater` (1 A, curve D) and `heater` 3,220 W (14 A: thermal, never magnetic) drawn as a heater, `cb_bell` (B16) and
  `bell` 100 W drawn as a bell. The rung IDs and node names sort in another order than declared. Entries: `main_sw` 1,
  `plug` 100 and `reset` 1 at step 0, and `plug` 18,400 W (80 A, 5 × 16) at step 20, which opens the second breaker
  on its magnetic element; the third trips on its own thermal element near step 52 with no entry. Eleven symbols, two
  junctions (`l_bus`, `n_bus`), seventeen wires.
- **The stair light** (`STAIR`): `top` (common `live`) and `bottom` (common `lamp_in`) changeovers on straps
  `strap_a` and `strap_b`, `at_b_by` `x1` and `x2`; a 60 W lamp. States 00, 01, 11, 10 at steps 10, 35, 60, 85
  (entries `x2` 1 at 25, `x1` 1 at 50, `x2` 0 at 75). Five wires, no junction; strap a carries in 00, strap b in 11,
  neither in 01 or 10.
- **The budget circuit**: #3604's `GRID` (64 nodes, 128 parts) at 1,000 steps a second, `x1` flipped at steps 2, 4 …
  200: 100 changes of the closed set over 202 steps.

## The criteria, their tests and their twins

| Criterion | ID | File | Tests |
|---|---|---|---|
| 1 the lamp | `#3607.512ca432` | `ac01-lamp.test.ts` | 2: three symbols, three wires, no junction, the same bytes in two processes, `ladder`, the source leftmost; open at steps 0 and 19 (switch open, lamp unlit, no arrow), closed at 21 and 40 (switch closed, lamp lit, three arrows, the lamp's label "0.26 A"; another reading or none while off; its text a bound value, no `number_unsourced`) |
| 2 the board | `#3607.cefb0d2c` | `ac02-board.test.ts` | 2: 11 symbols, 2 junctions, 17 wires; the RCD's box (centre ± w/2, h/2, 1 u slack) spans the main switch's and every rung part's y and lies left of every rung; rung breakers and loads in declared order left to right. Then at the second breaker's opening step s2 (s2 − 1, s2, s2 + 3) and the third's trip step s3 (s3 − 1, s3): each draws open from its step, arrows on every wire but the open rungs' |
| 3 the stair | `#3607.ac62a1f8` | `ac03-stair.test.ts` | 1: each arm drawn the way its `on` reads, arrows on the strap in use and the three other wires in 00 and 11, none in 01 and 10 |
| 4 `circuit.drawn` | `#3607.b437c845` | `ac04-drawn.test.ts` | 2: passes on the three, its `changes` equal to the solve's; the three twins fail it, naming what they plant |
| 5 bound labels | `#3607.811d1cd9` | `ac05-labels.test.ts` | 1: the lamp's `i_rms` and the source's `p` labels are `text@1` whose text is a bound value, not a string, with no `number_unsourced`; the typed twin fails, naming the item |
| 6 `ladder`'s kit | `#3607.98d37d51` | `ac06-ladder.test.ts` | 1: `registries` lists `ladder` first-party from the pack, its kit PASS with `same_bytes`, `pinned_kept`, `finite` |
| 7 budgets | `#3607.e5bf416e` | `ac07-budget.test.ts` | 2, timed, five runs after one unmeasured, judged by `scripts/benchmark.mjs`'s `judgeLimit` with each run's load: `timing.expand_ms.diagram` plus the `provided` rows' `ms` of `diagram.wiring` (the providers that lay it out and route it) under 50 ms; `runCheck` wall time over the 100 changes under 1 s (it must pass, holding 101 steps). FAIL fails; anything but PASS is INCONCLUSIVE |
| 8 the kind kit | `#3607.726c5f11` | `ac08-kit.test.ts` | 1: `deep_kinds` lists `circuit.diagram@1`'s kit PASS; it has at least one rule, every rule a twin among its examples; every example the same bytes in two processes (expansions and providers' rows), clean ones presented raising no rule, each twin raising its code |
| 9 taste | `#3607.de63295b` | `ac09-taste.test.ts` | 1: six screenshots from the canvas's own frames (`eval` with `pixels`), each diagram open and closed, written to `target/acceptance/3607/`; with no `TASTE.json` on exactly those bytes, INCONCLUSIVE |

### Planted programs (`twins.json`)

Each twin is a document the test builds from the clean expansion's own `derived` JSON, after asserting the binding it
replaces is there:

| Twin | Criterion | How it is reached | Its wrong behaviour | It must fail with |
|---|---|---|---|---|
| `patched-wire` | 4 | the lamp with `diagram.wiring` broken out, the edge from (`mains`, `from`) to (`sw`, `from`) given `b_port: to` | a wire drawn from `live` to the switch's far port, on `lamp_in` | `circuit.drawn.wire` naming that edge's ID and the nodes `live` and `lamp_in` |
| `rebound-breaker` | 4 | the board with `diagram.open.7` and `diagram.closed.7` (`cb_heater`) broken out, `power.on[7]` replaced by `controls/reset/value` (1 throughout) | the breaker draws closed after it trips | `circuit.drawn.state` naming `cb_heater` and the step its `on` turns 0 |
| `kept-arrow` | 4 | the board with the arrow of the wire (`cb_sockets`, `to`) → (`sockets`, `from`) broken out, `power.i_rms[6]` replaced by `power.i_rms[0]` (the source's) | the arrow stays on the open rung | `circuit.drawn.arrow` naming that wire and the step the second breaker opens |
| `typed-label` | 5 | the lamp with `diagram.value.2` broken out, its text typed "0.26 A" | a number that isn't bound | `number_unsourced` naming `diagram.value.2` |

The layout kit's planted entries (criterion 6) and the kind kit's twins (criterion 8) are the implementation's own,
listed in the kits the tests read.

## The taste call

`ac09-taste.test.ts` writes `lamp-open.png`, `lamp-closed.png`, `board-open.png` (both tripped rungs, step 60),
`board-closed.png` (step 10), `stair-open.png` (state 01) and `stair-closed.png` (state 00) and prints their SHA-256s.
The call is recorded in `tests/acceptance/3607/TASTE.json`: `{issue: 3607, criterion: "AC9 #3607.de63295b", verdict:
looks_right | looks_wrong, who, when (ISO 8601), screenshots: {name: sha256}, note?}`. No other criterion reads a picture.

## On the merge base

Run once through the throttle at `2a831022ca` (`BASE-FAILURE.txt`): all 13 tests fail at their first assertion, since
the base has no `packs/circuit-2.1.0` and no `packages/checks/circuit`. None passes there, so none is a guard.
