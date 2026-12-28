# Acceptance tests for #5792: the normal and emission targets hold only the visible surface

Written first, from issue #5792 (What was seen, Scope, its four acceptance criteria), the design sections it links
(Effect and GPU operator: target inputs; Look `look@1`: ink edges) and base commit `62627a1b56` (the head of #4867's
ink edges), by a job that never saw an implementation; no other branch, worktree or pull request was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What the base already does, which these tests don't credit

`deep-gpu run`'s `view3d` draws a document's 3D writer layers under the call's `look`; its reply's `surface.msaa` is
the geometry pass's sample count (#1173), 4 on Metal. A look with `edges` builds the core normal target (#4867); the
normal pass draws every opaque solid with no face culling against the frame's resolved depth, `GreaterEqual`, no depth
writes, bias `{constant: 64, slope_scale: 1.0}`, and the emission pass uses the same depth state. A document's pass
operator loads a core target through its input `{op: core, output: normal | emission}` (#431), and `view3d`'s
`pre_tone` target (#418) reads back the linear image after the effects chain, before the tone map. A pass that reads
the emission target builds it. `view3d`'s own `normal` target is #968's water normal, (0, 0, 0) where no water is
drawn, so these tests don't read it. No `view3d` field draws a view at one sample a pixel: the base ignores `msaa`.

## Run them

```sh
npm ci --prefer-offline --no-audit --no-fund    # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5792 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5792/tsconfig.json
```

Each file builds `deep-gpu` once in `beforeAll` (#449's `useBins`: `cargo build --locked --bin deep-gpu`, honoring
`CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0` and `NO_COLOR=1`) and runs a copy from a
temporary folder, so `lane.json` runs the folder alone. A planted program is `deep-gpu run --planted <name>`. Every
reading comes from frames drawn on Metal: off macOS, or where a reply says `unsupported_platform`, a test fails with a
message starting `INCONCLUSIVE:`, never passing. No test reads a timing.

`BASE-FAILURE.txt` is the run at the base on an Apple-silicon Mac: all four tests fail. The normal target holds a
hidden face's normal on 248 pixels of the visible face (a column of 62 under each of the four plates, rows 86 to 147),
and the emission target the plates' (4, 0, 0) on 62 (under the 89° plate), at both readings; the base ignores
`msaa: 1` and draws 4 samples a pixel; each planted name is refused as `bad_input`.

## The fixture

One orthographic view straight down −Z at 320 × 200, `view_width` 8 m (40 px a metre), aimed at (0, 1.25, 0). The
visible face is the front of `panel`, a `slab@1` over x −3.5 to 3.5 and z −0.2 to 0, 2 m tall: its face at z = 0 looks
at the camera with normal (0, 0, 1), and its material emits (0, 1, 0) at strength 1. Behind it stand four plates, each
a `slab@1` 1.6 m tall, 1.5 m long and 4 mm thick, its near end at z = −0.21 (1 cm behind the panel's back), turned so
its two long faces stand at 85°, 87°, 89° and 89.5° to the view (their normals 5°, 3°, 1° and 0.5° off ±X), and
emitting (1, 0, 0) at strength 4. Each plate's near edge sits 0.05 px left of a pixel centre (columns 60, 120, 180 and
240), so its edge-on sliver covers a column of pixel centres. The panel comes first in the scene's order, the plates
after it. The look is #4867's ink look with `edges: {role: ink, width: 1, angle: 30}`, so the frame builds the
normal target.

Each test reads a target through one more item, the pass `copy` in the effects chain: it loads the core target it
names (`normal` or `emission`) at its own pixel and writes its x, y and z as the frame's color, keeping color's alpha,
so the frame's `pre_tone` holds the target. Nothing on the visible face's interior draws ink: a flat face draws no line.

A pixel of the visible face is one 2 px or more inside the panel's front outline (x 22 to 297, y 72 to 147: 276 × 76
pixels). Each test draws the fixture twice in one `deep-gpu run`: once with `msaa: 1`, once at the view's MSAA count;
the first reply's `surface.msaa` must read 1 and the second's more than 1.

- Normal: every pixel of the visible face reads a normal within 1° of (0, 0, 1). A pixel off it is reported, and named
  "a hidden face's normal" when it is within 2° of a plate's face normal.
- Emission: every pixel of the visible face reads (0, 1, 0) within 0.02 a channel. A pixel off it is reported, and
  named "a hidden face's emission" when it reads (4, 0, 0) within 0.1.

## Criteria

- **#5792.a3528566** (`ac1-visible-normal.test.ts`). The normal target of the fixture, at `msaa: 1` and at the view's
  MSAA count: every pixel of the visible face reads its own normal.
- **#5792.0dc89627** (`ac2-planted-twin.test.ts`). `--planted normal_hidden_face_through_bias` keeps the base's normal
  pass, the hidden face's normal written through the current bias: the same check fails, naming a hidden face's normal
  on a pixel of the visible face.
- **#5792.678ccda2** (`ac3-visible-emission.test.ts`). The emission target of the same fixture, at both sample counts:
  every pixel of the visible face holds only its own emission. Its planted twin, `emission_hidden_face_through_bias`,
  keeps the base's emission depth state and fails, naming a hidden face's emission.
- **#5792.496dcec1** (the energy-stores lesson's ink at t 2, 10, 15, 22, 30 and 36 s) is not in this suite: it is a
  reviewed picture, proven by the lesson's contact sheet, not by these tests.

## Planted programs

| Name | Wrong program | Must fail |
|---|---|---|
| `normal_hidden_face_through_bias` | the normal pass as the base draws it: no culling, `GreaterEqual` against the resolved depth, bias `{64, 1.0}` | a hidden face's normal on the visible face |
| `emission_hidden_face_through_bias` | the emission pass as the base draws it, with the same depth state | a hidden face's emission on the visible face |

## This job's inventions

Every name below the issue and the design don't give is this job's, the smallest the criteria need:

- Call field on `view3d`: `msaa: 1`, the geometry pass draws one sample a pixel (absent: the view's MSAA count), and
  the base's reply field `surface.msaa` says so.
- Reply fields: none new. The targets are read through the base's operator input `{op: core, output}` and its
  `pre_tone` target.
- Planted names: the two above.

## What was interpreted

- "A hidden face behind it at 85–89.5° to the view": the angle between the face's normal and the view direction, so
  89.5° is 0.5° from edge-on. Four plates cover the range at 85°, 87°, 89° and 89.5°.
- "At 1× and at the view's MSAA count": the geometry pass's samples a pixel, read from the reply's `surface.msaa`; the
  normal and emission targets stay one sample a pixel either way.
- "Reads its own normal": within 1° of the face's world normal, which leaves room for a half-float target.
- "Holds only the visible face's emission": every pixel of the visible face holds that face's emission, so an empty
  target fails as a stray one does.
- "Reads its own normal in the normal target": read as a pass reads it, through `{op: core, output: normal}` (the
  design's operator input; the issue names "a future pass" among the target's readers), copied to color and read back
  in `pre_tone`. `view3d`'s target named `normal` is #968's water normal, not this one.
