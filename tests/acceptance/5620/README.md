# Acceptance tests for #5620: the circuit solve publishes each node's rms volts, so `v` reads the volts across an open switch

Written blind from issue #5620 (its body; it has no comments), the design section it links (`node
scripts/design-section.mjs --issue 5620`: Logic: library interfaces), ADR 0098, AGENTS.md, ADR 0001, the owner's
surface contract for #5620 as this job's brief gave it, and the base commit `2f4303fcdd`. Nothing of the
implementation, another worktree, branch, pull request or later commit was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

At the base, for surfaces only: `../3607-redraft-a/` (the lamp circuit, its `circuit.diagram@1` document, `eval` with
`texts: true`, `brokenOut`), `../3607-redraft-b/`, `../3607/`, `../3604/` (`programText`, `stateWrites`, `offsets`,
`itemParams`), `../1181/`, `../535/`, `../190/` and `../416/` helpers, `packs/circuit-2.0.0`, `packs/circuit-2.1.0` and
`crates/deep-logic/src/wiring.rs` (today's `v` binding, `x * r` over `i_rms` and `r`).

## Run them

macOS, Node 24 and rustup's cargo on `PATH`.

```sh
scripts/lease npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5620 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5620/tsconfig.json
```

A `--root` run leaves Vitest's cache in `tests/acceptance/5620/node_modules`; delete it.

- **Builds**, honoring `CARGO_TARGET_DIR`: `deep-logic` (../190's helpers), #416's assembler (`../416/interfaces/wat.ts`)
  and `deep-show`, the full set (../535's helpers), all imported unchanged, each built inside a test after its first
  assertion, so a base run builds nothing.
- **One at a time:** `lane.json` puts the folder in `alone`, as `binary`: the file builds with cargo and runs the
  binaries from `target/`. No file is timed.
- **Safety:** every folder is a temporary one removed after its test; nothing is stopped by name or port; nothing leaves
  the machine; no model is called.

## Files

| File | What it holds |
|---|---|
| `labels.test.ts` | criterion 1's test and criterion 2's planted binding, sharing one run of the clean diagram |
| `helpers.ts` | criterion IDs, circuit@3's pack on disk and in `first_party`, `circuit.state@3`'s writes, the lamp's program and document, the run that shows the labels, `misread`, the rebinding |
| `twins.json` | criterion IDs to the planted program |
| `lane.json` | the folder runs alone |
| `BASE-FAILURE.txt` | the base's failure, read from source: no test grant came for the run |

## The surface the tests drive

As the owner's contract for #5620 gives it.

- **circuit@3**: `packs/circuit-3.0.0/pack.json` names `circuit` 3.0.0 and declares `interfaces["circuit@3"].layout:
  "circuit.state@3"` and `libs["circuit_ref@3.0.0"].implements: ["circuit@3"]` (the first assertion, read from disk);
  deep-logic's `{"call": "first_party"}` lists a first-party pack `circuit` declaring the same, with the reference
  library's asset among its `assets`.
- **The piece**: #3604's lamp program (`programText` of ../3607-redraft-a's `LAMP`, importing `lib:circuit@3`), whose
  one change is its head copy: after each solve it copies circuit.state@3's head, the fourteen arrays of
  circuit.state@2's head then `v_re` and `v_im` (f64 × 8N each, 8-aligned, `state3Writes`), over its write region. The
  item declares those sixteen arrays as its `writes`, in that order, and links `circuit_ref@3.0.0`.
- **The document**: ../3607-redraft-a's `diagramDoc` (a film with a camera, the logic item `power` at 100 steps a
  second, the instance `diagram` of `circuit.diagram@1` pinning `deepbuild/circuit@2.1.0`, one slider `sw`) with
  `values: {mains: v, sw: v}` and `draws: {lamp: lamp}`, its logic item's `writes` set to the sixteen arrays.
- **The run**: `deep-show run` with `packs: [{id: deepbuild/circuit, dir: packs/circuit-2.1.0}]`, a `packs` call reading
  it `installed`, the agent's `deep_show` reading `presented`, then `eval` with `texts: true` and the lamp's track at
  t = k × 705,600,000 ÷ 100 flicks for k = 5, 15, 25 and 35, each `evaluated`.
- **The labels**: `diagram.value.0` (the source `mains`) and `diagram.value.1` (the switch `sw`), each read from
  `eval`'s `texts`, white space collapsed.
- **A rebound label**: the label broken out as ../3607-redraft-a's `brokenOut` does (`layer` left to the connection, a
  `parent` naming the instance dropped, its ID in the instance's `broken_out`), its own `drivers.shown` given another
  `expr` and `vars`, its `target` kept.

## The circuit and its expected values

../3607-redraft-a's `LAMP`: nodes `neutral` (node 0), `live` and `lamp_in`; `mains`, a 230 V rms, 50 Hz `source_ac`
from `live` to `neutral`; `sw`, a switch from `live` to `lamp_in` closed by the input `sw`; `lamp`, 60 W rated at 230 V
from `lamp_in` to `neutral`. The track turns `sw` on at step 20, so steps 5 and 15 are open and 25 and 35 closed.

- Open: no current flows, so `lamp_in` sits at `neutral`'s volts through the lamp and the switch holds the whole
  supply: |V_live − V_lamp_in| = 230 V, shown "230 V".
- Closed: the switch joins `live` and `lamp_in` with no resistance, so their phasors are equal: "0 V".
- The source: |V_live − V_neutral| = 230 V at every step, "230 V".

These are the issue's values; none is read from the implementation.

## Criteria to tests

| AC | ID | Test | What it holds, and the wrong program it fails on |
|---|---|---|---|
| 1 | `#5620.c43b2324` | `labels.test.ts` (1) | At steps 5 and 15 the switch's label reads "230 V" and at 25 and 35 "0 V"; the source's reads "230 V" at all four (`misread` lists none). Fails on the base (no `packs/circuit-3.0.0`); on `v_as_i_rms_times_r`, today's binding, which reads "0 V" across the open switch; on any binding that reads the instantaneous node volts, 0 at every step at 100 steps a second on 50 Hz. |
| 2 | `#5620.6a3d37d9` | `labels.test.ts` (2) | `v_as_i_rms_times_r` is presented and evaluated, and criterion 1's `misread` lists the switch's label reading "0 V" at steps 5 and 15. Fails on the base; on a diagram that drops a broken-out label's own binding, or keeps the expansion's in its place. |

## Planted programs

| Name | AC | How it is built and reached | Its wrong behaviour | It must fail |
|---|---|---|---|---|
| `v_as_i_rms_times_r` | 1, 2 | The clean document with `diagram.value.1` broken out from the clean run's `expansions` row (`brokenOut`), its `drivers.shown` given `expr: "x * r"` and `vars: {x: "power.i_rms[1]", r: "power.r[1]"}` (`reboundAsCurrentTimesResistance`), shown and evaluated in its own `deep-show run` | the switch's `v` reads its own current times its resistance: 0 across a switch, open or closed | criterion 1's assertion, at the switch's label at steps 5 and 15 |

## Readings where the contract leaves a choice

- **Steps** 5, 15, 25 and 35 keep clear of step 20, where the input's entry lands.
- **Text** is compared after white space collapses, as ../3607-redraft-a's `plain` does.
- **The rebound binding's `vars`** is an object of names to `<logic ID>.<array>[<index>]` strings, as today's `v`
  binding in `wiring.rs` writes it.
