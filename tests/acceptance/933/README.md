# #933 acceptance: `access.game` and the toggle form

Written blind from issue #933, the design (`docs/canvas-primitives.md`: Control: actions, held actions, Narration and captions, Look `look@1`, Flicker check, Play interface `game.play@1`, Check input: playtest, Shell `shell@1`, Shots, Spawn) and the base commit `9cb951441`. No implementation of #933 was read. Scope lines also came from #219, #541, #851, #502, #184, #555, #493 and #291.

## Criteria

| File | Criterion |
| --- | --- |
| `ac01-toggle.test.ts` | 1 `#933.9a204c15`: the toggle form, plus access.hold |
| `ac02-rebind.test.ts` | 2 `#933.a38ca713`: access.rebind |
| `ac03-captions.test.ts` | 3 `#933.2440fbba`: access.caption |
| `ac04-text.test.ts` | 4 `#933.a592c786`: access.text |
| `ac05-color.test.ts` | 5 `#933.6c3bd79b`: access.color on sides |
| `ac06-motion.test.ts` | 6 `#933.5d84ad41`: access.motion |
| `ac07-hazard.test.ts` | 7 `#933.853306a8`: classes and danger |
| `ac08-size-tiers.test.ts` | 8 `#933.4dd66f80`: `min_px` and tiers |
| `ac09-taste.test.ts` | 9 `#933.6dc99e8d`: the taste call. Runs by hand. |

Each file quotes its criterion in full. `criterion(n, text)` checks the quote against the issue's ID.

## The surface

Names marked *(chosen)* are not fixed by the issue or the design. The implementation must use them as written.

### The toggle (ac01)

- `deep-input input` takes one line: `{doc, viewport: [480, 240], fps: [60, 1], planted?, ops}`. The ops are Shift `key` down/up at steps 100, 110, 300 and 310, then `advance` to step 400.
- The control is `moves: {kind: 'actions', actions: {sprint: {keys: ['ShiftLeft'], release: true}}, contexts: {play: ['sprint']}, toggle: 'rules.toggle'}`.
- The slot is the document array `arrays['rules.toggle'] = {type: 'i32', count: 4, every: <one step>, linear: false, steps: [{step: 0, changed: [[0, 1]], values: [[0, [slot]]]}]}`.
- A press is `{action: 0, repeat: 0}` and a release is `{release: 0}`, as #291 writes them.
- The replay runs through `deep-drive` `{call: 'play', document, assets, seed, track, values: ['rules.held'], span: {steps: 400}}`. The fixture program writes `held[0] = 1` on a press and `0` on a release. The test compares `checkpoints[].hash` across two plays.
- Planted program: `deep-input`'s `planted: 'actions_toggle_releases_on_let_go'` *(chosen)*, a toggle that also writes the release on let-go. At the base, `deep-input` refuses unknown planted names with `bad_input`.
- Twin (`twins.json`): `actions_toggle_ignores_slot` *(chosen)*, a toggle that ignores the slot's value. On it, slot 0 no longer releases at step 110. The proof runner lays it over the code under test. This suite ships the name only.

### access.game (ac01's no-slot twin, ac02–ac09)

- The check runs through `host.runCheck('access.game', spec, {checkout, deadline})` on a real extension hub. The hub loads `packages/checks/playtest`, and its replica is this suite's `deep-drive` pool.
- Before any play, `deepbuild.json` must list `access.game` in `checks`, and the six codes in `codes`.
- The spec is `{kind: 'access.game', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input}`, with this input:

  ```
  {piece, seed: 933, runs: 5, bots: [{policy: {pick: {moves: {from: ['left', 'right'], every: 0.5}}}}],
   span: {steps: 720}, play: {actions: {left|right|jump|sprint: {control: 'moves', action}, fire|use: {control: 'buttons', action}}},
   meaningful: [kind], hud: [item ID], sides: [{name, role}], classes: [{name, items, role, shape, danger}], tiers?: [class name], frames?: {every}}
  ```

  - `tiers` *(chosen)* is the ordered rarity tier list, by class name.
  - `classes[].items` is a collection ID of the document.
  - `frames` is the playtest's own field, used only by ac09.
- The result is a `CheckResult`. A failure counts when its `message` starts with its code (for example `access.rebind`). Names are read from the message and the test name.
  - ac07 and ac08 accept any of the six codes, because the issue names no code for classes, `min_px` or tiers.
- The fixture game is one document with these parts:
  - Controls `moves` (left, right, jump, sprint; `bindings: 'rules.bindings'`, `toggle: 'rules.toggle'`) and `buttons` (fire, use; `bindings: 'rules.bindings_b'`).
  - A 60 Hz `logic@1` item `rules`, with `settings: {reduced_motion: 0}`, writes `bindings`, `bindings_b`, `toggle`, `flash` (i32), `position`, `target`, and emits `alarm`, `steps_behind` and `hit`.
  - A `shell@1` item `game` whose settings screen writes `bindings.<action>`, `toggle.sprint`, `text_size` and `reduced_motion`. Its settings are `text_size: [100, 125, 150]` and `toggle: ['sprint']`.
  - A look with roles `ground`, `hazard`, `pickup`, `team_a`, `team_b` and `tier_1..3`, plus collections of the class tiles.
- ac01 twin: no `toggle` on `moves`, and no `toggle.sprint` row. It must fail `access.hold` naming `sprint`.
- ac02: the twin sets `buttons.bindings: 'none'` and drops fire's row. It must fail `access.rebind` naming `fire` and `buttons`.
- ac03:
  - Spawns `alarm_sound` and `behind_sound`: `{on: {list: 'rules.occurrences', kinds: [kind]}, play: {src: {asset}, in: 0, out: '0.25s'}, caption: {text, dur}}`. The `caption` field on a spawn is *(chosen)*.
  - The document's `captions` profile has `min_dur: 1`. Alarms fire at steps 120 and 480.
  - Twins: no caption, and `dur: 0.5`. Each must fail `access.caption` naming `alarm`, `run 0` and `step 120`.
- ac04:
  - `score` is a `text@1` reading "Score 000000", size 24, `box` 420×60 (fits), with `autosize: 'none'`, `max_lines: 1` and `overflow: 'mask'`, on a `score_plate`.
  - The twin's box is 215×44. It must fail `access.text` naming `score` and `150%`, and must not name 100%.
- ac05:
  - Sides `red_team`/`green_team` on `team_a`/`team_b`.
  - `#cc3333`/`#339933` must fail naming both sides and `deuteranopia`. `#e69f00`/`#0072b2` must pass.
  - Planted comparator: the kit `accessKit(replica)` *(chosen)*, exported from `packages/checks/playtest/kit.ts` in check.kind@1's kit shape (`clean()`, `planted: [{name, fill}]`, `fill.run(spec, {checkout, deadline, now})`). It must plant `access_color_as_seen_only` *(chosen)*.
- ac06:
  - The shot `play` has `move: {logic: {position: 'rules.position', target: 'rules.target'}}`, `shake: {by: 0.5, hz: 2}` and `essential: false`.
  - The flash is `flash: group@1 {flip: {array: 'rules.flash[0]', map: {1: 'flash_rect'}}}` over a full-view white `flash_rect`. Hits land at steps 60, 75, 90 and 105, and each flash lasts 4 steps.
  - The program writes `flash` only while `settings.reduced_motion` is 0. The twin ignores it, and must fail `access.motion` naming `flash` and a flash step.
- ac07: classes `ground` and `hazard` (`danger: true`, `shape: 'none'`).
  - `#6b6b6b`/`#5a5a5a` (ΔE 0.0602) must fail naming both.
  - `#a0a0a0` (ΔE and ΔL 0.178) must pass.
  - `#1565c0`/`#d20000` (ΔE ≥ 0.26 in every view, ΔL 0.029) must fail naming `hazard`.
- ac08:
  - A 0.15 m `plate@1` `pickup_gem` sits 18 m from a perspective camera. Its vertical fov is 60°; the camera's `fov` is the horizontal one at 16:9. It projects 7.79 px at 1080p, and must fail naming `pickup_gem` and `18 m`.
  - Tiers `#555555` < `#3b7dd8`, then tier 3 `#332255`, which is duller in both chroma and lightness. Must fail naming `tier_2` and `tier_3`.
- ac09: the access.game run with `frames: {every: 1}` on the HUD and caption fixture with the orange and blue teams. Its `evidence` must name at least 5 frames the replicas wrote.

## How to run

```
PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/933 \
  --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

The suite builds `deep-drive` (with `env-plants`), `deep-logic` and `deep-input` into `target/debug/` on first use. To type-check: `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/933/tsconfig.json`.

## The taste call

ac09 runs by hand. It copies the frames to `target/acceptance/933/` and lists them with their hashes. Without `tests/acceptance/933/TASTE.json` it reads INCONCLUSIVE, never PASS. Once those pictures are shown, record the call as:

```
{"issue": 933, "criterion": "#933.6dc99e8d", "verdict": "looks_right" | "looks_wrong", "who": "...", "when": "<ISO 8601>", "maker": {"person": "..."}, "screenshots": {"<name>": "<sha256>"}, "note": "..."}
```

A call made on other pictures stays INCONCLUSIVE. No other file reads a picture or the call.

## Not covered here

- deep_kinds listing `toggle`, access.game and its codes is not driven through `deep-show`. At the base, `deep-show` does not build: `crates/deep-show/src/physics.rs:347` calls `inline_logic` with 4 arguments where `deep-play` takes 5 (`error[E0061]`). Every access.game file asserts the manifest's `checks` and `codes` instead (`accessDeclared`). deep_kinds is scope, not a criterion.

## Safety

Every replica and hub runs in its own temporary directory, which is removed after the suite. The suite stops only the children it started, by PID. Home paths are written as `~`. There is no network, and no secrets.
