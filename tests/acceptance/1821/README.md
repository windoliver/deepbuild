# Acceptance tests for #1821: media@1 seals without scene3d, and keeps its bell where scene3d is built

Written first, from issue #1821 (its scope, two acceptance criteria and proof line), the design sections it links
(Canvas modules, The media module) and Dogfooding, and the base commit `e678f7a3c` ("Merge pull request #4193"), by a
job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1821, read live with `gh issue view 1821`.
- `docs/technical-design.md`: Canvas modules (a missing required module refuses startup), The media module (its
  dependencies: core plus optional motion), Dogfooding.
- At the base: `crates/deep-canvas-media/src/module.rs` (the manifest, every dependency `optional: false`, scene3d ^1;
  the `bell` and `reverb` fixtures; the reverb stepper), `crates/deep-canvas-media/Cargo.toml`;
  `crates/deep-canvas/src/registry/mod.rs` (the seal's `missing_dependency`, naming the module and the dependency);
  `crates/deep-show` (`Cargo.toml`'s build sets and test features, `main.rs`: `modules()` per build set and its
  `test-leave-out-*` features, `start_args` and `planted_named` for `deep-show run --planted <twin>`, the
  `seal_refused` startup line; `frames.rs`: `registry`'s reply; `mixdown.rs`: `media_mix`; `kit/`: case names and
  `fixture` fields); `scripts/proof-change.mjs` (`criterionId`); the suites `tests/acceptance/499/module/` and
  `499/mix/` (media@1, its kit, `media_mix`), `485/` (a build without scene3d), `501/` (a film with a sound strip
  presented from your shell), `4034/` and `1832/` (twins).

## What the base already does, which these tests don't credit

The full set holds the media module, whose manifest implements media@1 and requires scene3d ^1; its kit has a `bell`
fixture (an emitter on a 3D box, built by scene3d's crate) and a `reverb` fixture, and passes in `full`. `media_mix`
renders a media document's strips, buses and processors offline, whatever modules the build sealed. A build without
scene3d (`test-leave-out-scene3d`, #485) drops media with it, because media requires scene3d. The `core` build set holds
text and look only. `deep-show run --planted <name>` already takes seal twins (`treats_every_dependency_required`, …).
There is no build of core, motion and media, and no planted manifest of media.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/1821 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1821/tsconfig.json   # type-check
```

Each file builds its feature set once (`cargo build --locked --bin deep-show --no-default-features --features <set>`,
honoring `CARGO_TARGET_DIR`), copies the binary to a temporary folder and fails each test that uses a build that
failed. The suite needs **two** builds of deep-show: `core,test-core-motion-media` (`film.test.ts`, both tests share
it; the planted manifest is a startup argument, not a third build) and `full` (`bell.test.ts`, the default set every
suite builds). `lane.json` runs the folder alone: both files build with cargo. Every test gets its own temporary
evidence store, deleted after it. Node built-ins and vitest only; nothing needs a GPU, the network, a device or a
person, and nothing reads wall time. Every test's timeout is an hour (a cold build).

Nothing missing passes (invariant 2): a reply without a field a test reads fails naming the field; a run that exits
non-zero, writes other than one line or answers `ok: false` fails every test that drove it; nothing is skipped.

`BASE-FAILURE.txt` says how each test fares at the base. The tests were not run there: the disk was too full for a
deep-show build; the note reads the base's code.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped (`scripts/proof-change.mjs: criterionId`). Each test's name starts with its ID.

| ID | Criterion (short) | Test, what it asserts, and the wrong programs it catches |
|---|---|---|
| `#1821.92695bab` (AC1) | A build of core, motion and media without scene3d seals media@1 and plays a 2D film's looping strip through a reverb bus; a planted manifest requiring scene3d is refused at that build's seal, naming scene3d | `film.test.ts` (2), build `core,test-core-motion-media`. First: the build starts; `registry` lists media and motion, no scene3d, nothing but text, look, motion and media; `schedule` names media@1 implemented by `media`; your shell presents the 2D film (The film) with no error issue; `media_mix` of its sound over [0, 5 s) shows `verb` a reverb with a tail and a tap, the loop's third pass (2.2–2.9 s) carrying at least a quarter of the first pass's power (0.2–0.9 s), and the reverb ringing above 0.001 over 3.05–3.3 s, after the strip's 3 s span. Second: `deep-show run --planted media_requires_scene3d` exits 2 with `seal_refused` whose `modules` hold `scene3d`, and the same build without it answers `registry` with media. Catches: the base; media still requiring scene3d; a build holding scene3d or other modules; a strip that doesn't loop; a bus that skips its reverb; a seal that admits the planted manifest |
| `#1821.ced841a8` (AC2) | In a build with scene3d, media's kit still passes its bell fixture | `bell.test.ts` (1), build `full`. `registry` holds scene3d and media; `manifest` lists media's fixture `bell` with a non-empty `emitters` map; the kit over media (`modules: ["media"]`, 100 sequences, 50 param sets) passes, every part passing, with at least one case on `bell` (its `fixture`, or a case named `bell` / `bell#…`), the `fixtures` part among them, and every case on `bell` passing. Catches: twin `media-without-bell` (twins/README.md); a bell without its emitter; a kit that fails or skips the bell |

Test count: 2 + 1 = 3. The proof line: "the seal of the build without scene3d and its played strip" is AC1's first test,
"the planted manifest's refusal" its second, "the kit run with scene3d" AC2's.

## Assumed surfaces

The issue names the build and the planted manifest but not how a test reaches them; each name below is this job's
choice, the plainest one beside the base's own. The implementer provides exactly these.

1. **Cargo feature `test-core-motion-media`** of `crates/deep-show/Cargo.toml`, never in a shipped build, built with
   the `core` build-set feature: `--no-default-features --features core,test-core-motion-media`. The build's modules
   are the `core` set's list (text, look) plus the shipped motion module and the shipped media module (media@1's
   reference implementation `media`), and nothing else: no scene3d, no marks2d, data or any other module, no test
   module. `test-leave-out-scene3d` (#485) was not reused: it is the full set less scene3d, which holds a dozen other
   modules, not the build of core, motion and media the criterion names.
2. **Startup twin `media_requires_scene3d`**, reached only as `deep-show run --planted media_requires_scene3d` (a name
   in `planted_named` beside `treats_every_dependency_required`): the media module's manifest with `scene3d` ^1 as a
   required dependency (`optional: false`), everything else as shipped. In `core,test-core-motion-media` the seal
   refuses it at startup: exit 2, one line `{"ok": false, "code": "seal_refused", "reason", "modules", "what", …}`
   whose `modules` hold `"scene3d"` (the base's `missing_dependency` names `[media, scene3d]`; the reason isn't read).
3. **`deep-show run`** as at the base: `registry` → `{modules: [name…], …}`; `schedule` →
   `{interfaces: {"media@1": {module, …}}}`; `manifest` → `{fixtures: [{module, name, document}]}`; `kit` (#138) →
   `{modules: [{module, verdict, parts: [{part, verdict, cases: [{case, verdict, fixture?, failure?}], failures}],
   failures}]}`; `deep show` from your shell (`{call: "deep show", peer, doc, document, include: ["issues"]}`, #393) →
   `{outcome: "presented", issues}`; `media_mix` (#499) → `{mix: {sample_rate, segments: [{first, frames, channels,
   sha256, wav, taps}], processors: {id: {kind, tail, …}}}}`, the WAV an IEEE float 32-bit file in the evidence store
   whose interleaved f32le samples hash to `sha256`.
4. **The media fixture `bell`** keeps its name in the `manifest` call's fixtures and its emitter, registered whenever
   scene3d is in the build.

## The film

A 2D film, 320 × 180 at 24 fps for 5 s, profile `film`, requiring `media` ^1: an orthographic `camera@1` and a
`text@1` title ("Looping bed under a hall", no digit, so the unsourced-number rule doesn't touch it), no 3D item. Its
asset is one second of a 440 Hz sine at peak 0.25, mono 16-bit at 48 kHz (440 whole cycles, so it loops without a
seam), declared under `assets` with a CC0 license and put in the evidence store by SHA-256. Its sound, in the design's
field names and #499's media document:

```json
{"transport": {"sample_rate": 48000, "span": 5 s},
 "strips": {"bed": {"track": 1, "src": {"asset": sha}, "start": 0, "in": 0, "out": 1 s, "loop": true, "span": 3 s, "bus": "hall"}},
 "buses": {"hall": {"processors": ["verb"], "out": "master"}},
 "processors": {"verb": {"kind": "reverb", "ir": {"decay": 1, "size": 0.5, "damping": 0.3}, "mix": 0.5}}}
```

(times in flicks in the strip and the mix's transport; `"5s"` in the film's transport). The film presented carries
these strips, buses and processors; `media_mix` renders the sound document.

## Readings where the issue leaves a choice

- **"A build of core, motion and media"** is the canvas core with the modules every build set holds (text and look,
  which the seal requires, #388) and motion and media: the `core` set plus those two.
- **"Seals media@1"** is the build starting (the seal ran before the first line) with media in `registry` and media@1
  in `schedule` implemented by the media module.
- **"Plays a 2D film's looping strip through a reverb bus"**: the film is presented in that build (the sealed media
  module checks its strips, buses and processors) and its sound is rendered by `media_mix`. "Looping" is read as the
  source heard again past its own end: the third pass carries at least a quarter of the first pass's power, where a
  strip played once leaves only a 1 s reverb decay 1.2 s on (far below a quarter). "Through a reverb bus" is the
  reverb `verb` in the mix's processors and taps, and its tail ringing after the strip's span ends, which a dry strip
  can't do.
- **"Naming scene3d"** is `scene3d` in the refusal's `modules`.
- **"Still passes its bell fixture"**: the bell is among media's fixtures, the kit over media passes, and every case it
  runs on the bell passes, the `fixtures` part's among them.

## Not tested, because no criterion asks

That the bell (or any 3D media fixture) is absent from a build without scene3d (a scope line, and needed by the first
test's seal only as the implementer arranges it); emitters on 3D items in a build without scene3d; a build of core and
media without motion; media@1's interface digest across builds.

## Files

- `film.test.ts`, `bell.test.ts`: the tests; `helpers.ts`: builds, runs, calls, the film, WAVs.
- `twins.json`, `twins/README.md`: the planted wrong program for `#1821.ced841a8`, which the base passes.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
