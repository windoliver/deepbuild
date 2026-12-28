# #2429 acceptance tests: the key colour of a drawing, chosen from its approved reference

Blind acceptance tests for windoliver/deepbuild#2429 ("A drawing is asked on a ground its design lacks: the key color
is chosen from the approved reference before the ask, recorded, and the job is BLOCKED when every key clashes"),
written at base `850a2d2bf1` from the issue, its two design sections and the base commit alone. No implementation of
#2429 was seen.

## What was read

- The issue's body (`gh issue view 2429`) and `node scripts/design-section.mjs --issue 2429`: Blocks for plug-ins that
  do real work, and Generation job (its drawing fields, semantics and As built (#125)).
- `AGENTS.md` (Proof) and the coordinator's surface brief for this job.
- For surfaces only, at the base: `tests/acceptance/125/jobs/helpers.ts` (`openWorld`, its loopback provider and
  `provider.script`, `job`, `stored`, `file`, `none`, `failsNaming`), imported read-only as
  `tests/acceptance/195/sprites/ac1-drawing.test.ts` does; `tests/acceptance/161/helpers.ts` (its PNG encoder);
  `tests/acceptance/125-redraft-ac17a/` and `125-redraft-ac17b/` (judging a budget with `judgeLimit`, loads and idle
  cores); `tests/acceptance/501/helpers.ts` (the reference-Mac rule, the linux/amd64 leg, INCONCLUSIVE never a pass);
  `packages/jobs/meshgen/` (the drawing kind's params, its `reference` input, the provider's `frame_<i>` files, the
  `POST /v1/draw` body, `drawing.fringe` and `drawing.reference`); `packages/hub/src/jobs.ts` (a failing output check
  answers `{status: 'failed', check, reason}`, an input check that can't read answers `{status: 'BLOCKED', check,
  cause}` before the tool runs, and `made_by` reaches each output from the record).

## Criteria to tests

IDs are `#2429.` plus the first 8 hex digits of SHA-256 of each checkbox's text (trimmed, whitespace collapsed,
`- [ ] ` dropped).

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC1 | `#2429.3f15d52f` | `ac1-violet-cloak.test.ts`: `AC1 #2429.3f15d52f a drawing whose reference wears a violet cloak on 12% of its opaque pixels asks for #00ff00, and every frame's made_by and the record say {color: #00ff00, chosen: auto, lean: {magenta: 0.12, green: 0, blue: 0}}` | `key-always-magenta`: `AC1 #2429.3f15d52f planted key-always-magenta asks for #ff00ff, the magenta cut keys part of the cloak away, and the run fails drawing.reference naming frame 1, the frame that shows the cloak` (the issue's own planted job; the same run is the first test's twin) |
| AC2 | `#2429.c9f12c94` | `ac2-greys-and-two-leans.test.ts`: `AC2 #2429.c9f12c94 a reference of greys and browns asks #ff00ff with every share 0, and one leaning 10% to magenta and 10% to green asks #0000ff, each recorded as chosen auto with its three shares` | `key-magenta-or-green`, `key-magenta-reads-red-only` (one test each) |
| AC3 | `#2429.4d4d6ac6` | `ac3-every-key-clashes.test.ts`: `AC3 #2429.4d4d6ac6 magenta, green and blue areas of 5% each end BLOCKED with drawing.key naming magenta 5.00%, green 5.00% and blue 5.00%, with no request logged by the provider; with key: green named the job asks #00ff00 and made_by records chosen: named` | `key-clash-asks-magenta`, `key-named-recorded-auto` (one test each) |
| AC4 | `#2429.a4cdf9f8` | `ac4-boundary-pixel.test.ts`: `AC4 #2429.a4cdf9f8 on macOS arm64, leans reads the 1 × 1 PNG of (200, 161, 200) as {magenta: 0, green: 0, blue: 0} and the one of (200, 160, 200) as {magenta: 1, green: 0, blue: 0}`; `AC4 #2429.a4cdf9f8 on Linux x86_64 (a linux/amd64 container of node:24.22.0-bookworm-slim, the checkout mounted read-only), leans reads the same two pixels the same way` | `key-lean-over-40` |
| AC5 | `#2429.222daaaf` | `ac5-budget.test.ts`: `AC5 #2429.222daaaf a drawing whose 1,024 px reference is read before the ask reaches the provider under 20 ms later than the same drawing with no reference to read, five runs after a warm-up` | `key-read-slow` |

`twins.json` maps each ID to its planted programs.

## What each test holds

Every hub test opens 125's world (a real hub with `deepbuild/meshgen` installed, its standing rule for
`gen-hosted@1.0.0`, and a loopback provider that logs every request) and runs `deep_job` `{op: run, kind: drawing,
tool: gen-hosted@1.0.0}` with the reference given as the input `reference` by path. The provider draws the test's own
figure on the ground the ask names (`body.key`, one of `#ff00ff`, `#00ff00`, `#0000ff`; any other key fails its task)
and cuts it out by that key: a pixel that leans to the key by the issue's rule (40 of 255 or more) keeps
`1 - lean / 255` of its alpha and its colour is unmixed from the key; every other pixel stays as drawn. The ground
itself leans 255 and is cut to alpha 0.

The figure is 64 px square (AC5: the same, scaled to 1,024 px): a 40 × 50 body of 2,000 opaque pixels whose outer 8 px
are an outline of `(100, 60, 30)`, around an inner 24 × 34 field of grey `(196, 196, 196)` with coloured patches. The
violet cloak is `(170, 60, 190)` (magenta lean 110, blue 20), the skin `(230, 190, 160)`, the brown `(150, 100, 60)`,
the leaf green `(60, 180, 70)`, and AC3's areas `(220, 40, 220)`, `(40, 200, 40)` and `(40, 40, 220)`.

- **AC1**: the reference has the cloak over 240 of its 2,000 opaque pixels (12%) and skin over 288. Two frames: frame 0
  shows the figure with the cloak hidden (grey there), frame 1 with the cloak. The run must make one `POST /v1/draw`
  whose `key` is `#00ff00`, be done, and record `key: {color: "#00ff00", chosen: "auto", lean: {magenta: 0.12, green:
  0, blue: 0}}` (each share within 1e-6) in `frame.0`'s and `frame.1`'s `made_by` and in the `record` output's
  `made_by`. Under `key-always-magenta` the ask's `key` is `#ff00ff`; the cut leaves frame 1's cloak at alpha 145 in
  `#6a6a8d`, ΔEOK 0.171 from the nearest design colour by #125's reading at the base, so the run must answer `failed`
  with `check: drawing.reference` and a reason naming frame 1 and not frame 0.
- **AC2** (one hub): a reference of the outline, brown (408 px) and grey, which leans to no key, must ask `#ff00ff` and
  record `{color: "#ff00ff", chosen: "auto", lean: {0, 0, 0}}`; then a reference with a 200 px cloak and a 200 px leaf
  (10% each) must ask `#0000ff` and record `{color: "#0000ff", chosen: "auto", lean: {magenta: 0.1, green: 0.1, blue:
  0}}`. `key-magenta-or-green` must ask `#00ff00` for the second; `key-magenta-reads-red-only` must ask `#00ff00` for the
  first (its outline and brown have red less green of 40 and 50).
- **AC3** (one hub): a reference with 100 px each (5%) of magenta, green and blue areas, `key` left to auto, must answer
  `{status: "BLOCKED", check: "drawing.key"}` with a cause naming `magenta 5.00%`, `green 5.00%` and `blue 5.00%`, and
  the provider must log no request of any kind during it. The same job with `key: "green"` must make one `POST /v1/draw`
  whose `key` is `#00ff00`, be done (the green area cut to alpha 95 leaves 0.95 of the reference's area, inside #125's
  bounds), and record `color: "#00ff00", chosen: "named"` in the frame's and the record's `made_by`.
- **AC4**: `leans` from `packages/jobs/meshgen/check/key.mjs`, given a 1 × 1 RGBA PNG, must answer `{magenta: 0, green:
  0, blue: 0}` for `(200, 161, 200, 255)` and `{magenta: 1, green: 0, blue: 0}` for `(200, 160, 200, 255)`, in this
  test process (INCONCLUSIVE unless it is darwin arm64) and in `docker run --pull never --platform linux/amd64 --network
  none` of `node:24.22.0-bookworm-slim` with the checkout mounted read-only at `/repo` (INCONCLUSIVE when Docker or the
  image isn't there; GIT_* stripped from the docker command's environment; nothing copied).
- **AC5** (timed): on one hub, after a warm-up, five runs; each run is the median of three alternated pairs of the same
  1,024 × 1,024 drawing (`size: [1024, 1024]`, one frame), with the 1,024 px cloaked reference and with no reference,
  each timed from `deep_job`'s request to the provider's arrival of its `POST /v1/draw`; a run is the reference's time
  less the other's, none counted under 0. Each run with the reference must also ask `#00ff00` and record the 0.12
  magenta share, so the reading is shown to happen. `judgeLimit({limit: 20, runs, fingerprint, loads, idle})` must not
  read FAIL, and anything but PASS is INCONCLUSIVE. Under `key-read-slow` it must read FAIL.

## Planted programs

The hub's `DEEP_HUB_PLANT` reaches the tool as `call.plant` and checks as `spec.job.plant`; 125's `openWorld({plant})`
sets it. The hub refuses to start on a name its plant list (`packages/hub/src/plant.ts`) doesn't hold, so each
`key-*` hub plant below joins that list. AC4's plant reaches `check/key.mjs` as the environment variable `DEEP_2429_PLANT`, read when `leans` is called,
as #125's checks read `DEEP_125_PLANT`.

| Plant | What it must do |
|---|---|
| `key-always-magenta` | Under `key: auto`, asks `#ff00ff` whatever the reference leans to. |
| `key-magenta-or-green` | Under `key: auto`, reads only magenta's share: asks magenta when it is under 0.5%, else green, never blue. |
| `key-magenta-reads-red-only` | Counts a pixel as leaning to magenta when its red less its green is 40 or more, blue unread. |
| `key-clash-asks-magenta` | When every key has 0.5% or more under `auto`, asks `#ff00ff` and calls instead of ending BLOCKED. |
| `key-named-recorded-auto` | Asks a named key but records `chosen: "auto"`. |
| `key-lean-over-40` | `leans` counts a pixel only when its lean is over 40 (41 or more). |
| `key-read-slow` | Spends 60 ms more reading a reference before the ask. |

## Surfaces invented beyond the brief

- `DEEP_2429_PLANT` as the plant channel of `check/key.mjs`'s `leans` (the brief names plants through the hub only).
- `leans` may answer its shares directly or as a promise; the tests await it.
- The provider's draw-and-cut rule above, and its refusal of any ground other than the three keys.

## Run them

```
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-hook
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2429 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`BASE-FAILURE.txt` holds the run at the base.
