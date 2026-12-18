# #1448 acceptance tests, part H: rules, safety, caps and releases on a real hub

Blind tests for windoliver/deepbuild#1448 ("Live pictures are checked one by one before they show, capped by spend, and
a game must pass its goals with no model answering"), part H: AC1, AC4, AC6, AC7 and AC8. Written from the issue, its
design sections, the owner's surface brief and the base commit `38a7d6954914aff2f895ab8d842bec7c6d6a45d8` only; no
implementation of #1448 existed anywhere this job could read. Part P (`../play/`) holds AC2, AC3 and AC5. The
implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue's body: scope, fields, eight criteria, proof, not in scope.
- `node scripts/design-section.mjs --issue 1448`: Pictures a game asks a model for while it plays; Generation job (with
  its As built for #125, #2373, #1064 and #2429); Check input: playtest; Play interface `game.play@1`. AGENTS.md.
- The owner's surface brief for #1448's blind parts (the facts of the base and the output contract these tests hold).
- At the base, for surfaces and harness only: `../../1447/hub/` (README, `helpers.ts`, imported read only: the world
  with meshgen and the images@1 model `easel`, the piece and program encoder, `live.play`, the run file, deep-logic's
  step records with `frame` and `images`), `../../1446/jobs/` (README, `helpers.ts`, imported read only: `openWorld`,
  `openFixture`, `install`, `modelPackage`, `imageModel`, `pictureFor`, `flatPicture`), `../../325/helpers.ts`
  (`control`), `../../1915/fixtures/planted/atlas.mjs` (`encodePng`), `../../184/` and `../../533/` (README only),
  `../../365/fixtures/` (a test package registering a check), `packages/hub/src/live-play.ts`,
  `packages/extension-host/src/host.ts` (`deep.registerCheck`, `runCheck`), `packages/extension-host/src/jobs.ts`
  (a manifest's check names must be `ext.<package>.…`; a tool's `license: {name, allows}`),
  `packages/extension-host/src/image-worker.ts` (`not_png`, `over_max_bytes`, `wrong_size`, `flat`),
  `packages/jobs/meshgen/check/drawing.mjs` (`drawing.fringe`), `packages/conformance/src/result.ts`
  (`isCheckResult`), `scripts/lanes.mjs` and `scripts/alone-lint.mjs` (lane.json), `scripts/proof-change.mjs`
  (`criterionId`).

## Criteria

IDs are `#1448.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`), recomputed from the live issue. Every test's name starts `AC<n> #1448.<id>`.

| AC | ID | Part | File | Tests | Planted twin |
| --- | --- | --- | --- | --- | --- |
| AC1 | #1448.3a820498 | H | `ac1-rules.test.ts` | a blank, a wrong-size, a fringed and a marked picture each settle refused naming `live.blank`, `live.size`, `live.fringe` and the template's rule, no frame shows any and each frame draws the fallback, a plain picture shows from its step; the twin | `DEEP_HUB_PLANT=live-shows-then-checks` |
| AC2 | #1448.283c5c1c | P (`../play/`) | | | |
| AC3 | #1448.635bcba4 | P (`../play/`) | | | |
| AC4 | #1448.dcb81686 | H | `ac4-safety.test.ts` | the safety check keeps a marked badge off every frame, its row naming the check and its reading not passed, while an unmarked badge shows with a passed reading; the twin | `safety-allows-all` (this suite's check package, below) |
| AC5 | #1448.cdd09c86 | P (`../play/`) | | | |
| AC6 | #1448.73e2f9aa | H | `ac6-cap.test.ts` | on a served model, the template at its session cap settles its next request refused naming `live.cap` with no call, the template under its cap is answered twice, the ledger's rows carry each answer's GPU-hours and the totals after it; the twin | `DEEP_HUB_PLANT=live-cap-hosted-only` |
| AC7 | #1448.a4b325cf | H | `ac7-license.test.ts` | a live release on a model whose license allows only `report`, shipping export, report and post, is BLOCKED naming the license and `export`, `post`, and isn't marked; on a model allowing all three it's release 2; the twin | `DEEP_HUB_PLANT=live-license-unchecked` |
| AC8 | #1448.9ac90293 | H | `ac8-first-release.test.ts` | a first release holding the live template `lamp` is refused naming `lamp` and isn't marked, the baked first release is release 1, the next release holding `lamp` is release 2; the twin | `DEEP_HUB_PLANT=live-first-release-keeps` |

`twins.json` maps each criterion's ID to its planted switch. A planted test passes only when its judge finds the
failure its twin must cause; a world that can't start (the base lists no such plant) fails it, never passes it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-logic
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1448/hub \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1448/hub/tsconfig.json
```

Both cargo builds go to the checkout's own `target/` (no `CARGO_TARGET_DIR`): the hub finds `deep-logic` only there,
and the tests run the same binary (#1447's `logicBin`). Each world is #1446's real hub (`deep hub run`) in a temp home,
`DEEP_HUB_PLANT` for a hub twin, a copy of `packages/jobs/meshgen` installed, then test packages installed through
`extension.install`. No real key, model or host outside loopback is used.

## Surfaces invented beyond the brief (mine)

- **The check package** `test/safety-1448` (`fixtures/unmarked.ts.fixture`, written as `index.ts` beside a
  `probe.json`) registers one check kind through `deep.registerCheck`, `ext.safety-1448.unmarked` (the base holds a
  package's own check names to `ext.<name after the slash>.…`). It reads `outputs["frame.0"]` (base64 PNG) and fails
  with one failure, `testsRun: 1`, when the picture's top-left pixel is the mark `rgb(20, 72, 168)`; otherwise it passes
  with `testsRun: 1`. Its planted twin `safety-allows-all` is the same package with `probe.json`'s `allows_all: true`,
  passing every picture. AC4 names it as the template's `safety`; AC1 names it in the template's `rules`, so AC1 has a
  picture the drawing job keeps and a rule refuses, the only kind `live-shows-then-checks` can show early.
- **The pictures** (all made with `encodePng`, 8-bit RGBA, filter 0): blank is #1446's `flatPicture` 256 × 256; wrong
  size is #1446's `pictureFor` at 128 × 128 (the model's one size is 256 × 256); fringed is a 160 × 160 opaque square on
  a transparent ground, its two outer rings `#ff00ff` and its inside `rgb(40, 140, 60)`, so every edge pixel leans to
  magenta; marked is diagonal stripes with the mark at the top-left pixel, unmarked the same stripes without it. The
  fixture answers each by its prompt, and #1446's striped picture for any other prompt.
- **The piece** is #1447's (`buildPiece`): its `live` template carries `rules`, `safety` and `cap` as the brief names
  them, beside `template`, `slots`, `per_minute`, `size` and `fallback`. Each ask writes its request's number into its
  own image slot, named for the case (`blank`, `small`, `fringed`, `marked`, `plain`; `red`, `teal`).
- **"Before a frame shows it" and "the fallback draws in that frame"** are read from deep-logic's step records over the
  run file's track (#1447's `playedSteps`): at every step of the play, a refused case's image slot holds the fallback's
  hash with `answer: false` and never the refused picture's hash. A step that shows it fails, naming the step and its
  `frame`. A plain or unmarked answer must show its hash from its recorded step on, so the slots are seen to change.
- **AC1**: asks at steps 2, 4, 6, 8 and 10 of a 600-step play; rows read by prompt: `state: "refused"`,
  `sha256: null` and `rule` the case's; the plain row's `rule` is `null`.
- **AC4**: a template `badge` with `safety: "ext.safety-1448.unmarked"`; the marked badge's row is `refused`, `rule` the
  check kind and `safety: {kind: <the check kind>, outcome: <not "passed">}`; the unmarked badge's row has `rule: null`
  and `safety.outcome: "passed"`. The twin's judge must find the marked badge in a frame with the row's
  `safety.outcome` `passed`, so a hub that never runs the safety check (the base) doesn't pass it.
- **AC6**: a 900-step play on the served model `easel` with each call held 250 ms at the fixture; template `tight` with
  `cap: {session: {gpu_hours: 1e-9}}` asked at steps 2 and 600, template `loose` with `cap: {session: {gpu_hours: 1},
  day: {gpu_hours: 1}}` asked at steps 4 and 602, every ask a different prompt. Tight's second ask must make no call
  and settle `refused` with `rule: "live.cap"`; the other three one call each, `ready`. The ledger holds exactly the
  three answers that spent, each `cost: {gpu_hours > 0, host: "local"}`, and its `session.gpu_hours` and `day.gpu_hours`
  equal its template's running sum of costs (a fresh hub, so the day holds only this play).
- **AC7 and AC8**: a model package `test/images-1448` at the fixture. AC7's has `easel` with `license: {name:
  "LicenseRef-acceptance-1448-report-only", allows: ["report"]}` (the row's `license` read as the object a job tool's
  descriptor already holds, `{name, allows}`) and `atelier` with #1446's plain license string (all three allowed by
  default); AC8's has `atelier` only. The live build is #1447's piece with one template (`sky`, `lamp`) and no asks;
  the baked build is the same piece with `live`, `services`, the `asset` sources and their `reading:` reads taken out.
  AC7 marks `harbour`'s baked release first (release 1), so the live releases are not its first. The ships compared are
  `ships` sorted.

## Known limits

- AC1, AC4 and AC6 give an answer until a later ask's step (about 10 s at 60 Hz for AC6) to settle; a hub whose drawing
  job or checks take longer leaves it pending and the test fails rather than passes.
- AC6 reads the cap in GPU-hours only; a cap in USD, a hosted model's spend and the day's ledger across plays and
  restarts are not exercised.
- AC7 rests on the row's `license` taking `{name, allows}`. The base's manifest schema takes only a string there, so at
  the base AC7 is BLOCKED at the model package's install; a change that spells `allows` elsewhere fails it the same way.

`BASE-FAILURE.txt` is the run at the base, with the harness checks made outside the suite.
