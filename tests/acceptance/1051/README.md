# Acceptance tests for #1051: flow ribbons in 3D, a ribbon as wide as the amount it carries

Written first, blind, from issue #1051 (its opening paragraph, Scope, Fields with every "It can never", three
acceptance criteria, Proof and Depends on), the design sections it links, and base commit `3fe8384d2`, by a job that
never saw an implementation; none existed, and no other worktree, branch, pull request or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test per sentence a criterion makes, with its planted twins.

## What was read

- Issue #1051, whole.
- `docs/canvas-primitives.md`: Curve `curve@1` and its bspline mode; Honest numbers; Pack: kinds in any pack; Pack:
  kind rules and the kind kit (with "As built (#902)" and "As built (#915)"); Logic `logic@1`; Mark: lines (`ID#anchor`
  points); Body `anchors`. `docs/technical-design.md`: Wrong programs. `AGENTS.md`.
- At the base, for call shapes only: `crates/deep-show/src/main.rs` (`eval`'s `view`, `paths`, `arrays`, `pixels`),
  `frames.rs`, `packs.rs` (`expansions`); `crates/deep-play/src/read.rs` (`paths` and `arrays`);
  `crates/deep-canvas-scene3d/src/scene.rs` (`anchor_point`: `anchors: {name: {pos, rot}}` in the item's own space);
  `crates/deep-canvas/src/document/pack_kinds.rs` and `packs/rules.rs` (a kind rule's code is `<pack>.<rule>`);
  `packs/flow-1.0.0`; the suites `915/` (whose conventions this one follows), `405/`, `902/`, `227/`, `550/` (a logic
  program as WebAssembly bytes), `192/` and `166/` (a driver reading a logic array), `506/` and `1217/` (anchors).

## What the base does, and what it lacks

At the base `packs/flow-1.0.0` ships `flow.sankey@1` (#915) with the rules `flow.balance`, `flow.forward` and
`flow.band_width`; `deep-show run` presents scene3d documents with items' `anchors`, keys `channels` on an item's
`at`, runs `logic@1` programs from the evidence store and binds a driver var to a logic array (`<logic>.<array>`), and
answers `eval` with `paths`, `arrays`, `view: {reduced_motion}` and `pixels`.

Nothing of #1051 is built: the pack declares no `flow.flow3d@1`, so there is no 3D ribbon, no ribbon data, no dash and
no `flow.ribbon_width`. Every test fails first where it asks for the kind (`flow3dDeclared`), an assertion of this
suite.

## Run

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1051 \
  --no-file-parallelism --testTimeout=600000 <file>.test.ts        # one file at a time
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1051/tsconfig.json               # exits 0
rm -rf tests/acceptance/1051/node_modules
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`,
#405's `useBuilds`, honoring `CARGO_TARGET_DIR`). Every process installs the pack from `packs/flow-1.0.0`. Helpers are
imported from `405/`, `902/`, `227/` and `915/`; nothing else but Node and vitest. No test reaches the network.
`ribbon.test.ts` and `kit.test.ts` read evaluated data only (Spark); `taste.test.ts` alone reads pixels, on this
machine's GPU. `lane.json` says the folder runs alone, `kit.test.ts` and `taste.test.ts` slow. The suite needs no line
outside this folder; the implementer adds `twins.json`, `twins/<name>/lines.json` and the one `TASTE.json` here.

## The surfaces under test

**Every name below that the issue, the design and the base don't give is this job's choice, marked *(chosen)***; the
implementer builds exactly these, or a dispute goes to a blind redraft.

### The kind `flow.flow3d@1` *(chosen: its full name and pack)*

The issue says "Add `flow3d` to the first-party pack". It is `flow.flow3d@1` in `packs/flow-1.0.0/pack.json`
(`deepbuild/flow@1.0.0`), declared under `kinds."flow.flow3d@1"` with `rules`, `examples: [sha256]` and
`twins: [{example, expect}]`, each an asset, as `flow.sankey@1` is. Why: a kind rule's code is `<pack>.<rule>`, and the
issue's "It can never" lines are this kind's rules, so they live in the pack named `flow`. Documents pin
`packs: ["deepbuild/flow@1.0.0"]`.

Its params are the issue's Fields, verbatim: `{from: "ID#anchor", to: "ID#anchor", via: curve ID | "auto" = "auto",
value: number, scale: m per unit, profile: "flat" | "round" = "flat", dash: {length: m, speed: m/s per unit} | "none" =
"none"}`. The suite writes `from: "kettle#spout"`, `to: "jar#mouth"`, `scale: 1e-5`, `dash: {length: 0.05, speed:
1e-4}` and leaves `via` out.

### Binding the value to a logic array *(chosen: a driver on the instance's own param)*

`value` is bound as #915 binds an edge's value, and as #166 and #192 read a logic array: a driver
`{target: "items/ribbon/params/value", expr: "w", vars: {w: "power.watts"}}`, with the logic item `power`
(`logic@1 {program: sha256, step_rate: 60, writes: {watts: {type: "f64"}}}`). Its program is WebAssembly written in
`helpers.ts` (`wattsProgram`, the shape of #550's), which writes 1000 + 10 × step at `writes_at` each step; its bytes
are kept in the evidence store by sha256.

### The ribbon's evaluated data *(chosen: `items/<instance>/ribbon`)*

`eval {doc, t, paths: ["items/ribbon/ribbon", "items/kettle/at/pos", "items/jar/at/pos"], arrays: ["power.watts"],
view?: {reduced_motion: true}}`. `values["items/ribbon/ribbon"]` is an object, in world metres at `t`:

- `width`: m, the ribbon's width (a flat ribbon's width across, a round one's diameter);
- `start`, `end`: `[x, y, z]`, the ribbon's two ends, on `from`'s and `to`'s anchors;
- `dash_travel`: m, how far the dash pattern has marched from `from` toward `to` along the ribbon since t = 0, ≥ 0,
  rising when the dashes move from `from` to `to` and falling when they move back.

`arrays["power.watts"]` is the value the ribbon reads, as the base gives it. Why a field of the instance's path, not a
derived item's: the issue names the evaluated ribbon, not what it expands to, and reading it at the instance's ID keeps
the test free of how the recipe builds it. The base already reads an item path a 3D kind's frame document holds
(`read.rs`: "a 3D kind's params, reads as the frame's document holds it").

### A ribbon width typed in metres *(chosen: a param `width` and the rule `flow.ribbon_width`)*

The Proof's planted program "a ribbon width typed in metres instead of read from its value": the instance carries
`width: 0.02` beside its value. It fails with the kind rule `flow.ribbon_width`, refusing, an error naming the item
`ribbon` (as #915's `flow.band_width` refuses a typed band width).

### A negative value *(chosen: the rule `flow.forward`)*

"It can never: take a negative value": `value: -500` fails with `flow.forward`, refusing, an error naming `ribbon`, the
code #915's sankey already uses for a value below 0.

### As the base and the design give them

`deep_show` (alpha's) and `presented`; an issue's rule through `ruleOf` (`code: kind_rule` with `actual.rule`, or the
code itself), and what it names through #915's `namesId` (the ID as a whole word outside `what`, `fix` and `close`, or a
value of `actual`); `deep_kinds {op: "list", registry: "kind@1", cursor}` with `kit: {verdict, examples: [{example,
raised}], twins: [{example, expect, raised}]}`; `provided`; `eval` `pixels` (snapshots in the evidence store by sha256).

## Fixtures

All in `helpers.ts`. A scene 640 × 360 px, 2 s at 30 frames a second, a perspective camera, a sky and a sun, pinning
the flow pack:

- `kettle`, a 0.2 × 0.25 × 0.2 m box at [−0.6, 0.125, 0] with the anchor `spout` at [0.1, 0.1, 0] in its own space; the
  channel `carry` keys its z from 0 at 0 s to 0.4 m at 2 s, linear, so "the kettle moves".
- `jar`, a 0.15 × 0.2 × 0.15 m box at [0.6, 0.1, 0] with the anchor `mouth` at [0, 0.1, 0].
- `ribbon`, the `flow.flow3d@1` instance above; `power`, the logic item, when the value is bound.
- The 20 samples are at 0.05 + 0.1 k s, k = 0 … 19.

## Criteria to tests

IDs are `#1051.` and the first 8 hex digits of the SHA-256 of each criterion's text (`criterionId` in
`scripts/proof-change.mjs`). Each test's name starts with its ID.

| Criterion | File (tests) | What it holds | A wrong program it fails on |
|---|---|---|---|
| 1 `#1051.db4f8d81` | `ribbon.test.ts` (3) | Bound to `power.watts`, at 20 samples: the array's value changes and the kettle moves; at each, `width` = value × 1e-5 m within 1e-9 m, the kettle where its channel puts it, `start` within 1e-6 m of kettle + spout, `end` within 1e-6 m of jar + mouth, and `dash_travel` strictly greater than at the previous sample. Under reduced motion: the value still changes, the width still follows it, `dash_travel` the same at every sample. Planted: `width: 0.02` fails `flow.ribbon_width` and `value: −500` fails `flow.forward`, each refused, naming `ribbon`, beside a clean 1500 W ribbon raising no error | a width typed in metres or read from anything but value × scale (`… m wide, not its value … × 1e-5 m`); ends left where the kettle stood at the check (`… m from the kettle's spout`); a dash that moves against the flow (`the dash moves from … to … , not onward from from to to`); a dash that marches under reduced motion, or a width frozen with it |
| 2 `#1051.cdf2523c` | `kit.test.ts` (1) | `deep_kinds` lists `flow.flow3d@1` with kit PASS, a clean example raising nothing, each twin raising its code; the kind carries `flow.ribbon_width` and `flow.forward`; every rule has a twin among the pack's examples; each example shown in two processes expands to the same bytes (rows' `ms` aside), each clean one presented raising no rule, each twin raising its rule | a kit that builds once, a twin that raises nothing, a rule with no twin |
| 3 `#1051.5d64e78e` | `taste.test.ts` (1) | A flat and a round ribbon bound to `power.watts`, each drawn at 0.25 s and 1.75 s (two bound values), and the flat one's first 30 frames, from `eval`'s pixels; the flat ribbon's two stills differ and the recording's first and last frames differ; then `TASTE.json` | a blank or still recording; a call recorded on other pictures (INCONCLUSIVE) |

No other file reads a picture or the call.

## The taste call

`taste.test.ts` writes `target/acceptance/1051/flat-low.png`, `flat-high.png`, `round-low.png`, `round-high.png` and
`dashes.apng` (30 frames, 33 ms each). They are attached to the pull request and shown to the owner in the session;
that is the implementer's. The answer goes in `tests/acceptance/1051/TASTE.json`:

```json
{"issue": 1051, "criterion": "#1051.5d64e78e", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"flat-low.png": sha256, "flat-high.png": sha256, "round-low.png": sha256,
 "round-high.png": sha256, "dashes.apng": sha256}, "note"?: string}
```

With no call recorded the test is INCONCLUSIVE; a call on other SHA-256s is INCONCLUSIVE; `looks_wrong` fails;
`looks_right` on exactly this run's files passes.

## Readings where the issue and the design leave a choice

1. **"At 1 mm per 100 W"** is `scale: 1e-5` m per W, the criterion's own "value × 1e-5 m".
2. **"A dash moves only in the direction from `from` to `to`"**: the dash's march, `dash_travel`, rises between every
   two consecutive samples. Its speed reads the value (Scope), so with a value above 0 it never stands still.
3. **"Under reduced motion the dash holds still"**: `dash_travel` is one number at all 20 samples.
4. **"Both ends sit on their anchors"**: the anchor's world point, the item's evaluated transform applied to the
   anchor's `pos`; the jar doesn't move, so its end is checked against its fixed place too.
5. **The planted twins** of the Proof are the typed width and the negative value of `ribbon.test.ts`, and the kit's
   own twins in the pack; the dash that moves against the flow is the wrong program the direction check fails on, and
   the implementer keeps it as `twins/<name>/lines.json`.

## Legs that read BLOCKED or INCONCLUSIVE

- `taste.test.ts`: `INCONCLUSIVE:` with no call, or a call on other files.

## Not settled

- Whether `via` given a curve ID bends the ribbon; no criterion samples it, so the suite leaves `via` at `auto`.
- Graph `flow.scale` in m per unit for a `flow.sankey@1` instance drawn in 3D; no criterion asks.

## At the base

`BASE-FAILURE.txt` is the suite's run at `3fe8384d2`, one file at a time through the throttle.
