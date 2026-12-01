# Acceptance tests for #293: in-step offsets on occurrences, Spawn starts on a tempo grid, and a distance filter and send per voice

Written first, from issue #293 (its Scope, its Fields, twelve acceptance criteria and its Proof line: "The sequencer's
onsets against the grid, the seek fixtures' PCM, the bar-line and drift numbers, the filter's measured response at each
distance, and each planted twin with its failure"), its Oracle page (`doneright/oracles/issues/293.md` in
DeepBuildAI/deepbuild, branch `doneright`: no upstream test for any criterion, so this suite has no `-oracle` twin), the
design sections it links and the base commit, by a job that never saw an implementation; none existed here, and no other
branch, worktree or pull request was read. The base is this worktree's HEAD, `d63e9cdf` ("Merge pull request #3881"),
which holds #544, #500, #499, #1818 and #204. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 293 --repo windoliver/deepbuild`, its one comment and its Oracle page.
- `docs/canvas-primitives.md`: Logic: occurrences: offsets in a step; Spawn: tempo grid and air; Logic: occurrences;
  Spawn; Emitter; Tempo map and cue alignment; Bus; Strip and track; Occurrence list; One word per idea.
  `docs/technical-design.md`: Spawn and analysis bake; Dogfooding.
- At the base: `crates/deep-logic` (`lib.rs`: `bake`, its `occurrences`, `traps` and `peek`; `piece.rs`: `emits_of`
  refuses any key of a kind but `fields`, `max_per_step` and `always_visible`; `world.rs` and `world/world_impl.rs`:
  the emit region read as `{a, b, fields}`, the trap of kind `occurrences` with `occurrence` and `count` beside the
  trap's own `function` and `offset`; `planted.rs`); `crates/deep-show` (`main.rs`: the scenario's `planted`;
  `mixdown.rs`: `media_mix`, its segments, seeks, buses, sends, `listener` and `emitter`, an item's `position` a fixed
  vec3 and its `yaw` a number or keys; `spawn.rs`: a Spawn's voices planned once from a baked list, each on master,
  heard from a fixed point, `voices` reported with `start` and `end` in flicks; `logic.rs`: a document's logic items
  baked into `occurrences`); `crates/deep-canvas-media` (`lib.rs`: `PLANTED`; `spawn.rs`; `mix.rs` and
  `mix/player.rs`: `BLOCK` 128, a cold seek renders from 0, the master's limiter; `emitter.rs`; `eq.rs`); the suites
  `tests/acceptance/544/`, `500/spawn/`, `499/mix/`, `1818/`, `204/`, `2307/` and `3827/` (their READMEs and helpers,
  whose patterns these follow; code copied and cut down, nothing imported); `scripts/proof-change.mjs` (criterion
  IDs), `scripts/lanes-lists.mjs` (`lane.json`), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
  `validateBudgets`), `scripts/loads-lint.mjs`.

What the base already does, which these tests don't credit: `deep-logic` bakes a kind's rows at its step's time and
traps an overfull count; `media_mix` plans a Spawn's voices from a baked list, each from the first sample at or after
its row's flick, pans a mono voice by the equal-power law, plays strips through buses with sends, and seeks bit for
bit. It refuses `offset` on an emitted kind ("note: an emitted kind has no field offset"), ignores a Spawn's
`quantize`, `ends`, `enter` and `air`, and refuses an Emitter whose item's `position` is not a vec3 (`bad_media`).

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  scripts/lease npx vitest run --root tests/acceptance/293 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/293/tsconfig.json
```

Each file takes the binaries it drives once, in `beforeAll`: from `DEEP_BIN_DIR` when the run that starts it lends
them, else `cargo build --locked --bin deep-logic` and `cargo build --locked --bin deep-show` (the default set),
honoring `CARGO_TARGET_DIR`, copied into a temporary folder; and this suite's assembler `wat/` (crate
`acceptance-293-wat`, #544's copied: `wat =1.263.0`, `wasmparser =0.263.0`, outside the workspace, its lock #544's with
the package renamed) into `target/acceptance-293-wat/`. Every test passes an explicit 90-minute timeout. Evidence
stores and binaries are temporary and deleted by the tests' own code. Node built-ins and vitest only; no process is
started but `cargo`, `git` (criterion 8's merge base), `deep-logic` and `deep-show` (and the media worker it starts),
each waited for, none stopped by name or port.

`lane.json` says how the folder runs: alone (`binary`: its files build with cargo and read `target/`), with
`ac8-budgets.test.ts` timed. No file is listed slow: none has a recorded run on an implementation yet, and on the
base's mixer each file's work took under a minute here (a cold seek to 1,935 s, criterion 4's, renders forward from 0
in about 20 s on this Mac while other sessions built on it). A file holds the real program to its judgement once and
reuses the result in its planted tests. A run leaves vitest's cache in `tests/acceptance/293/node_modules/.vite`,
which git ignores.

**`scripts/repo-rules.json` needs two rows for `tests/acceptance/293/wat/Cargo.toml`**, as each suite with an
assembler of its own has (#544's, #3605's): `wat` `=1.263.0` ("Issue #293's blind suite: its own assembler for the
fixtures, a copy of #544's, apart from the code under test.") and `wasmparser` `=0.263.0` ("Issue #293's blind suite:
validates each fixture module before it is written."). Until then `node scripts/repo-rules.mjs` fails `deps` on those
two lines and on nothing else of this folder. This README is the instruction; the implementer makes that edit.

A machine that can't judge a reading fails `INCONCLUSIVE: … this is not a pass` (criterion 8's last test: off the
reference Macs, off mains, in Low Power Mode, not thermally nominal, or with the one-minute load at a run's start or
end above the cores). An assembler that doesn't build fails `BLOCKED:`, naming cargo's error.

The harness was checked against the base's real components before the base run, by probes that are not committed:

- every program assembles and runs on the base `deep-logic` when its kind leaves `offset` out and declares the same
  bytes as three i32 fields: the sequencer's 128 rows hold step ⌊n × 75,600,000 ÷ 11,760,000⌋, the line's offset, 0 and
  n; `late` writes its three rows; `cue` writes its row at step 400;
- the base's `media_mix` plays every fixture's sound: a document holding only a logic item and a Spawn is mixed; a
  voice's samples are its strip's bit for bit (gain 1, residual 0, at pan −1 and +1); a 60 s strip plays; a cold
  seek to 1,935 s answers; a seek into a sounding voice and a seek into a fade are the straight play's bit for bit;
- the judgements pass a right program and fail each wrong one, on base documents that do with strips, buses and data
  what the new fields would do: a list given as data at the 128 lines passes the note judgements, and the same list
  moved 5,040,000 flicks from line 64 differs after a seek at sample 329,143, named as note 64; the base's own run of
  the sequencer without offsets fails them naming note 1 first; strips that hand over as `ends` would pass, and a
  linear fade (−6.02 dB at 6.25 s), a strip that plays on, a fade from 5.2 s, a start at 5.2 s, a second strip on the
  line, an entry at 0 and an entry one sample late each fail as their test words it; a seek that drops A differs at
  sample 297,600, block 2,325;
- the measurements read known signals: through the base's `eq` low-pass (Q 1/√2) at 4,242.6407 Hz the response reads
  −0.012 dB at 1,000 Hz, −3.0103 dB at 4,242.6 Hz and −21.8 dB at 12,000 Hz, and at 10,450 Hz it reads −0.064 dB at
  4,242.6 Hz; a bus send at −23 dB reads −22.999999 dB; with no filter the response is flat within 2e-7 dB; a muted
  send bus leaves the dry mix bit for bit;
- criterion 8's reading runs end to end: with the crowd 1 dB quieter standing in for `air` (the base's mixer then
  takes a power a sample), five differences read a median of 3,859 ms over 10 s, and the test's path failed
  `INCONCLUSIVE` on this Mac (a reference Mac, its thermal state fair and its load 38 on 18 cores); the base's
  `benchmarks/budgets.json` passes `validateBudgets` against itself.

## The surface under test

The issue names the fields (`offset` on a kind in `emits`, the row's `offset: u32` and 4 zero bytes, a Spawn's
`quantize`, `ends`, `enter` and `air`, an Emitter's `air`) and the trap kind, but no command line and no reply field.
As in #544's suite, the logic module is driven through `deep-logic` and its readers through `deep-show run` with
`media_mix`. **Everything marked *(chosen)* below is this job's choice where the issue, the design and the base leave
a surface open**, the smallest one consistent with the base's calls and document forms; the implementer builds exactly
these, or a dispute goes to a blind redraft. Calls and fields not named here stay as #544's, #500's, #499's and
#1818's READMEs define them.

### The logic module, through `deep-logic`

| Surface | What the tests send and read | Source |
|---|---|---|
| `emits.<kind>.offset` | `params.emits: {note: {offset: true, fields: {line: "i32"}}}` in a `deep-logic` piece and in a document's logic item | the issue's field |
| The emit region | for a kind with `offset`, each row is `{a: u32, b: u32, offset: u32, 4 zero bytes, its fields}`, little-endian: 16 bytes and its fields (20 for `{line: i32}`) | the issue and the design |
| `bake`'s `occurrences` (#544's) | each Row stays `{step, t, kind, a, b, fields}`. *(chosen)* **`t` is the row's flick**: its step's time plus its offset, as it is the step's time for a kind without one. No new column is read; a row may carry more | #544's Row; the design's "the row's flick is t(k) + offset" |
| A trap for an offset at or past the step length | #544's trap of kind `occurrences`, `{item, step, kind: "occurrences", occurrence: <the kind's name>, …}`, with *(chosen)* **`row_offset`**: the offset the row held, in flicks. The trap's own `function` and `offset` stay its code position (null here), which is why the row's offset has a name of its own. As for an overfull count, the item is failed from that step: no row of that step or a later one joins the list, and rows before it stay | trap kind and what it names: the issue; field name: chosen |
| `deep-logic --planted <name>` | the two names below | #544's form |

### The readers, through `deep-show run`

One scenario line `{evidence, planted?, calls}`; `{"call": "media_mix", "doc", "segments": [{"from", "to", "write"?}]}`
→ `{"mix": {"sample_rate", "segments": [{"first", "frames", "channels", "sha256", "wav"?}], "voices", …}}`, as the base
answers. A seek is a segment that doesn't start where the one before ended (or, in a call's first segment, at 0).

| Surface | What the tests send and read | Source |
|---|---|---|
| A document's logic item | `items.<id>: {kind: "logic@1", params: {program: <SHA-256 in the evidence store>, step_rate: 60, emits}}` in a document of `seed`, `transport: {span, sample_rate}`, `items` and `spawns`, as the base's `media_mix` takes it | #544's |
| `mix.voices[]` | the base's `{spawn, occurrence, start, end, …}`, in flicks. *(chosen reading)* `start` is where the voice is planned from: its row's flick, or with `quantize` its grid line, never rounded to a sample; `end` is where it ends: for a voice another Spawn's `ends` ended, its fade's end. A voice that never starts (criterion 11) has no entry | the base's fields |
| `spawns.<ID>.quantize` | `{tempo: 140, grid: "bar"}`: *(chosen)* `tempo` as a JSON number of beats a minute; `beats_per_bar` and `origin` left at their defaults | the issue's field |
| `spawns.<ID>.ends`, `enter` | `ends: {spawns: ["a"]}` (`beats` at its default, 1) and, beside it, `enter: "same_position"` | the issue's fields |
| `spawns.<ID>.air`, `emitters.<ID>.air` | *(chosen spelling of "at its defaults")* `air: {lowpass: {}, send: {bus: "reverb"}}`: an empty `lowpass` takes its four defaults and a `send` that names only its bus takes the other four. *(chosen)* `send: "none"` is no send, spelled as the base spells `distance: "none"`. The Spawn carries `distance: {model: "inverse", ref: 1, max: 10000, rolloff: 0}`, which keeps its gain at every distance | the issue's field |
| What a voice's send carries | *(chosen reading)* the voice as it reaches its own bus, after its gain, pan and distance gain, times the send's gain, added into the send's bus: the level is read as the power the send adds to the master, both channels, against the power of the same voice with `send: "none"`. The tests read it on a 200 Hz tone, far under every cutoff, so whether the send is taken before or after the low-pass doesn't show | the design's "a send of the voice to `bus`"; #1818's sends |
| A voice that moves | *(chosen)* `scene.items.<ID>.position: {keys: [{t, value: [x, y, z], interp}]}`: a scene item's position as keys, linear to the next or held, held before the first and after the last, as the base reads an item's `yaw` keys; an Emitter on that item reads its distance and pan from it per block | the base's `yaw` keys |
| `mix.spawns.<ID>.grid_lines` | *(chosen)* a report a Spawn in the reply, as `mix.processors` and `mix.synths` report by ID: `grid_lines` is how many grid lines the mix computed for that Spawn's voices in this call, planning and rendering together. One for each occurrence a quantized Spawn plans, whatever the segments' length | chosen (criterion 8's counter) |
| The scenario's `planted` | the twelve names below, and `occurrences_drop_offset` | #500's form |
| `benchmarks/budgets.json` | a task whose `criteria` hold `#293.bf4f3590`, valid by `validateBudgets` against the merge base's file | the perf lane's form (#204's, #3033's) |

### Planted twins

Each is one criterion's wrong program, reachable only through its argument, and changes nothing else.

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `occurrences_drop_offset` | `deep-logic --planted`, and the scenario's `planted` | 1 | the logic module copies each row of a kind with `offset` without its offset: the row's flick is its step's time; its fields are still read after the 4 zero bytes. Through the scenario, the document's logic items are baked by that module, so the Spawn starts every voice at its step's time |
| `occurrence_offset_clamped` | `deep-logic --planted` | 2 | an offset at or past the step length doesn't trap: the module takes it as the step length less one flick, keeps the row, and the item steps on |
| `spawn_offsets_from_live_clock` | scenario `planted` | 3 | a Spawn places each row of a kind with `offset` at a live step clock's reading of its step plus its offset, not at its flick. The clock counts steps from where the play last started: from 0 it reads k × the step length, so a straight play is unchanged; after a seek to s it reads s + (k − ⌊s ÷ the step length⌋) × the step length, so when s is not on a step each voice of a row of step ⌊s ÷ the step length⌋ or later starts s − ⌊s ÷ the step length⌋ × the step length late (5,040,000 flicks, 343 samples, after the seek to bar 5's line) |
| `spawn_starts_at_occurrence` | scenario `planted` | 4 | a Spawn with `quantize` starts each voice at its occurrence's flick, as one without it does |
| `quantize_adds_rounded_lengths` | scenario `planted` | 4 | line n sits at origin + n × the grid's length rounded once to a whole flick (1,365,677,419 for a bar at 124 beats a minute), not at origin + ⌊n × g⌋; a grid whose length is a whole number of flicks (a bar at 140 or 120 beats a minute) is unchanged |
| `air_cutoff_linear_in_hz` | scenario `planted` | 5 | the cutoff moves from `from` at `near` to `to` at `far` linearly in hertz (10,450 Hz at 35 m with the defaults); the send is unchanged |
| `air_dulls_voice_behind` | scenario `planted` | 6 | a voice whose source lies behind the listener (the direction to it has a negative part along the camera's forward) gets half the cutoff its distance gives; a voice ahead, and every send, are unchanged |
| `air_filter_restarts_at_seek` | scenario `planted` | 7 | at a seek each voice's low-pass starts from zero state on the seek's first sample, as if silence had come before it, instead of from the state its checkpoint holds; a straight play is unchanged |
| `spawn_requantizes_each_block` | scenario `planted` | 8 | the mix computes the grid line of each voice of a quantized Spawn again at every block it renders, so `grid_lines` grows by one a voice a block; the voices' starts are unchanged |
| `ends_never_ends` | scenario `planted` | 9 | `ends` ends no voice: the named Spawns' voices play on to their strips' ends; the new voice starts on its line |
| `ends_fade_from_occurrence` | scenario `planted` | 9 | the named Spawns' voices fade from the new voice's occurrence's flick (5.2 s), over `beats`, and end there (5.7 s); the new voice still starts on its line |
| `enter_same_position_at_zero` | scenario `planted` | 10 | under `enter: same_position` the new voice enters at 0 of its strip, as under `start` |
| `ends_starts_both` | scenario `planted` | 11 | where one grid line would start voices on Spawns that end one another, each of them starts |
| `seek_restores_only_new_voice` | scenario `planted` | 12 | a seek that lands inside a fade restores the voice that started on the fade's line and no voice that is ending: the ending voice is silent from the seek on; a straight play, and a seek outside a fade, are unchanged |

`twins.json` maps each criterion's tag to its names.

## Programs

`programs.ts` holds the logic programs as WebAssembly text. All export `memory` (one page, maximum equal to minimum),
`init`, `step`, `reads_at` (0), `writes_at` (4096) and `emits_at` (8192). Each item declares one kind, so its count is
at 8192 and its first row at 8196; no program writes a second row in a step.

- `sequencer`: at step k, with t = k × 11,760,000, the line n = ⌈t ÷ 75,600,000⌉ falls in the step when n × 75,600,000
  − t is under 11,760,000; for n under 128 it writes one `note` row: a n + 1, b 0, offset n × 75,600,000 − t, 4 zero
  bytes, line n. Item: `emits {note: {offset: true, fields: {line: i32}}}`. A sixteenth at 140 beats a minute is 60 ÷
  140 ÷ 4 s, 75,600,000 flicks; 8 bars hold 128; 45 lines span 7 steps, so only every seventh line is on a step.
- `late(offset)`: three `note` rows, each alone in its step: at step 30 (a 1, offset 11,759,999, the last flick of
  the step, line 30), at step 60 (a 2, the offset under test, line 60), at step 90 (a 3, offset 0, line 90). Same item.
- `cue`: at step 400 one `cue` row (a 1, b 0, no fields, no offset), 8 bytes. Item: `emits {cue: {fields: {}}}`.

## Fixtures

`fixtures.ts` builds each document and holds each judgement of samples. Every sound is a mono 16-bit WAV at 48 kHz
written to the evidence store; every mix is read as its float WAV, tied to the reply's `sha256`. Silence is a sample
at or under 2⁻²⁰. A fit is a least-squares gain with a relative residual at most 1e-4.

- **The sequencer** (criteria 1, 3): the logic item `seq` and the Spawn `notes` on `seq.occurrences` filtered to
  `note`, playing a 3,600-sample 1 kHz cosine at 0.5 (audible from its first sample, shorter than a sixteenth's 5,142
  samples), over a 14 s transport (840 steps). 8 bars end at 9,676,800,000 flicks; bar 5's line is line 64,
  4,838,400,000 flicks.
- **The cue** (criterion 4): the logic item `cue` and the Spawn `sting` on `cue.occurrences` with `quantize {tempo:
  140, grid: bar}`, playing a 4,800-sample cosine, over 8 s. **The drift**: the same Spawn at 124 beats a minute on a
  list given as data (#500's form), `calls`, over 1,940 s: one row a flick after line 999 (1,364,311,741,936) and one
  on line 1,001 (1,367,043,096,774).
- **The shots** (criteria 5, 6): a 3D document (camera at the origin looking down −z) whose Spawn `shots` plays, from
  each row's `point`, a probe of four 0.3 s tones at 0.25: 200 Hz, 1,000 Hz, 4,242.6407 Hz and 12,000 Hz, one shot
  every 2 s, with `air` at its defaults and the bus `reverb`. Each tone's level is a least-squares sine fit over its
  middle 0.2 s, both channels; a response is each tone's gain against the 200 Hz tone's, in dB.
- **The moving voice** (criterion 7): a 2.5 s strip of a 300 Hz and a 6,000 Hz tone at 0.2 each, under the Emitter
  `siren` (its `distance` at the design's defaults, `air` at its defaults with a send to the bus `room`) on the scene
  item `car`, whose position keys run from (0, 0, −10) at 0 s to (0, 0, −60) at 2 s.
- **The first fixture** (criteria 9, 12, 8): 12 s of noise on each of two strips; the list `music` holds a row of
  kind `a` at 0 s and one of kind `b` at 5.2 s; Spawn `a` (pan −1, so the left channel is A alone) has no `quantize`;
  Spawn `b` (pan +1, the right channel) has `quantize {tempo: 120, grid: bar}` and `ends {spawns: [a]}`.
- **The second** (criterion 10): two 60 s strips; rows `a` at 0 s, `b` at 5.2 s, `a` at 37.2 s; each Spawn quantized on
  the bar at 120, naming the other in `ends`, with `enter: same_position`.
- **The third** (criterion 11): 12 s strips A, B and C; rows `a` at 0 s, `b` at 5.2 s, `c` at 5.6 s; B and C (both pan
  +1) quantized on the bar, B's `ends` naming a and c, C's naming a and b.
- **The crowd** (criterion 8's reading): 48 rows at 0 s, their points 10 m to 60 m ahead, one Spawn (`max_voices: 48`)
  playing 10 s of a 440 Hz tone at 0.01, with `air` at its defaults and without `air`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white
space collapsed. Each test's name starts with `AC<n> #293.<id>`. Every planted test first holds the real program to
the same judgement, which must pass.

| ID | File (tests) | What it asserts, and the wrong program each fails on |
|---|---|---|
| AC1 `#293.3db8fc48` | `ac1-sequencer.test.ts` (3) | The sequencer baked over 840 steps holds exactly 128 rows, row n `{step ⌊n × 75,600,000 ÷ 11,760,000⌋, t n × 75,600,000, note, a n + 1, b 0, line n}`, and no trap. `media_mix` over the 8 bars: 128 voices of `notes`, voice n of occurrence n with `start` n × 75,600,000; before each voice silence, and from sample ⌈n × 75,600,000 ÷ 14,700⌉ its 3,600 samples fit the tone on both channels, gain over 0.1. `occurrences_drop_offset`, through `deep-logic` and through the scenario: the rows, the voices planned and the voices heard each fail, their first failure naming note 1 (line 1 at 75,600,000 flicks, in step 6), the first line off a step |
| AC2 `#293.c3cc1835` | `ac2-offset-trap.test.ts` (3) | `late` with offset 11,760,000 (the step length) and with 4,294,967,295: exactly one trap, `{item: seq, step: 60, kind: occurrences, occurrence: note, row_offset: <the offset>}`; the list is the one row of step 30, at flick 30 × 11,760,000 + 11,759,999, none of step 60 or 90. `occurrence_offset_clamped`: fails for both offsets, naming the note row a 2 b 0 of step 60 |
| AC3 `#293.964b035c` | `ac3-sequencer-seek.test.ts` (2) | The straight play passes criterion 1's judgement of samples; seeked back to bar 5's line in the same play, and seeked 1,000 samples into note 66 by a call that plays nothing before, the segment to the end of bar 8 hashes as the straight play's samples. `spawn_offsets_from_live_clock`: the seek to bar 5's line differs, and the failure names note 64, the first voice from the seek on |
| AC4 `#293.cf41e198` | `ac4-tempo-grid.test.ts` (4) | The cue: one voice, `start` 4,838,400,000; silence before sample 329,143 and the tone from it. The drift: voices with `start` 1,365,677,419,354 and 1,367,043,096,774, each silent before and sounding from its line's first sample. `spawn_starts_at_occurrence`: fails naming the occurrence at step 400, its voice sounding from sample 320,000. `quantize_adds_rounded_lengths`: passes the cue, and fails the drift naming bar line 1,000, its voice at 1,365,677,419,000 flicks, 354 flicks early |
| AC5 `#293.f220fe81` | `ac5-air.test.ts` (2) | The shot 35 m ahead, with `send: "none"`: its response reads −3.01 dB within 0.1 dB at 4,242.6 Hz, within 0.5 dB of flat at 1,000 Hz and under −12 dB at 12,000 Hz. The shot 21.5 m ahead: its send adds −23 dB of its own level within 0.05 dB, and with the bus `reverb` muted it adds nothing. `air_cutoff_linear_in_hz`: fails naming the voice 35 m from the listener |
| AC6 `#293.2352ec03` | `ac6-air-direction.test.ts` (2) | Shots 35 m ahead and 35 m behind: each reads −3.01 dB within 0.1 dB at 4,242.6 Hz and a send of −10.595 dB within 0.05 dB; the voice behind is within 0.02 dB of the voice ahead at every tone and in its send. `air_dulls_voice_behind`: fails, and every failure names the voice behind |
| AC7 `#293.ed1cc52b` | `ac7-air-seek.test.ts` (2) | Played straight, the 6,000 Hz tone against the 300 Hz tone reads at least 20 dB lower at 57.5 m (1.85 to 1.95 s) than at 12.5 m (0.05 to 0.15 s); seeked back to 1.3 s in the same play, and by a call that plays nothing before, the segment to 2.5 s hashes as the straight play's. `air_filter_restarts_at_seek`: differs first in block 487, the block of the seek's first sample 62,400 |
| AC8 `#293.bf4f3590` | `ac8-budgets.test.ts` (4, timed) | `benchmarks/budgets.json` holds a task whose `criteria` name the ID, valid against the merge base's. The first fixture mixed over 7 s and over 8 s: `mix.spawns.b.grid_lines` is 1 in each. `spawn_requantizes_each_block`: fails naming spawn b. The crowd for 10 s with `air` and without, each a fresh `deep-show run` timed from outside, a warm-up pair and five: both sides play 48 voices and their PCM differs; the five differences are logged against 200 ms, 2% of one core; on a machine `judgeLimit` can't judge, `INCONCLUSIVE` |
| AC9 `#293.4a293bee` | `ac9-ends.test.ts` (3) | The first fixture over 8 s: A plays its strip from 0 s; A's gain reads 0 dB within 0.05 dB at 5.5 s and 5.99 s; the right channel is silent before sample 288,000 and B's strip from it; b's voice has `start` 4,233,600,000; A's gain at 6.25 s reads −3.01 dB within 0.05 dB of its gain at 3 s; A still sounds in the last 10 ms before 6.5 s and is silent from sample 312,000; a's voice has `end` 4,586,400,000. `ends_never_ends`: fails naming the voice of track A, still sounding at 7.000 s. `ends_fade_from_occurrence`: fails naming sample 264,000 (5.5 s) |
| AC10 `#293.86d52532` | `ac10-same-position.test.ts` (2) | The second fixture over [0, 7 s) and [37.5 s, 39 s): b's voice has `start` 6.0 s and a's second 38.0 s; the right channel is silent before sample 288,000, and from 5 ms after it fits B's strip from the same strip time (6.005 s on); in those first 5 ms each sample is its strip's sample at that time, at or under the voice's gain; the same for A on the left from sample 1,824,000 at 38.0 s of its strip; B is silent from 38.5 s. `enter_same_position_at_zero`: fails naming the voice of track B |
| AC11 `#293.b2999da4` | `ac11-one-voice-a-line.test.ts` (2) | The third fixture over 8 s: exactly one voice has `start` 4,233,600,000, C's, and no voice of b is planned; the right channel is silent before sample 288,000 and for 1 s from it is C's strip alone; A is silent from 6.5 s. `ends_starts_both`: fails naming bar line 3, with 2 new voices planned on it |
| AC12 `#293.4d752e8b` | `ac12-seek-into-fade.test.ts` (2) | The first fixture: played straight, A's gain at 6.2 s reads between −0.5 dB and −6 dB of its gain at 3 s; seeked back to 6.2 s in the same play, and by a call that plays nothing before, the segment to 8 s hashes as the straight play's. `seek_restores_only_new_voice`: differs first at sample 297,600, in block 2,325 |

Test count: 3 + 3 + 2 + 4 + 2 + 2 + 2 + 4 + 3 + 2 + 2 + 2 = 31.

## Readings where the issue and the design leave a choice

- **The surface.** The rows and the trap through `deep-logic`, the one place the base shows a list and a trap; the
  voices, grid lines, filters, sends and fades through `media_mix`'s PCM, with `voices[].start` and `end` read beside
  it where a criterion gives flicks.
- **"Each row at the step holding its line with the line's offset."** The row's `step` and its `t`; the offset is
  their difference from the step's time, so no offset column is read.
- **"Naming the first note."** Lines count from 0. Line 0 is on step 0, so a module that drops offsets leaves it; the
  first note it moves is line 1, 5,040,000 flicks into step 6, and the first failure names it.
- **"Seeked into bar 5 then played … from bar 5 on."** Both a seek to bar 5's line (in the play that played the 8
  bars) and a seek inside bar 5, into a sounding voice, by a call that plays nothing before it; each compared from its
  first sample to the end of bar 8. The planted Spawn is held to the first.
- **"A planted Spawn that reads offsets from the live step clock."** The twin's row above: the clock restarts where
  the play does, so only a seek off a step moves voices.
- **"An occurrence at step 400 of a 60 Hz item."** A logic item's row without an offset. **"At 124 beats a minute,
  line 1,000 sits at 1,365,677,419,354 flicks."** A voice whose occurrence is one flick after line 999 has that
  `start`; a second, whose occurrence is on line 1,001, starts on it (Scope: "the first line at or after its
  occurrence"). 354 flicks are under a sample (14,700 flicks), so no sample shows the planted grid: it is read from
  `start`, and the samples show only that each voice sounds from its line's first sample.
- **"The −3 dB point of the filter's measured response within 0.1 dB."** The response at 4,242.6 Hz reads −3.01 dB
  within 0.1 dB of the level at 200 Hz, where every cutoff here is far above. Two bounds make it a low-pass's point
  and nothing more: within 0.5 dB of flat at 1,000 Hz, under −12 dB at 12,000 Hz. The design names a low-pass biquad
  and no Q; these hold for any Q that puts −3 dB at the cutoff.
- **"Sent to the reverb bus at −23 dB at 21.5 m."** A second voice, 21.5 m ahead. A Spawn's voices play on the master
  at the base, so the send can't be heard alone: its level is the power it adds, against the same mix with `send:
  "none"`, and "the reverb bus" is shown by muting that bus, which must take the whole send away. No tolerance is
  given; 0.05 dB is #1818's for a send.
- **"The same cutoff and send."** Each voice has its distance's cutoff and send (4,242.6 Hz, −10.595 dB at 35 m), and
  the two agree within 0.02 dB at every tone. The pan of a voice behind is its mirror ahead (the base's law), so both
  are centred.
- **"A voice that moves from 10 m to 60 m over 2 s."** An Emitter's strip, since `air` is on an Emitter too and the
  base's Spawn hears each voice from a fixed point; its item's position keys are the chosen surface above. The test
  also holds that the voice grows duller as it moves, so a mix that ignores `air` fails it.
- **"Naming the first block."** A block is 128 samples from sample 0; the failure names the block of the first
  sample that differs, which for the planted programs is the block of the seek's first sample: block 487 for 1.3 s
  (sample 62,400, mid-block), block 2,325 for 6.2 s (sample 297,600).
- **"Quantized planning adds no work per block."** By a count, not time, as #194's and #538's redrafts read "no work
  per frame": `grid_lines` doesn't grow with the blocks played. "Compared with the merge base" is the perf lane's: a
  task in `benchmarks/budgets.json` that names the criterion.
- **"Recorded as a reading against 2% of one core (estimate)."** A reading, not a limit: the test logs the five
  differences, their median as a share of a core and how `judgeLimit` reads them against 200 ms, and fails only when
  the machine can't judge (`INCONCLUSIVE`) or a side isn't what is timed (48 voices each, their PCM differing). It
  times this suite's debug build, start to exit, with air and without.
- **"Track A plays from 0 s."** A's Spawn has one occurrence at 0 s and no `quantize`. **"A's gain reads −3.01 dB …
  at 6.25 s."** A is alone on the left channel at gain 1, so its gain is the least-squares gain of the left channel
  against its strip over 96 samples centred on 6.25 s, against the same at 3 s. **"A is gone from 4,586,400,000
  flicks."** The left channel is silent from sample 312,000, and not in the 10 ms before it.
- **"B's first sample at 6.0 s is its strip's sample at 6.0 s."** Position, not level: Strip and track fades any
  strip that starts inside its source over at least 5 ms, and the issue doesn't lift that. So the 5 ms from the line
  may rise (each sample between 0 and the voice's gain times its strip's sample), and from there the mix must be the
  strip from 6.005 s on. A voice entering at 0, or a sample late, fails.
- **"Start only C at 6.0 s."** No voice of B is planned or heard at all: its occurrence isn't moved to a later line.
- **"The first fixture played from a seek to 6.2 s."** As criterion 3's two seeks. The test also holds that the
  straight play is fading A at 6.2 s, so a mix with no fade fails it.

## Not tested, because no criterion reaches it

`grid: beat` and `{per_beat}`, `beats_per_bar` other than 4, an `origin`, `tempo: tempo_map`; `ends.beats` other than
1; a Spawn that names itself in `ends`; ties on one line broken by the list's order; `same_position` wrapped to a
shorter strip; `air`'s `near`, `far`, `from` and `to` other than the defaults, values held outside `near` to `far`, a
`lowpass` or a `send` alone as `none` on an Emitter; the ramp across one block; a Spawn voice that follows a moving
item (`at: a | b`); offsets read by bursts, `start_on`, `since`, `last`, `next` and `rank`; the list's order with
offsets; a rollback dropping rows with their offsets; offsets in step hashes, the bake key and logic.determinism;
`occurrence.undeclared`; a video export; the web runner. They are follow-ups for the implementer's own tests.

The issue's one comment moves here, from #491, the half of the cue alignment record that needs sound bakes (the strip
cue, the word, onset, peak and occurrence anchors, `move: sound` and `land: sample`). No criterion of this issue
reaches a cue, so none is tested here; the base's `media_mix` already resolves a strip cue on an onset or a peak with
`land: frame | sample` (#500).

`BASE-FAILURE.txt` is the run at the base.
