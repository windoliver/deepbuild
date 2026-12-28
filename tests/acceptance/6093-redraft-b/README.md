This folder was written blind at the base commit 6b41dfceab as #6093's redraft b of criteria AC1, AC2 and AC4.

# Acceptance tests for #6093 (redraft b): the storybook castle opens and draws, is at night, and has a sparkle trail

Written from the issue (its opening, Scope and criteria), the design sections it links (`node scripts/design-section.mjs
--issue 6093`: Builder, Sky `sky@1`, Particles `particles@1`: trails and mesh draws, Look `look@1`: bloom, and Scenes,
physics and the canvas core) and the base commit, by a job that saw no implementation, plan, branch or other worktree.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Files

| File | Criterion | What it holds |
|---|---|---|
| `ac1-opens-and-draws.test.ts` | AC1 `#6093.eb2fcb68` | the storybook castle drawn at 0 s, the middle of its span and its end; its planted twins |
| `ac2-night.test.ts` | AC2 `#6093.9efacc29` | the middle frame's top fifth, moon, stars and warm highlights; its planted twin |
| `ac4-sparkle-trail.test.ts` | AC4 `#6093.397a7779` | two frames 0.5 s apart, with and without the trail; its planted twin |
| `helpers.ts` | | the drawing, the readings and the judges |
| `lane.json` | | the folder runs alone (`binary`) |
| `BASE-FAILURE.txt` | | what each test read at the base |

## The surface

`deep-gpu run` with one `view3d` call per time: the document as a file, its look as an object, `size: [1280, 800]`,
`fps: 60`, `from` and `capture` the frame number `round(t × 60)`, one frame, and the pack folders its `packs` name
(`deepbuild/<name>@<version>` is `packs/<name>-<version>`). The app's 3D view draws what render-back draws (#3517), and
render-back is this call, so the call is the smallest real surface the criteria's pictures come from. The time span is
the document's `transport.span`; the middle is half of it. The build and the call's plumbing are
`tests/acceptance/418/helpers.ts`'s, imported unedited.

## Readings

- **No item refused** (AC1): the call's reply carries no `code`, and no frame notice's code reads as a refusal
  (`refus`, `unknown_kind`, `skipped`). Other notices are allowed: the castle draws every frame with
  `lights_over_budget`, which names lights the view doesn't shade, not an item refused.
- **Nonblank** (AC1): no more than 99 % of the final frame's pixels share one color (6 bits a channel).
- **Night** (AC2): the mean OKLab L and b of the final frame's top fifth (rows 0 to 159). The sky is where the object-ID
  target holds no item. A bright patch is a connected run of sky pixels whose OKLab L stands more than 0.12 above the
  mean L of the sky within 40 px; a patch touching an item or the frame's edge is set aside, as glow around a window or
  a lantern. The largest patch is the moon: at least 12 px across in both directions and at least 60 % of its box
  filled. Every other patch is a star; the moon's brightest linear luminance must exceed each star's. A warm highlight
  is a pixel of OKLab L at least 0.6, chroma at least 0.05 and hue from 20° to 105°.
- **Sparkles set aside** (AC2): the moon, the stars and the warm highlights are read on the middle frame drawn with the
  document's `particles@1` items removed, since sparkles crossing the sky are neither the moon nor stars, and the
  criterion names the windows, gate and lanterns as the warm highlights. The top fifth is read on the frame as drawn.
- **Moves** (AC4): the frames at the middle less 0.25 s and the middle plus 0.25 s, compared pixel by pixel on the
  final target. Removing the trail removes every `particles@1` item and every channel whose target is under one.

Not held here: that the trail winds up around the central spire (its shape is AC3's and the taste call's to judge).

## Planted twins

- AC1: the castle, at its own 0 s, 12 s and 24 s, passes the same reading, `lights_over_budget` and all. Two wrong
  documents each fail on their own reason at all three times, and on no other: the castle with only its camera and
  `packs: []` is not checked and draws one flat color, so it reads blank; the castle with only its camera and its pack
  still listed expands nothing, so `document.validate` refuses it whole (its `id` and `layers` are absent and the
  camera's layer resolves to none), and it reads refused.
- AC2: the castle at dusk (its sky has stars and no moon) at 12 s fails on its moon.
- AC4: the castle at 11.75 s and 12.25 s fails: it holds no `particles@1` item, and with none removed its orbiting
  camera and drifting puffs still move.

## Facts of the base the tests allow for

Not yet shown on the base in this job's world: its probe needed the `deep-gpu` build, which got no grant
(`BASE-FAILURE.txt`). They are stated by the job's brief and read in the base's code (`view3d_args.rs` `packed` and
`lowered`, `view3d_reply.rs` `Notice`); the AC1 and AC4 twin tests show them when they run:

- `packs/examples/castle.json` with `castle.look.json` draws with a `lights_over_budget` notice naming about 33 lights.
- An item of an unknown kind is skipped with no refusal and no notice, in a document that lists no packs and in the
  castle, whose items expand through its pack. A document that lists packs while none of its items expands is checked,
  and the check refuses it whole: the AC1 refused twin is built that way, and the blank twin lists no packs so that it
  is drawn. A coordinator's run of this suite on another tree, at main's 8ee0bf7d77, saw the castle with only its camera
  and its pack still listed refused by `document.validate` at 0 s, 12 s and 24 s.

## Run them

```sh
npm ci
DEEP_LEASE_WAIT=120 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6093-redraft-b --no-file-parallelism
```

Each file brings the debug `deep-gpu` up to date with cargo before its tests (a no-op after the build above), honouring
`CARGO_TARGET_DIR`. Off macOS the tests fail as not run on the reference platform, never pass.
