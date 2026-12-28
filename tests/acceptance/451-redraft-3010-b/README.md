# Blind redraft of #451 AC2's refusal clause, as #3010 amends it

Criterion `#451.6846b36f`: "A world-space emitter whose anchor a logic array or a live drag moves is refused at check,
naming the anchor, and a channel-driven anchor emits at the same bucket times on a 60 Hz and a 144 Hz display". This
folder redrafts only the refusal clause, the part before ", and a channel-driven anchor", as the design lines at the
base amend it: a world-space emitter whose anchor a logic array moves is no longer refused; it is checked, and its
anchor at each birth bucket is read from the logic item's bake, as drawing reads the array at that time, a read before
the bake's oldest kept step holding that step. One whose anchor a live drag moves is still refused at check, naming the
anchor. The channel-driven clause is not redrafted here.

Written blind at base `3568465da1` ("Design: a logic-moved source is read from the logic bake, only a live drag is
refused, and the oldest-step rule (#3010)") from issue #451, the design and the base alone. The test this redraft
replaces, issue #3010's body, its pull requests and every other redraft folder were not read.

## What was read

- Issue #451, live (`gh issue view 451 --repo windoliver/deepbuild`): Scope, Fields, the four criteria.
- `docs/canvas-primitives.md`: Particles `particles@1`: space and paths (the earlier-time chain, birth buckets on whole
  multiples of the frame interval, the oldest-step rule, the live drag); Logic `logic@1`; Logic: interpolated writes
  (`hold` reads the last step at or before t, `linear` draws one step late, only drawing reads the blend); Logic:
  checkpoints and bake; Control (`handle`, a live drag); Transport (`frame_rate`, `start`). `node scripts/design-section.mjs
  --issue 451`. `AGENTS.md`, `GLOSSARY.md`.
- The first draft's `tests/acceptance/451/README.md` and `helpers.ts`; `tests/acceptance/265/README.md`, `helpers.ts`,
  `ac1-emitter-buckets.test.ts` and `ac5-refusals.test.ts`; `tests/acceptance/449/helpers.ts`;
  `tests/acceptance/486-redraft-264b/` (the `DEEP_BIN_DIR` pattern) and `tests/acceptance/326-redraft-3149/` (line
  twins and their run records).
- At the base, only for surfaces: `crates/deep-gpu-layer/src/{particles.rs,view3d.rs,view3d_args.rs,fed.rs}` (the
  `particles` call, `view3d`'s check refusal, its logic bake from `assets`, `evaluate` and `particles`);
  `crates/deep-canvas-effects/src/particles/{rule.rs,item.rs,eval.rs}` (the check's live-drag rule, the anchor at each
  bucket, the bucket of a birth); `crates/deep-canvas-scene3d/src/trail.rs` (`places`, the oldest step);
  `crates/deep-canvas-motion/src/{array.rs,trail.rs}` (a driver var reading a logic array, `logic_moved`);
  `scripts/{proof-runs,twins-lint,alone-lint}.mjs`, `docs/parallel-proof.md` (`DEEP_BIN_DIR`).

## The tests

`anchor.test.ts`, two tests, each run on `deep-gpu run --backend noop`, so nothing draws on a GPU:

- **`#451.6846b36f a world-space emitter whose anchor a logic array moves is checked, and every particle stands where
  drawing placed that anchor at its birth bucket, the logic bake's value then`.** The logic walker: the logic item
  `stride` (60 steps a second, its program WebAssembly bytes passed as `assets`) writes `x` = −2 + 0.02 k with
  `interpolate: hold` and `z` = −1 + k (0.004 + 0.00005 k) with `interpolate: linear`; two drivers place the sphere
  `walker` there (y = 0.3). `dust`, a world-space emitter anchored on it, births 37.3 particles a second, each living
  1 s and standing still where it was born (no velocity, gravity or drag), in 48 rows; the document's frame interval is
  1/30 s over 3 s. One `view3d` plays frames 0 to 90 at 30 fps with `particles: ["dust"]`, `particle_cull: "none"` and
  `evaluate: ["items/walker/at/pos"]`; one `particles` call gives `dust`'s births (row, birth time, end) on the same
  document with the walker standing still, since births don't depend on the anchor. The test holds:
  - the document is drawn, not refused: the logic-moved anchor is checked;
  - drawing places the walker where the bake puts it at every frame n ≥ 1: x as step 2n left it, z as step 2n − 1 left
    it (a `linear` write drawn one step late, at α = 0), within 1e-9 m;
  - at every frame from 31 (past the life of any particle born in bucket 0) to 90, `dust`'s evaluated-data hash (#449's:
    SHA-256 over the rows, a live row as the byte 1 and its x, y, z as f64 little-endian, an empty one as the byte 0) is
    the hash of each live row standing exactly where drawing placed the walker at its particle's birth bucket, the
    frame at ⌊born × 30⌋, as `evaluate` reported it; at least 30 rows are live, as many as the frame reports.
- **`#451.6846b36f a world-space emitter whose anchor a live drag moves is refused at check, naming the anchor`.** The
  dragged knob: `glow`, a world-space emitter anchored on the sphere `knob`, which the document control `slide` drags
  live (`drag_along` with `handle.item: "knob"`). `view3d` answers `{"code": "refused"}` with an error issue whose `ids`
  hold `knob`.

## Readings where the clause and the design leave a choice

- **Moved by a logic array**: an item whose position drivers write from a logic item's scalar f64 arrays, read as
  `"<logic>.<name>"` (Logic `logic@1`: a driver var reads a scalar f64 array from the bake). **Moved by a live drag**:
  the item a document control's `handle.item` names (Control: `handle`).
- **Checked** is a `view3d` call that draws the document rather than answering `{"code": "refused", "issues"}`, the
  answer the check gives before any frame. **Naming the anchor** is an error issue whose `ids` hold the anchor's item,
  the canvas core's field for the items an issue names.
- **As drawing reads the array at that time** is the walker's position as the frame at the bucket's time evaluates it,
  `view3d`'s `evaluate`. The display runs at the document's frame rate, so every frame is a birth bucket. The logic
  item steps twice a bucket, so a read at a particle's own birth time, in the middle of a bucket or at the frame drawn
  now differs from the bucket's value in `x`, and the `linear` array tells drawing's blend from the stored value in `z`.
  Births fall at k ÷ 37.3 s, so apart from the first, at t = 0, which no judged frame sees, every birth and death lies
  at least 8e-5 s from a frame or a bucket boundary, and no edge decides.
- **The oldest-step rule** can't be reached by an emitter: births fall at whole multiples of 1/rate from t = 0, so no
  birth bucket lies before step 0, and the earliest is step 0's own time. The test judges no particle born in bucket 0
  and no drawn place at frame 0: there a `linear` array's drawing reads "step −1", before the bake's oldest kept step.
  At the base the walker is drawn at z = 0 at t = 0, the blend from an unwritten 0 toward step 0's −1, not step 0 held;
  whether drawing at t(0) falls under the oldest-step hold is left to the owner (a finding, not a test).
- **Births** come from the base's `particles` call on the same document with the walker standing still (no logic item,
  no drivers): births in rows are a closed form of the rate, the count and the seed, never of the anchor.

## Twins

`twins.json` names five line twins for `#451.6846b36f`, each a `twins/<name>/lines.json` of wrong lines laid over the
base's source (`scripts/proof-runs.mjs`, `twinOverlay`):

| Twin | Wrong program | How it fails |
|---|---|---|
| `logic-anchor-refused` | the check's live-drag rule also refuses an anchor a driver moves (`rule.rs`) | the logic test: `view3d` refuses the document, an `out_of_range` naming `dust` and `walker` |
| `anchor-read-without-bake` | a world-space emitter no longer counts as reading earlier places, so `view3d` keeps the logic arrays out of the document its anchor is read from (`fed.rs`) | the logic test: the anchor reads no bake and isn't placed (`ref_unresolved` at `items/dust/params/emit/anchor`) |
| `anchor-read-mid-bucket` | each bucket's anchor is read half a frame interval after the bucket (`item.rs`) | the logic test: 60 of 60 judged frames' hashes differ, each failure naming `dust` and its anchor `walker` |
| `drag-let-through` | the live-drag rule refuses nothing (`rule.rs`) | the drag test: `view3d` draws `glow` |
| `drag-names-no-anchor` | the live-drag refusal keeps its code and path but drops the anchor from its `ids`, `actual` and sentence (`rule.rs`) | the drag test: the one error's `ids` hold only `glow` |

Each fails one test at its assertion and passes the other. `TWINS-RUN.txt` records each one's run; `BASE-RUN.txt` the base's.

## Run

```sh
npm ci                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease node scripts/throttle.mjs build --wait 60 -- cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/451-redraft-3010-b --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/451-redraft-3010-b/tsconfig.json
```

The file takes `deep-gpu` from `DEEP_BIN_DIR` when a run supplies it, as the lanes do, and otherwise runs `cargo build
--locked --bin deep-gpu` in its `beforeAll` (honoring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and
`CARGO_PROFILE_DEV_DEBUG=0` unless set) and copies the binary out of the target folder; a build that fails fails the
tests `BLOCKED:`. Each test writes into a temporary folder of its own and deletes it. No `lane.json`: nothing draws on a
GPU or is timed, and in a lane the binary comes from `DEEP_BIN_DIR`.
