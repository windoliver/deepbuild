# Acceptance tests for #687: the one-lesson 3D energy book, made by Claude Code and run end to end

Written first by a job that never saw an implementation, a plan or anyone's notes for this issue. Its inputs were issue #687
(its opening paragraph, its Scope, its sixteen acceptance criteria and its Proof), the design sections the issue links
(`node scripts/design-section.mjs --issue 687`: Films and figures on the canvas, Scenes, physics and the canvas core, Marker:
present mode, Cutaway `cutaway@1`, Look `look@1`: drawn fills, Operator output: light response, Export: web player) and base
commit `3362b4276` (main; its last merge is #4256). The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

27 tests in 16 files, one file per criterion, every title tagged `AC<n> #687.<8hex>`, the ID being the first 8 hex of the
SHA-256 of the criterion's `- [ ] ` line. All 27 fail at the base, each at its own assertion (`BASE-FAILURE.txt`).

## What the base already does

- `deep-show run` answers `deep_show`, `eval` (`values`, `texts`, `film`, `data_hash`), `determinism`, `physics_bake`,
  `input`, `scope`, `media_mix`, `install_pack`, `export` with `video: {codec: 'web'}`, and `verdict` on the checks
  `honest_numbers`, `film.audit` and `geometry.audit`. `spread@1`, `cutaway@1`, `physics.world@1` (rapier3d `=0.36.1`), the
  light-response operator are all in the base. The web player's `probe()` there is only in a planted variant of #172; AC15
  reads it on the delivered player, `{step_hash: {lesson: …}, values: {<path>: …}}`, the design's `values by stable ID`.
- There is no lesson. `packs/examples/lessons/energy-stores/` doesn't exist, so 25 tests stop at the fixture's first assertion.
- `scripts/agent-harness.mjs` has no `energy-lesson` scenario and no `--planted`, and `packages/cli/dist` isn't built.
- No `planted` value of #687 exists in `deep-show`.

## What the implementer supplies

**The piece.** `packs/examples/lessons/energy-stores/piece.json` is the document the session made, written as
`packs/examples/labs/ball-and-goal.json` is: `profile: 'scene'`, `transport.span` in `"<n>s"`, `worlds`, `items`,
`markers`, `controls`, `drivers`. The suite presents it as doc `01JB0687D00000000000000001`. Its stable IDs:

| What | ID or path |
|---|---|
| physics world, its `step_rate` read for the step | `worlds.lesson` |
| the falling book (a body and an item), the page it lands on, the shelf (a body with `pose.pos`) | `book`, `page`, `shelf` |
| the cover, a `spread@1`, and its angle in degrees, 0 to 180 | `cover`, `items/cover/params/angle` |
| each pop-up item's height, a driver's target whose `vars` name the cover's angle | `items/<id>/at/pos/1` for every `jar-<store>`, every object but `book`, and `shelf` |
| the eight jars, each with `params.store`, `params.fill` and `params.highlight` (1 lit, else not) | `jar-kinetic`, `jar-gravitational`, `jar-elastic`, `jar-thermal`, `jar-chemical`, `jar-magnetic`, `jar-electrostatic`, `jar-nuclear` |
| each jar's joules, from the world's outputs | `data/<store>` |
| each jar's label, text with one number, drawn from `data/<store>` | `label-<store>` |
| the equation's terms and the cards they open | `term-m`, `term-g`, `term-h`; `card-h` |
| stage markers, `t` in `"<n>s"` | `markers.stage-0` … `markers.stage-5` |
| the caption strip and the stage-5 counter (`0/8` … `8/8`) | `caption`, `counter` (each `params.text`) |
| the prove card: the pick as drawn text; 1 or 0 for right; the three measured stores | `prove-pick`; `data/prove-right`; `data/prove-push`, `data/prove-contact`, `data/prove-rest` |
| the battery's cutaway (`cutaway@1`, `params.class: 'document'`, `visible` false until the close-up) and a cell in it | `battery-cut`, `battery-cell-1` |
| the film camera | `cam` |

**The controls** in `controls`, each a name the `input` call appends under: `next`, `back`, `term` (value `m`/`g`/`h`),
`predict` (`used`, `thermal`, `gravitational`), `push`, `flap`, `tap` (value an object's ID), and `look` (`paper`/`night`; a
`class: 'view'` choice with a `default`). The stage-5 objects and their stores: bicycle kinetic, mug thermal, battery chemical,
spring elastic, magnets magnetic, balloon electrostatic, sun nuclear, book gravitational.

**The track.** `packs/examples/lessons/energy-stores/track.json` is the session's recorded input track, a list of
`{t, seq, control, value, writer: 'you', player: 1}` in flicks. It holds, in order: one `next`; a `term` `h`; a `predict`
`thermal`; one `push`; the `flap`; one `tap` on each of the eight objects; and `look` `night` then `look` `paper`.

**Physics.** The book's contact with the page is a `physics_bake` occurrence of kind `hit` between `book` and `page`, with
its `speed`. The book rests on the page by the end of the bake.

**Planted values** in `deep-show run`'s scenario `planted` (an unknown one answers `ok: false`):

- `prove_reads_current_choice`: the prove card reads the live `predict` control instead of the input track's (AC8).
- `hatch_seed_follows_playback`: the hatching's seed advances with playback, not with the evaluated time (AC12).

**The live run.** `scripts/agent-harness.mjs run --scenario energy-lesson` with `--workdir --mcp-config --claude --timeout-ms
--out --pass-env CLAUDE_CODE_OAUTH_TOKEN`, printing one JSON run line `{run, verdict: PASS | BLOCKED | INCONCLUSIVE | FAIL,
reason}`. It also takes `--planted never_presented`, a session that never calls `deep_show`, whose verdict must be `BLOCKED`.
The suite writes the issue's brief to `brief.md` in the workdir and serves `deep mcp` from `packages/cli/dist/main.js`.

**The taste call.** `docs/evidence/687/contact-sheet.png` is the piece's contact sheet. The owner's answer goes in
`TASTE.json` here, as #504's does, with the sheet's SHA-256 under `screenshots["contact-sheet.png"]`.

### Added here (absent at the base), each named for the implementer

The wrong programs below have no lines at the base to plant from, so `twins.json` holds none. The three that are documents are
built inside their tests from the delivered piece. Plant the other three as `twins/<name>/lines.json` once the code exists:

- `cover-keyed-by-time` (AC2): a pop-up item's height keyed from time, not driven by the cover's angle. Built in
  `ac02-cover.test.ts` as a channel over the 1.2 s after `next`.
- `typed-card` (AC3), `typed-thermal-label` (AC6): `card-h` typed as `"1.5 m"`, `label-thermal` as `"11.8 J"`, their
  drivers removed. Built by `typed()`.
- `fall-as-animation` (AC6): the book's body and outputs removed and its height keyed as a 0.55 s channel. Built in
  `ac06-jars-computed.test.ts`.
- `prove-reads-current-choice` (AC8) and `hatch-seed-follows-playback` (AC12): the two `planted` values above.
- `never-presented` (AC1): the harness's `--planted never_presented`.

## Criteria to tests

| AC | File | Test (after `AC<n> #687.<id>`) | Fails on the wrong program |
|---|---|---|---|
| 1 `#687.0d96d98f` | `../687-redraft-findings/ac01-session.live.test.ts` (swapped in with the owner's approval: a passing document check records its revision line among its findings) | the session ends with the piece presented and every document check on it recorded with no error, read from the hub's record | a session that never presents (BLOCKED), a check run that records any outcome but `passed` or any finding |
| | | a session whose piece was never presented reads BLOCKED, never PASS | a harness that passes a session with no `doc.patched` |
| 2 `#687.cc48ec52` | `ac02-cover.test.ts` | at 30 samples a second the cover goes 0° to 180° over 1.2 s, and each pop-up item's height follows the cover's angle wherever the press lands | an angle off 180·i/36 by more than 1e-6°; a height that differs when `next` lands 1 s later |
| | | the geometry audit on true shapes at every 1/30 s of the cover's opening finds no item through the page or another | an item that passes through the page or another item |
| | | a planted item keyed by time instead of the cover's angle fails, naming it | `cover-keyed-by-time` |
| 3 `#687.6cba4329` | `ac03-term-card.test.ts` | tapping h opens its card reading 1.5 m, each term keeps its own ID, and raising the shelf 0.5 m makes it read 2 m | a card not bound to the shelf's height |
| | | honest numbers passes the lesson, and a planted card typed as "1.5 m" fails, naming the item | `typed-card` |
| 4 `#687.b5d3dc7a` | `ac04-holds.test.ts` | with no choice the timeline never reaches stage 3, and with no tap on the book never stage 4, seeked or played | a stage that times out to the next |
| 5 `#687.42c9ab99` | `ac05-fall.test.ts` | from 11.77 J at the push, gravitational plus kinetic stays within 0.25 J to the contact, the contact reads ½ m v² at 5.42 m/s, and at rest thermal holds the 11.77 J lost | jars that don't read m g (y − y₀) to 1e-9 J at each step, ½ m v² at the contact, or the energy lost as thermal at rest |
| 6 `#687.43fadf75` | `ac06-jars-computed.test.ts` | each jar's label shows its joules and its fill follows them, and raising the shelf and book 0.5 m raises the thermal jar to m g 2 m | a label or fill not computed from the world |
| | | honest numbers passes the lesson, and fails a thermal label typed as "11.8 J" and a fall keyed as an animation, naming each | `typed-thermal-label`, `fall-as-animation` |
| 7 `#687.2c0f56bc` | `ac07-eight-stores.test.ts` | each jar names one of the brief's stores, all eight once, and elastic, chemical, magnetic, electrostatic and nuclear read 0 J at every 1/10 s of stages 3 and 4 | a store missing or doubled; a store not in the drop that reads anything but 0 |
| 8 `#687.5f2a2886` | `ac08-prove.test.ts` | replayed with each of the three options picked, the card shows that option, marks thermal right and the other two wrong, with the same measured stores | a card that marks a pick by anything but thermal |
| | | a planted prove card that reads the current choice instead of the track fails | `prove-reads-current-choice` (the live input picks `used`) |
| 9 `#687.1169f47c` | `ac09-thud.test.ts` | the mix's thud starts on the sample of the book's contact with the page, played through and sought to, and again on a replay of the track | a thud on a clock time, or off by a sample when sought |
| 10 `#687.6023d43c` | `ac10-tour.test.ts` | each of the eight taps glides over 0.8 s from the pose shown (within 1e-6 m) to its close-up, lights its jar and names its store, and the counter goes 0/8 to 8/8 | a cut instead of a glide, a glide from a stored pose, a wrong jar lit, a wrong count |
| | | a second tap on an object already tapped leaves the counter unchanged | a counter that counts taps |
| 11 `#687.c53e6024` | `ac11-cutaway.test.ts` | the cutaway is a document-class cutaway@1 cutting the battery once its close-up settles, and the geometry audit reads the same with it and without it | a cutaway of another class, always open, or one that changes the audit |
| | | a tap on a battery cell in the open cutaway appends a tap on the battery by its stable ID | a cell that isn't picked as the battery |
| 12 `#687.0f8f05bf` | `ac12-hatch.test.ts` | each stage's settled frame has the same pixel hash played or sought, in Paper and in Night, on the reference Mac | hatching that reseeds between play and seek |
| | | switching to Night and back keeps the evaluated data hash and every label and counter | a look switch that changes data |
| | | a planted hatch seeded from playback fails, played against sought | `hatch-seed-follows-playback` |
| 13 `#687.5ceee60e` | `ac13-film-audit.test.ts` | the film audit's readable-text and reading-hold checks pass the lesson in Paper and in Night | a caption or card unreadable or held too briefly in either look |
| 14 `#687.eff7bc99` | `../687-redraft-replay/ac14-replay.test.ts` (swapped in with the owner's approval: a view-class `look` input appends no entry) | at every entry the replay's evaluated data hash equals the live session's, played and sought, and its step hashes equal the live bake's | state that isn't on the track |
| 15 `#687.63769bc3` | `../687-redraft-web/ac15-web-player.test.ts` (swapped in on the owner's delegation: past the page's caps the receipt names `tour_only`, which the design allows) | driven by the recorded track on WebGPU, the player's evaluated data and step hashes equal the app's at 20 sampled times, with no network request, no record write and no ask | a player that drifts from the app, fetches outside the bundle, or bundles records or asks |
| | | with WebGPU switched off, the index page opens the fallback page and never starts the player, and the receipt names the fallback | a page that starts the player without WebGPU |
| 16 `#687.b78765b2` | `../687-redraft-5758-a/taste-call.test.ts` and `../687-redraft-5758-b/ac16-taste-call.test.mjs` (two blind redrafts that pass on the work retire `ac16-taste.test.ts` by `known-failures/acceptance-687.json`, design: Dogfooding, #5758: the sheet is read from `refs/evidence/687` as `docs/evidence/687/media.json` lists it) | a person's call says the sheet held on `refs/evidence/687` looks right; without it the run is INCONCLUSIVE, never PASS | no call, a call on another picture or on bytes the ref doesn't hold, a sheet kept in the source tree, an agent's unsigned reading, a person's `looks_wrong` on the held sheet |

The 20 sampled times of AC15 are fixed: a linear congruential sequence seeded 687 over the bake's steps.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:/opt/homebrew/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node node_modules/typescript/bin/tsc -p tests/acceptance/687/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/687 \
  --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 <file>
```

Run one file at a time. Each file builds `deep-show` once in `beforeAll` with `cargo build --locked --bin deep-show
--no-default-features --features full`, honoring `CARGO_TARGET_DIR`, and copies it into a temporary folder. If cargo is missing
the test is `BLOCKED:`. Each test writes into its own temporary folder, which is deleted afterwards. A run leaves Vitest's
cache in `tests/acceptance/687/node_modules/.vite`; remove it.

The gates. None of them reads PASS:

- `ac01-session.live.test.ts`, now `../687-redraft-findings/ac01-session.live.test.ts`, starts a real Claude Code session on the owner's plan. It needs `DEEP_HARNESS_LIVE=1`,
  `CLAUDE_CODE_OAUTH_TOKEN`, `claude` on `PATH` and a built `packages/cli/dist/main.js`. Without any of them it fails
  `BLOCKED:`, and it never skips. A harness verdict other than PASS is `INCONCLUSIVE:`. It judges the hub's record, never
  the agent's reply.
- AC12's pixel hashes and AC15's first test need a reference Mac (Mac15,7, Mac15,12 or Mac17,10, read from `sysctl`). On
  any other machine they fail `INCONCLUSIVE:`.
- AC15 opens headless Chrome from `CHROME_BIN` (by default, Google Chrome in `/Applications`). Its second test switches
  WebGPU off with `--disable-features=WebGPUService`. If an adapter still appears, it is `BLOCKED:`.
- AC16 reads `TASTE.json`. With `verdict: null`, it is `INCONCLUSIVE:`. Its redrafts in `../687-redraft-5758-a/` and
  `../687-redraft-5758-b/` read the sheet from `refs/evidence/687`, which a plain clone lacks: fetch it with
  `git fetch origin refs/evidence/687:refs/evidence/687`, or a is `BLOCKED:` and b `INCONCLUSIVE:`.

`lane.json` says the suite runs alone: it uses the GPU and Chrome, and builds `deep-show`. The implementer adds no line
outside this folder.
