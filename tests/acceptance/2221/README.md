# Acceptance tests for #2221: pack kind rules over evaluated values

Written first, from issue #2221 ("Pack kind rules over evaluated values: outputs, derived items, moving params, soft
ranges": its three bullets and its three acceptance criteria), the design sections it links, ADR 0029 (the decisions
the issue left open: the expression form, the failing issue's fields, the soft_range code) and base commit `11ddce335`
("ADR 0029: kind rules over evaluated values (Part of #2221)"), by a job that never saw an implementation; none existed,
and no other worktree, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per criterion, plus one per
planted program a criterion names.

## What was read

- The issue, live with `gh issue view 2221`.
- `node scripts/design-section.mjs --issue 2221`: canvas primitives, Pack: kind rules and the kind kit; Item and kind.
  Also Channel and key (a channel's shape and its target path).
- `docs/adr/0029-kind-rules-over-evaluated-values.md`, whole.
- `docs/technical-design.md`: Criteria to tests, both ways; Dogfooding; the repo guards (no comments in a new suite's
  files, home paths written `~`).
- At the base, for how the surfaces are driven: AGENTS.md; `tests/acceptance/202/` (README, helpers, fixtures,
  `rules.test.ts`, `BASE-FAILURE.txt`, `twins.json`); `crates/deep-canvas/src/document/pack_kinds.rs` (`kind_rules`:
  the `driven` set read from `channels` and `drivers` targets, `At::Times` on a moved instance raising `not_run`, the
  issue's `actual.t`), `crates/deep-canvas/src/document/packs.rs` (`KindRule`, `read_rule_list` refusing a name that
  is no input, the recipe's input fields, `RECIPE_KEYS` accepting `outputs`), `packs/inputs.rs` (the hard range
  check), `crates/deep-canvas/src/document/mod.rs` (a kind rule's issue JSON carries the rule's code as `code`),
  `crates/deep-canvas/src/expr/tests.rs` (#540's dotted names: `aim.ray.origin.y` is the var `aim.ray.origin`),
  `crates/deep-canvas/src/grammar/time.rs` (705,600,000 flicks a second), `crates/deep-show/src/main.rs` (scenario
  fields, the `planted` match answering `bad_input` to an unknown name, the build sets), `crates/deep-canvas/src/registry/mod.rs`
  (motion is in `r1`). Every expected value comes from the issue and ADR 0029.

## What the base already does, and these tests don't credit

#202's pack kinds, kind rules over a kind's params at rest and at `[time]` on an unmoved instance (the first time as
`actual.t`), the kind kit (examples, twins by hash, cost at defaults and at the hard-range ends), recipe expansion with
derived IDs `<instance>.<step>.<index>`, `out_of_range` on a param outside `min`/`max`. At the base a rule naming
anything but an input (`posts.radius`, an output `span`) refuses the pack with `out_of_range` at
`kinds/<kind>/rules/<i>/expr`; `outputs` is accepted and never read; a rule at times on an instance a channel targets
raises `not_run`; `soft_min`/`soft_max` are ignored, so no warning is raised; the planted name below doesn't exist.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2221 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2221/tsconfig.json
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features r1`,
honoring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set), copies the binary
to a temporary folder and fails each test whose build failed. The packs are written at test time into that folder, so
each example's sha256 and size are computed, never hand-copied. Every temporary folder is deleted. Node built-ins and
vitest only. `lane.json` runs the folder alone, since it builds with cargo.

**A machine note.** A checkout under `~/private/deepbuild-core/` (each `.claude/worktrees/…` worktree) picks up the
main checkout's own `.cargo/config.toml` as a parent folder's config; where that copy is older than #3502 it still
patches `rquickjs`, and `cargo build --locked` then refuses the base's `Cargo.lock` (it wants a `[[patch.unused]]`
row). That is the machine's, not the base's: the base run below was made in a fresh GitHub clone of the base outside
that folder. Run the suite where no stale parent config applies.

## The surface under test

`deep-show run`, one scenario JSON line on stdin, one reply per call: the scenario's `packs: [{id, dir}]` and
`planted`; the calls `packs` and `deep show` (from your shell, `peer`) with `include: ["issues"]`. A board carries
`channels: {id → {target: "items/<instance>/params/<input>", type: "f32", keys: {k → {t, value, interp: "linear"}}}}`
(Channel and key). Pack format as #202 left it (`kinds.<kind>.{minor, recipe, children, capabilities, rules, twins,
migrate, examples, cost}`), plus what ADR 0029 adds and nothing else:

- a recipe's `outputs.values: {name → expression}` over its inputs and lets;
- a rule's `expr` naming `<value>` (an output) and `<step>.<field>` (a derived item's param);
- a recipe input's `soft_min` and `soft_max`.

Replies read: a `packs` row's `state` (`installed`); a `deep show` reply's `outcome` (`presented`) and `issues`, each
`{code, severity, ids, path, actual}`, a kind rule's issue having `code` the rule's code (as at the base) and `actual`
with `rule`, `item` (a derived item's) and `t` (flicks).

### `planted` values (scenario field; new, reachable only there)

| Value | Criterion | The wrong program |
|---|---|---|
| `kind_rules_reads_authored` | 2 | the `kind_rules` check reads a moving param's authored value at each of a rule's times, never its evaluated value |

The planted test runs the same board with `planted: "kind_rules_reads_authored"` and asserts the planted build passes
the moving a1 and a2 (no `lift.tilt` issue on them, no `not_run`), while still failing the unmoved a4 at 0s: so the
real check, not the planted one, is what fails a1 and a2. `twins.json` is the implementer's.

## Fixtures (written by `helpers.ts`)

| Pack | Kind | What it holds |
|---|---|---|
| `acme/rack@1.0.0` | `rack.posts@1` | inputs count (integer 1–8, default 3), gap (number 0–100, default 10); let pitch `40 + gap`; step `posts`, count rects 40 × 40, `radius` `(i + 1) * 2`, at `i * pitch`; `outputs.values.span` `count * pitch`; rules `rack.round` `posts.radius <= 6` and `rack.reach` `span <= 400`, at rest; examples {} and {count 2, gap 50}; twins {count 4} → rack.round, {count 3, gap 100} → rack.reach; cost figure {0.5, 0.2, items 4} |
| `acme/lift@1.0.0` | `lift.arm@1` | input angle (number 0–90, default 10); step `bar`, one rect; rule `lift.tilt` `angle <= 60` at `0s` … `4s`; example {}; twin {angle 70} → lift.tilt; cost figure {0.5, 0.2, items 2} |
| `acme/dial@1.0.0` | `dial.knob@1` | input turn (number, hard 0–100, soft 10–80, default 50); step `face`, one rect; no rules; example {}; cost figure {0.5, 0.2, items 2} |

## Criteria to tests

Each test's name starts with its criterion's ID, `#2221.` and the first eight hex digits of the SHA-256 of the
criterion's text, trimmed and white space collapsed (`scripts/proof-change.mjs`, `criterionId`, on the live issue body).

| # | ID | Criterion | Test | Asserts |
|---|---|---|---|---|
| 1 | `#2221.d49b2a04` | A pack kind's rule reads a derived item's evaluated field and the recipe's outputs, named in a form the closed function list parses, and fails on an instance whose expansion breaks it, naming the item | `derived.test.ts` | rack installs; no `not_run`; r1 {} raises no rack rule; r2 {count 4} raises one `rack.round`, `ids` [r2.posts.3, r2], path `items/r2.posts.3/params/radius`, `actual.item` r2.posts.3; r3 {count 3, gap 100} raises one `rack.reach`, `ids` [r3], path `items/r3/params` |
| 2 | `#2221.f78fe332` | A rule at times on a param a channel moves reads the param's evaluated value at each time and names the first failing time; a planted check that reads the authored value passes a moving instance it should fail | `moving.test.ts` (1) | lift installs; each arm on its own board; no `not_run`; a1 (authored 10, channel 10 → 90 over 4 s) one `lift.tilt` with `actual.t` 3 s in flicks; a2 (10 → 80 at 2 s → 10 at 4 s) `actual.t` 2 s; a3 (10 → 50) none; a4 (70, unmoved) `actual.t` 0 |
| 2 | `#2221.f78fe332` | (the planted program) | `moving.test.ts` (2) | with `kind_rules_reads_authored`: no `not_run`, no `lift.tilt` on a1 or a2, and a4 still fails at 0 |
| 3 | `#2221.170a6ca2` | A pack kind's param outside its soft range raises a warning naming the param, inside its hard range raises nothing more | `soft.test.ts` | dial installs; k1 (50) raises nothing; k2 (90) and k3 (5) each raise exactly one issue, `soft_range`, severity `warning`, path `items/<k>/params/turn`, `actual` the value; the document is `presented`; k4 (120, another document) raises `out_of_range` at its param and no `soft_range` |

## Readings where the issue leaves a choice

- **"Reads a derived item's evaluated field and the recipe's outputs"** (1): two rules of one kind, one over each, so
  each read is proved by its own failure: a derived item's `radius` is an expression of the step's index, so only
  r2's fourth post breaks it, and `span` reads a let, so it is no input. "Naming the item" is ADR 0029's issue: `ids`
  the derived item first, the path at its field, `actual.item`.
- **One moving instance per document** (2): each arm is presented on its own board with one channel, `swing`. At the
  base, two channels on two pack instances' params in one document are refused by motion as `second_writer` (it
  gives a pack instance's params no slots of their own), which no criterion asks about.
- **"Names the first failing time"** (2) is `actual.t` in flicks and exactly one issue per instance (ADR: "the rule is
  not read at later times"). a2 fails only at 2 s, between two passing times, so a check reading the endpoints or the
  authored value can't name it.
- **"Raises nothing more"** (3) is: every issue naming the instance (in `ids` or at a path under `items/<id>/`) is the
  one `soft_range`. Outside the hard range is ADR 0029's "`out_of_range` only, never `soft_range` beside it".

## Not tested, because no criterion asks

The pack-check refusals ADR 0029 lists (an output named as an input or let, a rule naming a missing step, two repeated
steps or a swizzle field, `soft_min` outside the hard range); a step whose `when` writes nothing (`not_run`); drivers;
sweeps over a moving param; a rule at times reading a moving instance's derived field; outputs re-evaluated per time;
a default outside the soft range; the kit's results for these kinds in `deep_kinds`.

## Upstream tests (the Oracle lane)

The issue names no upstream test, so these tests are their local proof.
