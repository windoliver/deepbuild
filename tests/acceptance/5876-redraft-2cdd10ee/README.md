# #5876 criterion 3, blind redraft (`#5876.2cdd10ee`)

This is the second blind redraft of criterion 3 of issue #5876 (the first was commit `db4b98440f` on this branch):

> `against` on a revision that removes the planted pass: that row's `after_ms` is lower with `outside_spread: true`,
> and every untouched row reads false; the same revision against itself reads false on every row; a planted
> comparison that replays another track fails, naming both track hashes

It was written by a job that never saw an implementation (AGENTS.md, Proof; design: Dogfooding). The implementing
agent doesn't edit these files; a dispute goes to another blind redraft.

## What was read

- Issue #5876's body (not its comments): Scope, Fields, Runs on, the acceptance criteria.
- The design sections it links, from `node scripts/design-section.mjs --issue 5876 --all`: The cost model, Meter and
  degrade ladder, Frame budget, Check input: playtest, Check input: logic kinds.
- The base commit `acee732048b286302de1f8b6ba50faf7c7828dee`, where `deep_query` has no `frame_cost`: AGENTS.md;
  `crates/deep-show/tests/logic_canvas.rs` (the `COUNTER` program, a `logic@1` item's params, the scenario);
  `crates/deep-show/tests/presented_pictures.rs` (a look kept in the evidence store by its sha256 and named by
  `look: {asset}`; a `deep_show` reply's `rev`); `crates/deep-show/src/track_call.rs` and `main.rs` (the `track` call,
  `load` and its `hash`; `deep_query`'s session-bound form); `crates/deep-canvas-scene3d/src/module.rs` and
  `passes.rs` (`AO_PASS = "scene3d.ao"`, turned on only while the look's `ao` is an object);
  `crates/deep-canvas-marks/looks/clean.json`; `tests/acceptance/418/helpers.ts` (a physical look, `ao`'s fields,
  `mark.box@1`, `sky@1`, the scene's `requires`); `tests/acceptance/433/helpers.ts` (`useShow`, `useDir`, `runShow`);
  `tests/acceptance/1634/helpers.ts` (`lane`, `inconclusive`); `tests/acceptance/2054-redraft-5560/` (judgeMachine
  off the reference Mac; `lane.json`); `scripts/benchmark.mjs` (`fingerprint`, `judgeMachine`).
- For the second redraft also: `crates/deep-show/tests/inset_fallback.rs` (a `scene` document presented through
  `deep_show` with a session: no `id`, no `layers`, no item `layer`; the shipped clean look kept by its sha256 and
  named `look: {asset: 'clean@1'}` with a string license; a `perspective` camera by `position`/`target`/`fov`),
  `hatched_solid.rs` and `render_field_on_axes3d.rs` (`sky@1`'s `top`, `low`, `ambient_top`, `ambient_low`),
  `tests/acceptance/959/docs.ts` (a `scene` document holding `logic@1` items requires `scene3d` and `logic`),
  `crates/deep-show/src/scene3d/look.rs` and `crates/deep-canvas-scene3d/src/look.rs` (a 3D look's `ao` is read from
  the look named by asset; `basis` defaults to drawing), `crates/deep-canvas-marks/src/modules/looks.rs` (`ao`'s
  fields).
- The dispute statements handed to this job. No other branch, PR, `tests/acceptance/5876*` folder, issue comment or
  run log was read.

## The second dispute: the first redraft's fixture was refused

On the reference Mac, at a head with `frame_cost`, none of the first redraft's three tests reached a read: each
stopped at "the revision without the pass is presented". `deep_show` answered `document.validate` `unknown_field`
errors at `layers` and at every item's `layer` ("the layer and its writer come from the connection, never the
payload"). The first redraft had copied those fields from #418's documents, which are drawn by `deep-gpu`, not
presented by an agent's connection. This redraft shapes the document as the base presents documents through
`deep_show` with a session, and re-checks every other field against a base test that presents it:

| Field | Was | Now | Base source |
|---|---|---|---|
| `layers`, item `layer` | `main`, writer `agent-a` | gone | the refusal; logic_canvas.rs, inset_fallback.rs |
| `requires.modules` | `scene3d`, `effects` | `scene3d`, `logic` | 959/docs.ts (a scene with logic items) |
| the look | clean.json made physical: `basis`, `tone_map`, `exposure`, `finish`, `deband`, `bloom`, `ground_3d`, `ao` | clean.json with two roles and `ao` only | inset_fallback.rs (clean on a scene), looks.rs (`ao`'s fields) |
| `assets.<look>.license` | an object | `'Apache-2.0'` | inset_fallback.rs |
| camera | `orbit` | `position`, `target`, `fov` | inset_fallback.rs, hatched_solid.rs |
| `sky@1` | `ambient_top`, `ambient_low` | also `top`, `low` | hatched_solid.rs |

The look's basis stays the clean look's own (drawing): `scene3d.ao` turns on from the look's `ao` alone
(`passes.rs`), whatever the basis, so nothing else about the look changes between the revisions.

## The first dispute, and how this fixture answers it

The first draft compared a bare 3D scene with the same scene plus eight full-screen glass planes and counted every
row but the planted pass's and the eight planes' as untouched. On the reference Mac the module rows `scene3d` and
`motion` and the pass row `scene3d.output` also read `outside_spread: true`. The owner ruled (2026-12-21) that
removing eight items changes the work those rows measure, so they were never untouched.

This redraft makes "untouched" a claim the design itself backs:

- **The planted pass is removed without removing anything else.** The two revisions are one document: a camera,
  a floor and three `mark.box@1` boxes under a `sky@1`, and two `logic@1` counters, `tick_a` and `tick_b`, at
  3024 × 1964 (the reference display's full screen the cost model fits at). They differ only in their look asset,
  the shipped clean look with two roles added: the revision with the pass has `ao: {radius 0.5, strength 1,
  samples 8, resolution full, …}` (eight samples a pixel, so the pass shades every pixel eight times), the other
  `ao: 'none'`. The design says
  ambient occlusion is "drawn only while the look has ao on", and at the base `scene3d.ao` turns on from the look's
  `ao` alone. So items, their posing and evaluation, the input track and the logic programs are the same in both.
- **Untouched rows are the two logic items, and only they.** The Meter section says each pass "is charged only the
  part of its interval after every earlier pass's interval ends", and the cost model that `scene3d.output`'s interval
  holds geometry's: on Apple's GPU, taking one pass out moves the charges of the passes around it. And the module
  rows' CPU time includes encoding the frame, which has one pass fewer. So no other pass or `scene3d` module row is
  claimed untouched. A logic item's step time is the logic module's work over its program and the input track (Check
  input: logic kinds; logic_canvas.rs): `COUNTER` reads only `press` and writes its own memory, reading nothing the
  scene draws. Those rows, which the read must report with `kind: logic`, are the untouched rows; the test asserts
  each reads `outside_spread: false`. Any other `against` row may read either way.
- The planted pass's row is found by its id, `scene3d.ao`, the pass name the base registers.

## The surfaces

- `deep-show run` with one scenario line (logic_canvas.rs, #433's `runShow`): `deep_show` twice (the revision
  without the pass, then the one with it, which is current), `track` with `load` (four presses on `press`; its reply's
  `hash` is the track's sha256), then `deep_query {session, doc, what: 'frame_cost', of: <track sha256>, at: 'step',
  window: 120, against: <rev>}` from the issue's Fields line. The scenario runs twice: once to learn the track's hash
  and the revisions' `rev`, once more with the read.
- The read's `against: [{id, before_ms, after_ms, outside_spread}]` and `rows: [{kind, id, …}]` (Fields).
- The planted twin is `planted: 'frame_cost_other_track'` on the scenario line, as the base names its planted
  programs there.
- `scripts/benchmark.mjs`'s `judgeMachine`, run in a child process by #1634's `lane`.

## Runs on

The issue: the reference Mac under the GPU lease, INCONCLUSIVE anywhere else. Every test makes its read first, then
asks `judgeMachine`; off the reference Mac it ends `INCONCLUSIVE:` (an `expect.fail`, never a pass), with the read
shown. On the reference Mac a read that itself says `INCONCLUSIVE` (in `status`, `verdict` or `outcome`, the issue's
criterion 5) also ends INCONCLUSIVE, not a pass.

## Contrast: the wrong program each test fails on

| Test | File | Fails on |
|---|---|---|
| without the look's ambient occlusion | against.test.ts | the base (no `frame_cost`); a read with no `scene3d.ao` row, one whose `after_ms` isn't lower or whose `outside_spread` isn't true; a spread so wide nothing is outside it; a comparison that flags work the removal left alone, such as the logic counters, or omits them |
| against itself | against.test.ts | a comparison whose spread is too narrow to hold run-to-run noise, or that compares unlike runs, so a row reads true against the same revision |
| `frame_cost_other_track` | other-track.test.ts | the base (an unknown `planted` refuses the scenario); a comparison that replays another track and still answers `against` rows, or fails without naming the read's track hash and the other one (hashes of the fixture's own program and looks don't count) |

## Run them

They build `deep-show` with `--features full` (#433's `useShow`) and draw on the GPU, so the folder runs alone
(`lane.json`); `against.test.ts` is timing-dependent and is its timed file.

```sh
npx vitest run --root tests/acceptance/5876-redraft-2cdd10ee --no-file-parallelism
npx tsc -p tests/acceptance/5876-redraft-2cdd10ee/tsconfig.json
```

Under this repo's rules, tests run under `node scripts/throttle.mjs test --wait <min> --` and builds under the lease.
Each test writes into its own temporary folder (the evidence store) and deletes it.

## What this job could not settle from the issue and design alone

- The read's revision handle: `against: revision` is given the `rev` number a `deep_show` reply carries at the base.
- How the read says INCONCLUSIVE, and how the planted twin's failure is shaped: the test looks for `INCONCLUSIVE` in
  `status`, `verdict` or `outcome`, and for the twin requires no `against` rows and both hashes anywhere in the reply.
- That the clean look with `ao` presents on a `scene` document with `logic@1` items and `controls`: no base test
  presents exactly that; each field follows a base test that presents it (table above). The implementing session
  reads this folder at the base and returns only whether both revisions present and the track call answers a hash.
- Nothing was run: no build, no vitest. `tsc` was run and is clean. The base reading and the reference Mac's reading
  are the implementing session's.
