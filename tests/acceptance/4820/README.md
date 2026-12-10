# Acceptance tests for #4820: a kept depth a later pass reads, or dropped

Written first, blind, from issue #4820 (its title, body, scope, four acceptance criteria and proof line), the design it
links and base commit `2d3d772a4` (origin/main), by a job that never saw an implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

AGENTS.md, GLOSSARY.md and `node scripts/design-section.mjs --issue 4820`: canvas-primitives' The cost model and GPU
surface. At the base, for surfaces only: `crates/deep-gpu/src/render.rs` (`Pass { name, place, order, reads, writes,
resolution, ns_per_px, determinism }`, `plan`, `RenderModule`), `crates/deep-gpu/src/view.rs` (`View::new` runs `plan`
on the module's passes), `crates/deep-gpu/tests/noop.rs`, `crates/deep-scene3d-render/src/module.rs` (`Module3`'s
passes: the geometry pass writes `linear`, `ids`, `depth`; the outlines, labels, insets, history resolve, water, shafts,
depth of field and flare read `depth`; the shadow pass `scene3d.shadow` writes `shadow` while the effects post is on),
`crates/deep-effects-render/src/frame.rs` (`shadow.resolve@1` reads `shadow`), `crates/deep-gpu-layer/src/main.rs` and
`calls.rs` (the `deep-gpu run --backend noop --planted <name>` scenario and its calls), the `StoreOp::Store` sites in
the render crates, `scripts/proof-change.mjs` (`criterionId`), and suites 1414, 4427 and 4744 for format.

## Run them

```sh
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs test -- \
  cargo test --locked --no-fail-fast -p deep-gpu --test acceptance_4820_kept
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs test -- \
  cargo test --locked --no-fail-fast -p deep-gpu-layer --test acceptance_4820_shipped
node --test tests/acceptance/4820/goldens.test.mjs
```

The `[[test]]` entries are in `crates/deep-gpu/Cargo.toml` (`acceptance_4820_kept`, `kept.rs`) and
`crates/deep-gpu-layer/Cargo.toml` (`acceptance_4820_shipped`, `shipped.rs`). Everything runs on wgpu's noop backend
or on no GPU at all, and nothing is timed.

## Surfaces the tests assume

The issue names the check, the planted pass and the passes' declared reads and targets; these names and shapes are this
job's choice.

- **`deep_gpu::render::Keep { pub target: &'static str, pub outside: Option<&'static str> }`** and a new field
  **`Pass::keeps: Vec<Keep>`**: the targets a pass keeps (stores) at its end. A target it writes and doesn't list is
  dropped there. `outside` is `None` for a target kept for the frame's own passes, and names the reader outside the
  frame (a read-back, the presented slot) otherwise; that is the scope's "says so where it declares the target". The
  tests build `Pass` with a struct literal of exactly the base's fields plus `keeps`, so `Pass` takes no other new
  field.
- **`deep_gpu::render::unread_keeps(passes: &[Pass]) -> Vec<String>`**: the check over one frame's passes, in the
  frame order `plan` gives. It returns one line for each kept target that no later pass of that frame, nor a pass of the
  next frame, reads by the passes' declared `reads`, and that isn't kept for an outside reader. Each line names the
  pass and the target. The tests run `plan` on their frames first, so both frames are legal frames.
- **The `kept_targets` call** of `deep-gpu run --backend noop` (the binary in `crates/deep-gpu-layer`). The scenario
  is `{"out": <folder>, "calls": [{"call": "kept_targets"}]}` on stdin, as #1414's tests send. Its reply is
  `{"frames": [{"frame": <name>, "passes": [{"name": <pass>, "keeps": [{"target": <t>, "outside":
  <reader or null>}], ...}], "unread": [<the lines unread_keeps returns for that frame>]}]}`. It has one entry for
  each frame it walks with every shipped pass on. Other pass fields may be there; the tests read only `name` and
  `keeps`. A refusal carries a `code`, as the binary's other calls do.
- **`--planted keeps_unread_depth`** on that binary adds the pass `planted.keeps_unread_depth` to a frame the call
  walks. That pass writes and keeps a target `planted.depth` that nothing reads, so the call must name both.

## Criteria to tests

IDs come from `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue. The node tests' titles start
`AC<k> #4820.<id>`. Rust test names can't hold `#` or spaces, so each Rust test's name starts `ac<k>_<id hex>_` and
each of its failure messages starts `AC<k> #4820.<id>`, as #4427's suite does.

| ID | Criterion | File: test | What it judges | Base |
|---|---|---|---|---|
| `#4820.88c1796d` | AC1: the list of the 18 on the issue | none | A record. Judged by reading the issue: 18 rows, each a depth attachment the render crates' sources state a store op for, with the later pass that reads it or `none`. The rows marked `none` must be what `unread_keeps` names over the base's passes (AC2's last sentence). | n/a |
| `#4820.ec5c3b7a` | AC2: the check fails a planted pass that keeps a depth nothing reads, naming the pass and the target, and passes one whose depth the next pass reads | `kept.rs`: `ac2_…_the_check_fails_a_planted_pass…` | A frame of `planted.keeps_unread_depth` (geometry: writes and keeps `linear` and `depth`) and a tone pass that reads only `linear` and keeps `slot` for the outside reader `present`. `unread_keeps` returns a line naming `planted.keeps_unread_depth` and `depth`. | build fails: no `Keep`, `unread_keeps` or `Pass::keeps` |
| | twin | `kept.rs`: `ac2_…_the_check_passes_a_pass_whose_kept_depth…` | The same shape, but the next pass `planted.reads_depth` (effects) reads `linear` and `depth`. `unread_keeps` returns nothing. | build fails, as above |
| `#4820.dc346058` | AC3: with every shipped pass on no pass keeps a target nothing reads, and every golden of those passes is unchanged | `shipped.rs`: `ac3_…_with_every_shipped_pass_on…` | `kept_targets` on noop answers with no refusal `code`. Its frames hold the scene's shadow pass `scene3d.shadow`, so the effects post is on, and a pass that keeps `depth`, since the frame's own depth is read. Every frame's `unread` is empty. | fails: the base's binary has no `kept_targets` call |
| | twin | `shipped.rs`: `ac3_…_a_planted_pass_in_the_shipped_frame…` | With `--planted keeps_unread_depth`, the same call names `planted.keeps_unread_depth` and `planted.depth` in a frame's `unread`. | fails: the base knows no such planted name and no such call |
| | goldens | `goldens.test.mjs`: `AC3 … every golden is unchanged…` | `git diff --name-only $(git merge-base HEAD origin/main)` against the working tree lists no golden: no path under a `golden/` or `goldens/` folder and no `*.golden.*` file. | passes: the base changes nothing |
| | twin | `goldens.test.mjs`: `AC3 … the golden diff names the goldens of a commit that re-recorded the castle's` | The same diff over the newest commit that wrote `tests/goldens/422` (`d81305f2c` at the base) names the castle goldens. So the check sees a golden change. | passes (it bites) |
| `#4820.7995020b` | AC4: the GPU time of the fixture with every pass on, base and change, five runs each, alternated, in a budget window on a reference Mac | none | A record on the issue. Judged by reading it: ten readings, alternating base and change, each with its machine (a reference Mac), the window's grant and the load. A timed reading here would have to start its window inside `node --test`, and no surface names "the fixture with every pass on" at the base, so this job wrote none. Per AGENTS.md, Delivery, it's best effort under load; a reading that is `INCONCLUSIVE` leaves the box unticked. | n/a |

## Choices where the issue left one

- **What the check is.** The check is a function over one frame's declared passes in the core, `deep_gpu::render`,
  beside `plan`, because "the check reads the passes' declarations and the frame's pass list". The core never imports
  an extension, so the frames with every shipped pass on are walked where every render module is linked: the
  `deep-gpu` binary, through a call on its noop backend. That is the issue's "on the noop lane".
- **Where the keep is declared.** On the pass, beside its `writes`, as `keeps: Vec<Keep>`. So the declaration is what
  the check reads, and an outside reader is named where the target is declared. Whether the declarations match each
  pass's real `StoreOp` can't be read on noop. AC1's list and the change's diff carry that, not these tests.
- **"Read by a later pass of that frame or of the next".** The tests leave the second half to the implementer. The
  planted frame has no pass, before or after, that reads `depth`. In the twin, the very next pass reads it.
- **Which targets the check covers.** The scope says depth and multisampled targets. The tests plant only depths, and
  they give every other kept target either a reader or an outside reader. So a check over every kept target and one
  over depth and multisampled targets alone both pass them.
- **"Every shipped pass on in turn".** One frame for each shipped render module, with each optional pass it can add
  turned on (scene3d's post and after passes, the mirror, water, depth of field, flare, local tone, HDR, upscale and
  the rest). The test can't name every pass blind. It requires the shadow pass, which the effects post adds, and a
  kept `depth`, and leaves the rest to the call. A pass list split over several frames (one per optional pass) also
  meets it.
- **The planted pass in the shipped frame** keeps `planted.depth`, not `depth`. The shipped frame's own depth is read
  by later passes, so a planted keep of it would be read too.
- **"Every golden of those passes".** No golden file in the repo changes against the merge base. That is stronger than
  "those passes'" goldens, and it can be read blind, since the change should touch no golden at all. That the goldens
  still pass (pixels unchanged with the dropped stores) is the implementer's run of the golden suites that draw these
  passes, such as `tests/acceptance/422/castle.test.ts`. They need the Metal GPU and aren't in this folder.

## Not tested here

AC1 and AC4 are records on the issue (above). So is the run of the check over the base's passes that names each `none`
row, and the golden suites' pixel runs.
