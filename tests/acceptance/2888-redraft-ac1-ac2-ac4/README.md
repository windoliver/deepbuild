# Blind redraft of #2888's AC1, AC2 and AC4

A blind redraft (AGENTS.md, Proof; design: Dogfooding) of three criteria of `tests/acceptance/2888/`, written at
`01ae3ae58`: the base `9ed09eace` (origin/main) plus that suite, nothing else. The job saw no fix, no branch, no pull
request and no other session's work. It replaces `ac1-cascades.test.ts`, `ac2-local-maps.test.ts` and
`ac4-estimate.test.ts` of the first draft; AC3, AC5 and AC6 stay with the first draft. The first draft is not edited.

## What was read

- **The issue**, #2888: its account, Scope, criteria, Runs on and Proof.
- **The design** it links: Light policy: cascades and local shadows (the Cost line's "3 MB per point light at 512 px
  with 16-bit depth"), The cost model, Meter and degrade ladder (a writer's memory counted "at its allocation's size as
  the device reports it ... with padding"), Numbers version 0 has to hold. **AGENTS.md.**
- **The first draft**: its README, `BASE-FAILURE.txt`, `helpers.ts`, `probe/main.rs`, the three tests above, its
  `twins/` and `twins.json`.
- **`crates/deep-scene3d-render/tests/held_memory.rs`** (what a renderer holds: the device's allocated size, drained,
  before a renderer and after its frames), and at the base `shadow.rs` (`SIZE`, `FORMAT`), `local.rs` (`bytes`,
  `Locals::ensure`) and `deep-gpu/src/memory.rs`.
- **The dispute**, as the implementer reported it: AC1's 34,000,000 B can't be met by any four-layer 2048 px 16-bit map
  on Metal, and the first scene in a process that casts a shadow pays a one-time cost that the first draft charges to
  the point light's cube (and to AC1's first reading).

## How each criterion reads

**AC1 `#2888.cc2d04d5`** (`ac1-cascades.test.ts`). The issue writes #2189's device reading of the base, 67.6 MB, as
"On the merge base they hold 67 MB", and its title says the cascades "take 34 MB where they take 67 today": its
figures for the cascades are whole MB, cut, not rounded (67.6 is written 67). So "at most 34 MB" reads as a set that,
written as the issue writes the base's, is 34 MB or less: under 35,000,000 B. The issue's 34 is half of the base's 67,
the 16-bit map it asks for. On Metal a four-layer 2048 px map holds 128 KiB a layer over its texels: here the base
reads 67,633,152 B a set (67,108,864 B of texels), and the base with the shadow format set to Depth16Unorm reads
34.08 MB a set, the implementer's 34,078,720 B for a bare texture (33,554,432 B of texels). So the first draft's
34,000,000 B fails every 16-bit set of that size, which the issue's own numbers can't mean. The reading is the first draft's, a renderer's held bytes for #1903's every-pass scene less the
same scene with the sun's shadow off, divided by the renderers that draw cascades (the view and its mirror's), with one
change: each document is drawn and its renderer dropped once in the process before it is read (below). Guards: both
frames drawn with no device error, the first scene cascaded and the second not, and a set at least the 33.55 MB of
four 2048 px layers of the smallest depth format, so a reading that misses the maps can't pass.

**AC2 `#2888.6f1bc79f`** (`ac2-local-maps.test.ts`). The first draft's documents and reading (a floor and a box under
one shadowed point light or one shadowed spot, `shadowed` naming one, no `local_map`, so 512 px maps; each less the
same document with the light's shadow off), with each document drawn once before it is read. The bounds are the
issue's, as written: at most 3,200,000 B for the cube and 600,000 B for the spot's map. Guards: one local map drawn
with the shadow and none without, and each map at least its texels in the smallest depth format (3.15 MB, 0.52 MB).

**AC4 `#2888.1d04919e`** (`ac4-estimate.test.ts`, two tests). The first test is the first draft's: each of the two
scenes played by its own `envelope` call at 1280 × 800, the estimate within 10% of the device's peak, as #2189 holds
it. The second is the first draft's per-map comparison, which the issue's "a planted estimate that still counts 4 bytes
a texel fails, naming the map" needs (a map is a few MB of a peak near 80 MB, so the whole scene can't see it): the
estimate's count for the map (`held::of(..).fixed` with the shadow less without) within 10% of what the device holds
for it, read as AC2 reads it, a failure naming the map.

## The first use in a process

At the base, the first renderer in a process that draws any shadowed local light holds 1.64 MB more than the next
one, and the device keeps those 1.64 MB after that renderer is dropped: the probe reads, for one shadowed point light,
10.17 MB the first time (1.64 MB kept after the drop) and 8.54 MB again; for the spot read after it, 3.26 MB both
times, nothing kept. The every-pass scene, which casts through a point lamp and the sun, keeps 1.18 MB after its first
renderer, so its first reading is 68.22 MB a set and its second 67.63 MB. What the device keeps once a renderer is gone isn't the renderer's map: a map is the renderer's,
and `held_memory.rs`'s first test holds that a renderer lets go of what it drew. The issue's own base figures are the
second reading: 6.3 MB for the cube (6.34 MB here; the first draft's first-time reading was 7.98 MB) and 1.05 MB for
the spot (1.06 MB). So the probe draws each document once with a renderer it drops, then reads it with a second
renderer, and the tests judge the second reading; both are logged, with what the first left behind.

## Where the issue is silent, and what was chosen

- **"MB"** is 10⁶ bytes, as in the first draft (6.3 MB and 1.05 MB are 512² × 6 × 4 and 512² × 4 B in 10⁶).
- **AC1's precision** is whole MB, cut, as the issue writes 67.6 as 67. AC2's bounds carry a decimal place, and the
  issue gives its base figures there to the same or finer places (6.3, 1.05), so they are kept as written.
- **One reading after one drawing.** Drawing each document once before reading it is the smallest way to leave out
  what the process pays once; the floors above keep a reading that misses the map from passing.
- **The every-pass scene's point lamp** draws into the shadow-tile atlas (its `local` is `auto`), in the shadow
  format too; it is in both documents, so the difference leaves it out, as it should: AC1 names the cascades.
- **The view's size** is the first draft's: 1280 × 800 for AC1, 256 × 160 for AC2 and AC4's second test.

## How this differs from the first draft, and why

- **AC1**: bound 35,000,000 B (whole MB) in place of 34,000,000 B, which no 16-bit set can meet on Metal; the second
  reading in place of the first; a floor in place of "above 0".
- **AC2 and AC4's second test**: the second reading in place of the first, so the cube isn't charged the process's
  one-time 1.64 MB; a floor in place of "above 0". At the base AC4's second test now passes (6.29 MB counted beside
  6.34 MB held), as the issue expects of the base.
- **AC4's twin** is `estimate-other-format` in place of `estimate-four-bytes`: the local maps' estimate counts the
  bytes of the format they are not made with, 2 bytes a texel over 32-bit maps and 4 over 16-bit ones. Over a change
  whose local maps are 16-bit it is exactly the issue's planted estimate; at the base it is wrong too, so it can be
  shown failing there.
- **The probe** builds into `target/acceptance-2888-redraft-probe/`, so it never shares a build with the first draft's.

## Run them

```sh
npm ci --no-audit --no-fund && npm run build --workspaces     # once: vitest.config.ts needs the built packages
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/2888-redraft-ac1-ac2-ac4/ \
  --testTimeout=1200000 --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/2888-redraft-ac1-ac2-ac4/tsconfig.json
```

Off a reference Mac every test skips as `INCONCLUSIVE` (never a pass); a probe or `deep-gpu` that finds no GPU, or a
device that reports no allocated size, throws `BLOCKED`. The files write only into temporary folders they delete and
into `target/acceptance-2888-redraft-probe/` and `target/debug/`. `BASE-FAILURE.txt` says what each file got at the
base and what the twin got.
