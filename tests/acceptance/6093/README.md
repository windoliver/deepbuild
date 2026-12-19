# Acceptance tests for #6093: a storybook castle at night

Written first, blind, from issue #6093 (title, body and six criteria; no comments), the design sections it links
(`node scripts/design-section.mjs --issue 6093`: Builder, Sky `sky@1`, Particles `particles@1`, Look `look@1`: bloom,
Scenes, physics and the canvas core) and base commit `2f549b7ecb` ("Merge pull request #5978 …"), by a job that never
saw an implementation; no other worktree, branch or pull request was read. The implementer doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## The surface

The 3D view's render-back, `deep-gpu run` with `view3d` calls (#3517: the app's 3D view draws what render-back
draws), reused from `../422/helpers.ts`: each time is its own call at 1280 × 800, `fps` 60, `from` the time's frame,
one frame, with the document's packs. A refused call (`code`) or a frame notice naming items (`item`, `lights`,
`dropped`) counts as an item refused. The document checks read the JSON itself.

## Readings (mine where the issue leaves them open)

| Criterion | File | Reading |
|---|---|---|
| `#6093.eb2fcb68` opens and draws | `ac1-opens.test.ts` | the document is `[1280, 800]`; at 0 s, half the span and the span's end the view refuses nothing and leaves nothing out; a frame is nonblank when at least 1 % of its pixels differ from its most common color by more than 8 levels |
| `#6093.9efacc29` night | `ac2-night.test.ts` | middle frame: the mean OKLab of the top 160 rows has L < 0.40 and b < 0; the moon is the largest 4-connected shape of sky pixels (object-ID 0) at least 0.25 OKLab L above the sky's mean, at least 12 × 12 px and filling 60 % of its ellipse, its peak linear luminance above every other such shape's; warm highlights are castle pixels (object ID set) with L ≥ 0.7, chroma ≥ 0.06 and hue 25° to 105°, at least 0.3 % of the frame |
| `#6093.b59f1c47` towers and spires | `ac3-spires.test.ts` | a spire is a `lathe@1` whose outline's top point has r ≤ 1 % of its widest, height over base radius ≥ 2.5 (the item's scale applied), and a band whose material's color (hex sRGB, linear triple, or a look role) has OKLab L ≥ 0.5, chroma ≥ 0.05 and hue 50° to 110°; a round tower is a full-sweep `lathe@1` with no `rim` whose outline rises straight (r within 10 %) at least a diameter |
| `#6093.397a7779` the trail | `ac4-trail.test.ts` | a `particles@1` item; final frames at half the span and 0.5 s later differ in at least 200 px; the document with every `particles@1` item (and channels on them) removed draws those two times pixel for pixel alike |
| `#6093.aba25401` castle kept | `ac5-castle-kept.test.ts` | against `git merge-base HEAD origin/main`: both castle files byte for byte; no changed or untracked path under `tests/acceptance/` or `tests/goldens/`, and no `TASTE.json` anywhere, outside `tests/acceptance/6093/` and its redrafts |
| `#6093.ccbf29a8` shown to you | `ac6-taste.test.ts` | draws the middle frame to `target/acceptance/6093/storybook-castle-middle.png` and needs `TASTE.json`: `issue` 6093, `criterion` `#6093.ccbf29a8`, `verdict` `looks_right` or `looks_wrong`, `who`, `when` (ISO 8601), `maker` (a person or an agent), `screenshots` `{"storybook-castle-middle.png": <sha256>}`; none, or one on another picture, is INCONCLUSIVE |

Not held by a number: that the trail winds up around the central spire, that the bridge, gate and lanterns exist, and
the picture's charm; the taste call covers them.

## Planted twins

Each criterion's second test runs its judge on wrong documents made in the test, each of which must fail:
the dusk castle example (`packs/examples/castle.json` with its look) standing in for the new one (AC2, AC3, AC4); an
added item of an unknown kind and a document of only a camera (AC1); the storybook castle with its sky's `moon` taken
out, and with every light, lamp and `emissi*` field taken out (AC2); its spires blunted to half their width at the
top, its spires' `bands` taken out, and a `composites.tower@1` added (AC3); its camera's `fov` keyed to widen 10° over
the span, and its trail removed (AC4); a `castle.json` one byte longer, and an edited castle suite, golden and taste
record in the changed list (AC5). The twins are documents, so no `twins.json`: `scripts/proof-runs.mjs` plants only code.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6093 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6093/tsconfig.json
```
