# Acceptance tests for #6229: the exported web page draws a 3D scene's particles, and says what it doesn't draw

Written blind from issue #6229 (its report and three acceptance criteria), the issue it names (#5984, whose test scene
it was found on), the design and the base commit `658b8cd64158f2614387fa0854ac6945eecf2e83`. No implementation of
#6229 existed or was read, and no other branch, worktree or pull request. The implementer doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #6229 and issue #5984 (its Scope, Fields and criteria; its suite's fixture is the "test scene" #6229 names).
- The issue links no design section (`node scripts/design-section.mjs --issue 6229 --all` prints none), so by hand:
  `docs/canvas-primitives.md`'s Paths: rays, finals and the web player; Particles `particles@1` (and its trails and mesh
  draws); Effect (its Paths row: `effect@1` answers web `same`); Time remap; Export: web player (and its As built notes).
  AGENTS.md.
- At the base, for surfaces only: `crates/deep-player/README.md` ("The other shipped effects aren't drawn"),
  `crates/deep-player/src/draw.rs` (`Draw::scene` hands the renderer `shadow` and `t` alone),
  `crates/deep-player/web/element.js` (`currentTime`, `play()`, `pause()`, `probe()`'s `frames` and `backend`, the
  play loop's `requestAnimationFrame` and `performance.now`), `crates/deep-player/web/dist/sets.json` (only `full`
  holds `effects`), `crates/deep-effects-render/src/scene.rs` (`settings`: the app's frame draws particles as
  `sparks` and an arc or a wave field as `emits`), `crates/deep-show/src/export/web.rs` and `export/paths.rs` (the
  reply `{outcome, receipt}`, the receipt's `refused` and `stand_in`), `crates/deep-show/src/export.rs` and
  `export/run.rs` (`range: {still: {t}}` takes flicks and draws the frame its index falls on),
  `crates/deep-canvas-effects/src/particles/draws.rs` (`draw: {mesh: {of, orient}}`) and
  `crates/deep-canvas-effects/fixtures/arc.json` (an arc's params); the suites `5984/` (its fixture, imported read
  only), `5685/` (the page driver and the player's picture tolerance), `1042/` (a film still by `png_seq`), `4744/`,
  `5959/`, `2776/` (the receipt's `stand_in`), `267/` (a mesh draw's hidden prototype), `464/` (`decodePng`),
  `526/gpu/` (`useBin`); `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, `scripts/lanes-lists.mjs`.

## Criteria, IDs, tests and twins

IDs are `scripts/proof-change.mjs`'s: `#6229.` and the first 8 hex digits of the SHA-256 of each criterion's text,
trimmed, white space collapsed. Each test's title starts `AC<n> #6229.<id>`. `twins.json` maps each criterion to its
planted wrong program, a value of `deep-show run`'s scenario `planted` that its second test must fail.

| Criterion | ID | Test | What it asserts | Planted twin |
| --- | --- | --- | --- | --- |
| AC1 dots and meshes at the film's places | `#6229.57af2828` | `ac1-dots-and-meshes.test.ts` | The embers (below) exported for the web and played in headless Chrome on WebGPU. After seeks to 1.5 s, 3.0 s and back to 0.8 s, and at frames 20, 40 and 60 while the page plays from 1.0 s (4/3 s, 5/3 s, 2.0 s), the page's canvas against the film's frame at the same time: on the pixels where the film shows `dots` (and again where it shows `shards`), at least 99% are within 2 code values in each of R, G and B; so are 99% of the pixels away from both. Each seek draws a frame, the play reads are not paused, the player's backend is WebGPU | `web_drops_particles`: fails naming `dots (draw: dot)` and `shards (draw: mesh)` |
| AC2 slows and stops as in the film | `#6229.ceefca93` | `ac2-hold.test.ts` | #5984's arena (its `fixtureDoc` and `fixtureProgram`, as its suite makes them) exported and played the same way. After seeks to 2.0, 4.0, 9.0, 11.2 and 11.8 s, and at 11.2 s and 11.8 s while it plays from 10.8 s, `sparks` on the page are the film's at that time (the same 99% within 2 code values). In the hold at rate 0 (logic steps 660 to 720, 11 s to 12 s), the page's frames at 11.2 s and 11.8 s, after seeks and while playing, show the same sparks (99% of their pixels, the hero's left out, within 2 code values of each other), and `hero` has moved: at least half the pixels it covers in either frame changed, and in each frame it is where the film puts it | `web_particles_ignore_remap`: fails naming `sparks` |
| AC3 the reply names an effect the page doesn't draw | `#6229.3ca82544` | `ac3-undrawn-named.test.ts` | A scene whose `effect@1` arc `bolt` jumps between two posts above a dots item, exported with `video.codec: web`: the reply is `exported`, its receipt's `stand_in` holds exactly one entry with `item: "bolt"` and `path: "web"`, whose `draws` is words, and its `refused` names no `bolt` | `web_export_omits_undrawn`: fails naming `bolt` |

The three wrong programs a run must fail:

- `web_drops_particles` *(chosen)*: the exported page's player draws no `particles@1` item, and everything else as
  shipped. Reached only through the scenario's `planted` on the `deep-show run` whose `export` writes the page.
- `web_particles_ignore_remap` *(chosen)*: the page's player draws each `particles@1` item at the document's time, as if
  no time remap targeted it; everything else, the world's remap included, as shipped. Reached the same way.
- `web_export_omits_undrawn` *(chosen)*: the web export's reply leaves out of its receipt the items whose effects the
  player's set doesn't draw; the bundle as shipped. Reached the same way.

At the base each criterion's first test fails: the page draws no particle, so AC1 and AC2 fail on the items' pixels
(the shards' and dots' pixels on the page are the film's without them), and AC3's receipt has `stand_in: []`. Each
second test fails there too, since the scenario names a `planted` the base doesn't know.

## Assumed surfaces

The issue names `particles@1`, the film, the exported page, headless Chrome with WebGPU, a seek, play, a `logic` time
remap and the export's reply, but no call or field for the new behavior. These are this job's choices, the most
natural extensions of the base's surfaces; the implementer provides exactly these, or a dispute goes to a blind redraft.

1. **The page.** The base's: `deep-show run` with `deep_show` and `export` with `video: {codec: "web"}` and
   `track: []` writes a folder whose `index.html` holds one `<deep-player>`; served over loopback, it fires `ready`,
   takes `pause()`, `play()` and `currentTime` (setting it seeks and draws at once), and its `probe()` gives `frames`
   (frames drawn) and `backend`. Its canvas (`deep-player canvas`) is read with the canvas's own
   `toDataURL('image/png')` in the task that drew it, as #5685's and #1042's suites read it.
2. **Playing.** The page plays on its own loop, `requestAnimationFrame` and `performance.now`, as at the base. The test
   hands it frames of exactly 1/60 s: once the player is ready it puts its own `requestAnimationFrame`,
   `cancelAnimationFrame` and `performance.now` in the page's in place of the browser's, seeks, calls `play()`, then
   runs the player's queued frame callbacks 60 times, 1/60 s apart by that clock, and reads the canvas after the
   frames it names, with the player's `currentTime` and `paused` then; then it pauses the player and puts the
   browser's back. So a picture "while playing" is one the playing player drew, at a time the test knows to a flick.
3. **The film's frame at the same time.** `export` with `video: {codec: "png_seq"}`, `frame_rate: [30, 1]` (the
   documents' own), `track: []`, `range: {still: {t: <flicks>}}` and `size` the page canvas's own (which must keep
   the piece's 640 × 360 shape), one PNG, as #1042's suite takes the app's still. Every time read is on the 30 fps
   grid, so the still's frame index falls on the time the page drew; a page time more than 1 µs off the grid fails.
4. **The player's stated picture tolerance.** #5685's suite holds the web player's frame to the app's still at
   "at least 99% of pixels within 2 code values in each of R, G and B", the only page-against-app tolerance the base
   states. Here it is held over the pixels an item covers in the film (the pixels where the film's frame with it differs
   from the same document's frame without it by more than 2 code values), so a missing or misplaced particle can't hide
   in the share of a whole frame, and in AC1 also over the rest of the frame, so particles drawn where the film has none
   fail too. Each item covers at least 50 pixels in every film frame read, or the fixture can't hold the criterion and
   the test fails saying so.
5. **"Says so in the reply, naming the item".** The export's reply is the base's `{outcome: "exported", receipt}`, and
   the receipt's `stand_in` (the design's list of what the web path draws in an item's place, Paths) holds one entry
   for each item whose effect the player's set doesn't draw: `{item: <item ID>, path: "web", draws: <words>, …}` (other
   members, such as `entry` and `receipt`, are not read). The export is not refused for it.
6. **The effect the set doesn't draw** is an `effect@1` of kind `arc` (`bolt`), drawn in the app's frames as an
   emission pass (`emits`) and handed nowhere by the player, whose README says the other shipped effects aren't drawn.
   The issue asks the page to draw particles, not arcs.
7. **Hiding an item for a film's frame without it**: dots and shards are left out of their documents; the arena's
   `sparks` are left out with their remap `slowmo_sparks`; the arena's `hero` mark, which its world's output moves, is
   kept with `visible: false`. The mesh draw's prototype `shard` is a `mark.box@1` with `visible: false`, as #267's
   suite hides its prototypes.
8. **The planted names** above, each reachable only through `deep-show run`'s scenario `planted`.

## The fixtures

All made at test time; no personal data; CC0. Each document is 640 × 360 at 30 frames a second in #5984's look
`arena-dusk` (`FIXTURE_LOOK`: a near-black ground, amber `accent`, pale `stone`), put in the evidence store.

- **The embers** (AC1), 4 s: a camera at (0, 1.6, 7) looking at (0, 1.2, 0), a floor and a post, and two
  `particles@1` items: `dots` at (−1.6, 0.2, 0), 256 at most, 60 a second, life 1.5 s, ballistic at 2 to 4 m/s under
  gravity with drag 0.2, `draw: dot`, 8 px, `accent`; and `shards` at (1.6, 0.2, 0), 64 at most, 24 a second, the
  same motion, `draw: {mesh: {of: [shard], orient: tumble}}`, the hidden 0.18 m `stone` box `shard`.
- **The arena** (AC2): #5984's 20 s fixture as its helpers make it, unchanged: the world `arena` at 120 Hz under
  `slowmo`, the `rate: document` hero walking at 1.5 m/s, six chunks, and `sparks` under `slowmo_sparks`, both remaps on
  `clock.rate`, which its rules set to 1, 1/4 from 3 s to 5 s and 8 s to 10 s, 0 from 11 s to 12 s, and 1/4 from 14 s
  to 16 s. Its logic program is assembled by #545's assembler, as #5984's suite builds it.
- **The bolt** (AC3), 4 s: two 2 m posts at x = ±1.5, `bolt`, an `effect@1` arc from `post_a` to `post_b` with
  #508's fixture params, and a `dots` item in front.

## Run them

```sh
npm ci
git fetch origin '+refs/player/*:refs/player/*'   # a fresh clone: the committed player deep-show's build lays into web/dist/<set>/
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6229 --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/6229/tsconfig.json
rm -rf tests/acceptance/6229/node_modules
```

Each file builds `deep-show` (`-p deep-show --bin deep-show`, its default `full` features) once through
`scripts/lease`, as #526's `useBin` does, and `ac2-hold.test.ts` also #545's assembler, as #5984's suite does. The
export embeds the committed player (`crates/deep-player/web/dist/sets.json` names it); a player that draws particles is
the implementer's to build and commit. AC1 and AC2 need Google Chrome (`CHROME_BIN`, else the one in `/Applications`)
with a WebGPU adapter, headless, on this machine's loopback alone; each run has its own profile, server and folders,
and Chrome is stopped by its PID. `lane.json` runs the folder alone, since it draws on the shared GPU, with every file
slow. Every test passes its own 2-hour timeout, and every wait is for an event with one deadline.

None of these is a pass: a build with no grant fails `INCONCLUSIVE:`; a film frame the export can't draw here
(`gpu_unavailable`, `unsupported_platform`, `encoder_unavailable`) fails `INCONCLUSIVE:`; no Chrome, a Chrome that opens
no DevTools port, a page Chrome doesn't load, no WebGPU adapter, or a player on another backend fails `BLOCKED:`.

**The base run is owed.** This job ran no build, browser, GPU or timed run; there is no `BASE-FAILURE.txt` yet. It ran
only the type check (`npx tsc -p tests/acceptance/6229/tsconfig.json`, exit 0) and the comment and wait ratchets, which
name nothing in this folder.

## Readings where the issue leaves a choice

- **"At the same places as in the film's frame at the same time, within the player's stated picture tolerance"**: the
  page's pixels against the film's on the pixels each item covers in the film, to #5685's tolerance (Assumed surfaces
  4), so a particle missing, misplaced or drawn at another time fails, and a frame otherwise alike can't carry it.
- **"Both after a seek and while playing"**: seeks forward and back while paused, and frames the playing player drew
  on its own loop (Assumed surfaces 2).
- **"Drawn as dots and one drawn as meshes"**: `draw: dot` and `draw: {mesh: {…}}`, two items in one scene, each
  judged on its own pixels.
- **"Slows and stops in the page as it does in the film"**: the sparks are the film's at a time at rate 1, at two
  times in the slow spans, and in the hold; a page that drew them at the document's time differs at all but the first.
- **"Two frames read during a hold at rate 0 show the same particles"**: the page's frames at 11.2 s and 11.8 s, both
  in the hold from 11 s to 12 s, read after seeks and again while playing, are alike where the film shows the sparks
  in either, leaving out the hero's pixels; the film's two frames are first checked to be alike there.
- **"The character beside them has moved"**: at least half the pixels the hero covers in either frame changed, on the
  page as in the film, and in each frame the page shows the hero where the film does.
- **"Until a set draws an effect"**: an effect the player's sets draw in no frame; the arc is that effect here
  (Assumed surfaces 6). **"Exporting a page that uses it says so in the reply"**: the export still writes the page, and
  its reply's receipt lists the item in `stand_in` on the web path, naming it by its ID.

## Not tested, because no criterion reaches it

Ribbon, puff, spark and streak draws on the page, links, `particles.stepped@1`, 2D particles; other effects (a plume,
a wave field, bloom, dirt, edges, strokes, a look's grid) on the page or in the receipt; the receipt's words beyond
`draws` being words; the page's own notice; a player module set other than `full`; budgets and frame times.
