# Acceptance tests for #294: compressed sound in the web player

Written first, blind, from issue #294 (its opening paragraph, Scope, Fields, eight acceptance criteria, Proof and
Oracle lines), the six design sections it links and the base commit `c2c032b1f` (origin/main when this job started),
by a job that never saw an implementation; none exists at the base, and no other worktree, branch, pull request or
session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). The issue's Oracle page lists no upstream test for any criterion, so there
is no oracle folder.

## What was read

- **The issue**, saved for this job, with #219 (its epic) and #172, #498, #501 and #503 (what it depends on) for the
  words it cites. A criterion's ID is the first 8 hex digits of the SHA-256 of its text, trimmed, white space
  collapsed (`criterionId` in `scripts/proof-change.mjs`); every test's name starts with the ID of its criterion.
- **The design**: Export: web player: compressed sound; Export: web player; Decode worker; Seam and backend;
  Determinism; the threats table; and what they lean on: Strip and track, Device gate, Frame budget and the budget
  class table (The cost model), Transport, How we know version 0 works (Wrong programs, Dogfooding), and
  `docs/parallel-proof.md` sections 5 to 7 and 12a. AGENTS.md, GLOSSARY.md and ADR 0001.
- **The base, for surfaces and conventions only**: `crates/deep-show/src/export/web.rs` (the bundle's writer, its
  receipt, `refusals`, how a file is stored, the planted exports and players), `media.rs` and `mixdown.rs`
  (`media_import`, `media_decode`, `workers`, `media_mix`), `main.rs` (the scenario, `planted`),
  `crates/deep-codecs` (README, `lib.rs`, `flac.rs`), `crates/deep-player` (README, `web/element.js`),
  `crates/deep-canvas/src/budget.rs`, `packages/jobs/score/tool/flac.mjs`, `scripts/benchmark.mjs`,
  `benchmarks/budgets.json`, `benchmarks/process-reader.mjs`, the lint scripts for comments and waits, and the
  suites `169`, `172`, `2856`, `2892`, `498/decode`, `499/mix`, `501`, `503`, `3441` and `3827`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design, a fixture as its
test made it, or the base's own decode worker and mix, asked in the same run.

## Run them

macOS with Google Chrome and FFmpeg (libopus, libmp3lame, libx264); Node 24 and the pinned Rust toolchain first on
`PATH`; `npm ci` and `npm run build --workspaces` once. One file at a time:

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/294 stems.test.ts --testTimeout=600000 --hookTimeout=180000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/294
```

A `--root` run leaves Vitest's cache in `tests/acceptance/294/node_modules`; delete it.

- **The binary.** Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features
  --features full`, debug, through #169's `useShow`), or, when the run sets `DEEP_BIN_DIR`, starts the `deep-show`
  in that folder and builds nothing. The decode worker is that binary started as `decode-worker`.
- **One at a time.** `lane.json` puts the folder in `alone` (`shared: the GPU`): every file starts cargo, and seven
  of the nine play a bundle in headless Chrome on WebGPU. `readings.test.ts` and `frame-load.test.ts` are its timed
  files. `stems.test.ts` and `cap.test.ts` are listed slow by what they do (20 plays of a second each and 46 MB of
  samples read back; three exports of 200 and 300 MiB of decoded sound), not by a recorded time: none exists yet.
- **No sound leaves the machine.** Chrome is started with `--mute-audio` beside #172's flags; the page's audio
  output still runs. No test plays through a system player.
- **Safety.** Every folder a test makes is under the system's temporary folder and removed after its test or file;
  the server is a child process and Chrome a process group of its own, each stopped by its PID. Nothing outside
  127.0.0.1 is asked.
- **The run's record** is written under `<tmp>/deep-294-proof/` (the Proof line's list): `flac-fixture/` and
  `opus-fixture/`, each with its `bundle/` and `receipt.json`; `decoded.json`, each file's sample hash in the player
  beside the decode worker's; `mix.json`, the measured mix, span by span; `refused.json`, the three refused exports'
  replies; `planted.json`, each planted program with the failure this suite's check gave it; `readings.json`, the
  byte ratios, the decode time, the memory and the frame-load reading with the load they were taken at. Each
  reading is also printed with its criterion's ID.
- **How long.** Not measured with the work, which doesn't exist. Fixtures take about 5 s (the stems) and 10 s (the
  fifteen large files) in test code; each page load of the stand-in took about a second and each played second
  about 1.3 s at a 1-minute load of 42 on 18 cores. With 14 page loads, about 40 played seconds and about 30
  `deep-show run`s, the estimate is 15 to 25 minutes on the loaded machine once the binary is built. On the base,
  where every test fails at its first new assertion, the nine files took 2 to 10 s each, 54 s in all, at a
  1-minute load of 33 to 46 (`BASE-FAILURE.txt`).

Nothing missing passes (invariant 2): a missing tool or browser fails with `BLOCKED:`, a reading that can't count
fails with `INCONCLUSIVE:`, and neither is a pass or a skip.

## Criteria to tests

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#294.9a61bd29` | `stems.test.ts` (3), `opus.test.ts` (1) | The ten-stem piece exports; its bundle matches its receipt, carries each of the 10 FLAC files by hash, holds no WAVE, AIFF or CAF file and no run of any stem's decoded samples; `workers` lists a decode of each file in a decode worker; the receipt's `audio` lists each file's bytes and decoded bytes (frames × 2 × 2) and their sums. In headless Chrome on WebGPU, every sample of every stem read through `probe({pcm})` is the decode worker's, hash and first difference. Twenty 1 s spans (18 drawn from seed 294 on the half-second grid, and the two astride the loop restarts at 12 s and 24 s) are each sought, played and read through `probe({mix})`, and measured against `media_mix`'s segment in dBFS; the readings are recorded. The planted `web_decodes_with_browser` fails, naming the Opus file and the first sample |
| 2 | `#294.ad473bb4` | `opus.test.ts` (3) | The Opus fixture (6 s, stereo, 128 kbit/s constant) decodes in the decode worker to 288,000 frames; exported, its bundle carries it by hash, and every sample the player holds is the worker's. The planted `opus_other_arithmetic` (worker) and `web_opus_other_arithmetic` (player) each fail, naming the first sample |
| 3 | `#294.1a029479` | `cap.test.ts` (4) | With `audio_max` 256: fifteen FLAC files of 314,572,800 decoded bytes are refused `web.audio_max`, naming the total and exactly the three largest (26, 25 and 24.5 MiB), nothing written; the ten of 209,715,200 bytes export, with those bytes in the receipt. `audio_max` 257 is refused, naming `audio_max`. The planted `web_counts_compressed_bytes` fails, naming the receipt |
| 4 | `#294.982a1a26` | `formats.test.ts` (3) | A piece with a WAV and an MP3 strip is refused `web.audio_format`, naming the MP3's file with a `fix` that names FLAC and not naming the WAV; a video strip is refused as #172 holds it. The WAV piece exports, carries the WAV's own bytes by hash, and in Chrome its samples are the worker's and its first 2.75 s play with no underrun, measured against the app's. The planted `web_passes_mp3` fails, naming the file, and its bundle's player stops before `ready` with a notice naming the file |
| 5 | `#294.b679d4dc` | `ready.test.ts` (3) | With the last stem's response held back by the server: not ready, and play(), a seek, a click and three typed keys leave the clock at 0 and the player paused; once released, ready fires at 0, paused, nothing asked before is played, `step` is 0 and the held stem's samples are the worker's with no play made. A fresh page's first second plays with 0 underruns and sounds. The planted `web_decodes_on_first_play` fails, naming the underrun count |
| 6 | `#294.f2675e3f` | `truncated.test.ts` (2) | A FLAC cut at 55% of its bytes, whose STREAMINFO declares all 144,000 frames, is refused `web.audio_undecoded`, naming the file, after a decode worker decoded it, nothing written. The planted `web_skips_worker_decode` fails, naming the export; no decode worker decoded the file, and its bundle's player stops before `ready`, naming the file |
| 7 | `#294.c08e4074` | `budgets.test.ts` (4), `readings.test.ts` (1) | A task of `benchmarks/budgets.json` names the criterion, valid against the merge base's budgets. The Opus file's stored bytes are under 10% of frames × 2 × 2, the bundle carries it by hash and holds no decoded form of it, and the receipt's own two numbers hold the same. The planted `web_ships_opus_decoded` fails, naming the file. The FLAC fixture's ratio is recorded. The decode time at load and the memory over the decoded sound are read and recorded, and count only on a reference Mac at rest |
| 8 | `#294.d3745add` | `frame-load.test.ts` (2) | With every frame held 6 ms before the page's own frame code runs, 2 s of the ten-stem piece count 0 underruns and their 200 blocks of 480 frames hash as the same span played first without the hold; the page made an audio worklet node, no worker and has no shared memory. The planted `web_mixes_in_frame_loop` fails, naming the underrun count |

Test count: 3 + 4 + 4 + 3 + 3 + 2 + 4 + 1 + 2 = 26.

## The surface under test

`deep-show run` (one JSON scenario a line, one answer line), #172's bundle and its `<deep-player>`, read through
`probe()`. No new binary and no new call. **Every name marked *(chosen)* is this job's**, the smallest the criteria
need, shaped like the surface beside it; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The export

`{call: "export", doc, out, video: {codec: "web", web: {audio_max: 256}}}`: the design's `web.audio_max`, in MiB,
sits where #172's `web.sources` does. A sound strip is a strip whose `src: {asset: <SHA-256>}` is a sound file; a
file is named everywhere by that SHA-256, the name the document, the store and the bundle know it by *(chosen)*.

**The receipt** gains the design's `audio: {files, bytes, decoded_bytes}`, read as *(chosen)*:
`files: [{file, bytes, decoded_bytes}]`, one entry for each sound file the bundle carries; `file` its SHA-256;
`bytes` the bytes of the bundle's stored file that carries it (the `bytes` of the entry of the receipt's `files`
whose `sha256`, or `inflated.sha256`, is that hash, as #2892 stores files); `decoded_bytes` its frames × channels ×
the bytes of a sample as the player holds it, 2 for 16-bit FLAC and WAV; and `audio.bytes` and `audio.decoded_bytes`
their sums. A bundle **carries a file by hash** when such an entry exists and its bytes on disk, inflated when the
entry says so, hash to the file's SHA-256.

**Refusals** keep the base's form, `{outcome: "refused", refused: [{code, why, …}]}`, with nothing written. Three
codes *(chosen)*:

| Code | When | The entry holds |
|---|---|---|
| `web.audio_format` | a strip's sound is compressed in a format other than FLAC and Opus | `file`, and `fix`, a sentence that holds `FLAC` |
| `web.audio_undecoded` | the decode worker didn't decode a FLAC or Opus file whole | `file` |
| `web.audio_max` | the decoded sound is past `audio_max` | `decoded_bytes`, the total, and `largest: [{file, decoded_bytes}]`, exactly the three largest files, the largest first |

No refusal entry may hold the `file` of a sound that ships. An `audio_max` above 256 is refused with a reply that
holds the word `audio_max`; its code isn't read.

### probe() *(every addition chosen)*

`probe()` keeps #172's answer and, for a piece with a sound strip, gains:

- `audio.sample_rate`: 48000, the rate of the output and of the mix.
- `audio.files: {<file SHA-256>: {sample_rate, channels, frames}}`: every sound file the bundle carries, as the
  player decoded it while it loaded. A file is there only once it is decoded.
- `audio.underruns`: a whole number, the requests of the audio output since the page loaded that the player could
  not fill with the mix for their clock times (as the device gate's `stats.underruns` counts the app's). It counts
  truthfully in every player, planted ones too.
- `load.audio_decode_ms`: beside #2892's `load.inflate_ms`, the time in ms the player spent decoding its sound
  files while it loaded.

`probe(ask)` takes one optional object and adds what it asks for; it still writes nothing and changes no state:

- `probe({pcm: {file, from, frames}})` adds `pcm: {file, from, frames, channels, f32le}`: frames `from` to
  `from + frames` of that file's decoded samples, interleaved, as f32 little-endian, in base64: the bytes
  `media_decode` writes for the same frames. The tests ask 48,000 frames at a time and hash what they read; there
  is no hash field to trust.
- `probe({mix: {from, frames}})` adds `mix: {from, frames, f32le}`: the two channels, interleaved f32
  little-endian in base64, that the audio output took for the clock's frames `from` to `from + frames` (frame n is
  clock time n ÷ 48,000 s, the sample `media_mix` calls `first + n`); or `mix: null` when the output hasn't taken
  one of those frames or the player no longer holds it. The player holds at least the last 4 s the output took.
  This is what was played, never a second render: criterion 8's blocks are hashed from it by the test.

Members, events and notices are #172's: `ready`, `paused`, `currentTime`, `play()`, `pause()`, `timeupdate` (fired
while the clock runs, which the tests wait on), and `[data-deep-notice]` elements, one of which names a file that
stops the player by its SHA-256 or its path in the bundle.

### The app's side

The base's own calls, asked in the same run: `media_decode` (each file's samples as f32 little-endian, and the pid
of the decode worker that decoded it), `media_import` (the large files' probes), `workers` (`{pid, role, jobs:
[{op, file}]}`: the tests read a `decode` job on a file's SHA-256 in a `decode_worker` that isn't `deep-show`),
and `media_mix` of the very document exported, with `write: true` segments.

## Planted programs

Chosen by the scenario's `planted` key; at the base each answers `bad_input`, which each planted test reads as its
own failed assertion, `deep-show knows the planted program <name>`. A planted player is written into the bundle by
the planted export, so the test still loads the bundle its receipt names. Each planted program is the shipped one
but for what its line says.

| Name *(chosen)* | What it does, and doesn't | AC | The failing check, and what its message names |
|---|---|---|---|
| `web_decodes_with_browser` | The player decodes each sound file with the browser's own audio decoder (`decodeAudioData`) and never with ours; it holds and reports what that gave | 1 | the player's samples against the worker's: the Opus file's SHA-256 and `differs first at sample <n>` |
| `opus_other_arithmetic` | The decode worker started for the scenario decodes Opus with a build of our decoder whose arithmetic is the other form (floating point where the shipped build is fixed point, fixed point where it is floating point), so its samples of the fixture differ; every other format is the shipped worker's | 2 | the same: `differs first at sample <n>` |
| `web_opus_other_arithmetic` | The same other-form build in the player, the worker left as shipped | 2 | the same |
| `web_counts_compressed_bytes` | The export sums each file's bytes in the bundle where it should sum decoded bytes, so nothing here reaches `audio_max` | 3 | the refusal past `audio_max`: `the export is delivered, not refused; its receipt lists audio …` |
| `web_passes_mp3` | The export bundles an MP3 strip's file by hash without refusing it; the player is the shipped one | 4 | the MP3 refusal: the file's SHA-256; and the page's notice names the file |
| `web_decodes_on_first_play` | The player is ready once every file has matched its hash, decoding none; its first play() starts the clock and the output at once and decodes the files then, on the page's thread, so the output finds no samples until that ends | 5 | no underrun in the first second: `the player counts <n> underruns, not 0` |
| `web_skips_worker_decode` | The export bundles each FLAC and Opus file without asking the decode worker to decode it | 6 | the refusal of the cut file: `the web export of the piece with the cut stem: the export is delivered, not refused` |
| `web_ships_opus_decoded` | The export bundles the Opus file's decoded samples (as PCM or in a WAVE file) where the Opus file should be | 7 | the Opus file by hash and under 10%: the file's SHA-256 |
| `web_mixes_in_frame_loop` | The player mixes on the page's thread inside its frame callback and has no mixer off it: each frame it hands the output the samples up to the output's clock plus one display frame and its class's frame CPU (4 ms), so it plays as the shipped player while a frame's work stays within that, and the output runs short when a frame is held longer | 8 | no underrun under the hold: `the player counts <n> underruns, not 0` |

## Fixtures

All made at test time in `fixtures.ts`; CC0; no personal data. Sizes below were read in this job's own run of the
fixture code.

- **The stems** (`makeStems`): 10 FLAC files of 12 s, 48 kHz, stereo, 16-bit, written by the base's own FLAC
  writer (`packages/jobs/score/tool/flac.mjs`). Each channel is two sines of its stem's own frequencies at 0.03
  and seeded noise at 0.001, so no two samples of two stems agree, a stem doesn't end as it begins, and no 10 ms is
  silent. Expected samples: the integers written ÷ 2^15 as f32, which `media_decode` must give before any export
  is asked. About 11.1 MB for 23,040,000 decoded bytes.
- **The ten-stem piece** (`stemsPiece`): a 2D film of 30 s, 320 × 180, `budget.class: figure`, a dot a driver
  moves with time (so it draws every frame), and ten looping strips from 0, each on its own track with its own
  gain (0 to −4.5 dB) and pan (−0.9 to 0.9): a dropped, delayed or swapped stem, a loop that restarts a sample
  late and a block of silence each change the mix by far more than −96 dBFS.
- **The Opus fixture** (`makeOpus`): 6 s of two tones, a sweep and seeded noise, stereo at 48 kHz, encoded by
  FFmpeg's libopus at 128 kbit/s constant in Ogg; 97,246 bytes here, 8.44% of its 1,152,000 bytes at 16 bits.
- **The WAV effect and the MP3** (`makeWav`, `makeMp3`): 2 s each; the WAV 16-bit stereo PCM written in test code,
  the MP3 by libmp3lame at 192 kbit/s. Each plays from 0.5 s in a piece of 4 s.
- **The cut FLAC** (`makeCutFlac`): 3 s written whole, then its first 55% of bytes kept: STREAMINFO still declares
  144,000 frames. The base's decode worker must decode fewer, or refuse it, before the export is asked.
- **The large files** (`makeLarge`): FLAC, 16-bit stereo, a tenth of a second of tones and then silence, about
  25 to 36 KB each. Ten of 15.5 to 24.5 MiB decoded sum to 200 MiB; with five more of 26, 25, 19, 16 and 14 MiB,
  300 MiB. Decoded bytes are frames × 2 × 2 from each file's STREAMINFO, and `media_import` must probe the same
  frames. The largest is 6,815,744 frames; by the base's code its worker holds about 12 bytes a sample while it
  decodes one, about 165 MB, inside its 200 MB (an estimate, not a reading).
- **The silent twin**: the ten-stem piece with no strip; the base exports and plays it.

## The server, the browser and the hold

- **The server**: a `node:http` listener in a child process serving the bundle as written at 127.0.0.1 with
  #172's headers. Asked to, it holds one path's response until the test releases it, and says when the page asked.
- **The browser**: Google Chrome (`CHROME_BIN`, else the application folder), `--headless=new`, #172's flags and
  `--mute-audio`, a fresh profile, driven over its DevTools protocol by `helpers.ts`. Play is started as a
  person's gesture. Keys are typed with their text: a key sent without text hides the page in this Chrome.
- **A script before the page's own** (`Page.addScriptToEvaluateOnNewDocument`), read back as `window.__deep294`:
  it wraps `requestAnimationFrame` to time each frame and, when asked, hold it; counts constructions of `Worker`,
  `SharedWorker`, `AudioWorkletNode` and `AudioContext`; keeps the clock at the `ready` event; and waits in the
  page for `ready`, a notice, a clock time or a frame. It adds nothing to the player.
- **"Every frame held at 1.5× its class's frame CPU"**: the piece's class is `figure`, whose frame CPU is 4 ms
  (the budget class table), so 6 ms. In each display frame, before the first animation callback of the page runs,
  the script spins for 6 ms on the page's thread; every frame of the 2 s must have been so held, or the test fails.

## BLOCKED and INCONCLUSIVE

- **BLOCKED**: no Chrome, no DevTools port in 60 s, or no WebGPU adapter headless; FFmpeg or one of its encoders
  missing; no merge base for the budgets; `DEEP_BIN_DIR` set with no `deep-show` in it.
- **The mix against the app's** (criteria 1 and 4): by Determinism, audio across architectures is a reading and a
  peak difference above −96 dBFS is INCONCLUSIVE, never PASS. A span the player doesn't hold or plays as silence
  fails.
- **Criterion 7's readings** are INCONCLUSIVE off a reference Mac, off mains power, in Low Power Mode, with a
  thermal state that isn't nominal or at a 1-minute load above the cores, and when the footprint can't be read.
  Otherwise they pass once recorded: the estimates are not limits.
- **Criterion 8** is read on any machine and recorded with the load. Off a reference Mac it is INCONCLUSIVE.
  **The machine's starvation is told from the player's by the frames themselves**: the hold takes 6 ms of a
  display frame, so the next frame starts well within 100 ms of the one before it ending; where a frame of either
  play started later than that, the page's thread was kept from running by the machine, and the run is
  INCONCLUSIVE with the load. With every frame on time, an underrun or a block that differs is the player's and
  fails. The planted test needs no quiet machine: it only needs the count to rise.

## Readings where the issue leaves a choice

- **Opus: the issue and the design disagree.** The issue's Scope says the decode worker decodes Opus "in its
  fixed-point form" and criterion 2 plants "a floating-point build of either decoder"; the design's Decode worker
  section, changed for #503 by the base's commit `0c15c787c`, says a port of the reference decoder's float form on
  pinned libm. The issue wasn't changed with it. These tests hold what both state and decide neither: the worker
  and the player give the same samples by hash through our own decoders, and a planted build of either side whose
  Opus arithmetic is the other form fails, naming the first sample. No test fails a program for decoding Opus as
  the base's worker does, or for decoding it in fixed point. The receipt's `decoded_bytes` for the Opus file may
  be 2 or 4 bytes a sample (16-bit integers or f32), and "under 10%" is judged against the criterion's own
  arithmetic, 16-bit stereo at 48 kHz.
- **"On the reference Mac"** (criterion 1): sample hashes don't depend on the machine, so they are judged wherever
  Chrome gives WebGPU.
- **"No PCM"**: no bundle file, inflated where stored compressed, is a WAVE, AIFF or CAF file or holds 128
  consecutive samples of any stem, one second in, as f32 or as 16-bit PCM of either byte order.
- **"20 sampled 1 s spans"**: 18 starts drawn from seed 294 on the half-second grid of 0 to 28.5 s, and 11.5 s and
  23.5 s, astride the two loop restarts. Each is a seek, a play and a read of what the output took.
- **"Naming the file"**: by its SHA-256. **"300 MiB"**: `decoded_bytes: 314572800`. **"Its three largest
  files"**: those three, in order, and no fourth.
- **"Ships as it is"**: the bundle's file inflates to the WAV's own bytes; #2892 decides whether it is stored
  compressed.
- **"Takes no input"**: a click and three typed keys, as a person's, move no clock and start no play.
- **"Until every file decodes"**: the state is made by holding one file's response; that nothing decodes after
  `ready` is read from the held file's samples before any play, and from the planted player's underruns.
- **"The first second"**: the play from 0 until the clock passes 1 s.
- **"Bundle bytes"** (criterion 7): the bytes of the bundle's file that carries the sound, not the whole bundle,
  which holds the player.
- **"Compared with the merge base"**: the budgets table's own way, as #172's: a task of `benchmarks/budgets.json`
  names the criterion and `validateBudgets` holds the table to the merge base's; the budget window measures both
  sides (`docs/parallel-proof.md`, 12a).
- **"The player's memory over its decoded sound"**: the footprint of the browser's processes with the piece ready,
  less the same with its silent twin ready, over the receipt's decoded bytes, less 1.
- **The audio worklet**: the Scope's "mixes in an audio worklet … shares no memory … one thread" is read as: the
  page constructs an `AudioWorkletNode` and no worker, and has no `SharedArrayBuffer`.

## A wrong program for each sentence

| Sentence | A wrong program a tagged test fails on |
|---|---|
| 1: carries the 10 FLAC files by hash and no PCM | the base, which refuses the strip; an export that bundles each stem as WAV; one that bundles a file no decode worker decoded |
| 1: the receipt lists their bytes and decoded bytes | the base, whose receipt has no `audio`; a receipt whose decoded bytes are the files' own |
| 1: each file's samples equal the worker's | a player whose FLAC decode is off by a sample or a block; a player that never decodes |
| 1: the mix is measured and recorded | a player that plays silence (fails); one that drops, delays or swaps a stem or restarts a loop a sample late (INCONCLUSIVE, never a pass) |
| 1, 2, 3, 4, 5, 6, 7, 8: the planted sentence | the planted program named above |
| 2: worker and player give the same Opus samples | a player whose Opus decode keeps the encoder's pre-skip |
| 3: 300 MiB refused, naming three files and the total | the base, which names no file; an export that names every file, or the total in compressed bytes |
| 3: 200 MiB exports | an export that counts 4 bytes a 16-bit sample and refuses it |
| 3 (Fields): at most 256 | an export that takes `audio_max` 257 |
| 4: MP3 refused, naming the file, FLAC the fix | the base, which names the strip and no fix |
| 4: the WAV ships as it is and plays | an export that refuses PCM or transcodes it; a player silent on PCM |
| 5: no play, seek or input until every file decodes | a player that starts the play it was asked before ready; one ready before its last file decoded |
| 6: a stream that ends early is refused | an export that bundles a file because the worker gave some samples, as the base's worker does for the cut file |
| 7: the Opus bytes under 10% | an export that wraps the file in a larger one, or ships it decoded |
| 7: the readings are recorded | a player with no `load.audio_decode_ms` |
| 8: 0 underruns under the hold | a player whose mix waits on the frame |
| 8: the blocks equal the unloaded play's | a player that fills a starved request with silence and doesn't count it |

## Not tested, and why

- AIFF PCM (the WAV sentence is the criterion's), Opus in WebM, FLAC at 24 bits, and more than two channels.
- The design-text line of the Scope (Seam and backend, Decode worker, the threat row): prose, held by the docs
  lints.
- Decoding while the piece plays, other compressed codecs and video: the issue's "Not in this task".
- The 200 MiB piece in a browser: the criterion asks that it exports.
- That a correct player stays under `audio_max` in memory: the export's count is held; the memory is a reading.
- The limits of criterion 7's readings: the issue gives estimates, not limits.

## What the implementer adds outside this folder

- The export, the decode worker's whole-file decode, the player's decoders, mixer and `probe()` additions, and the
  nine planted programs, as above.
- A task in `benchmarks/budgets.json` whose `criteria` hold `#294.c08e4074`, valid against the merge base's
  budgets, with its benchmark script.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.
- The design text the Scope names, and a rebuilt `crates/deep-player/web/dist/`.

Throwaway stand-ins of the player (a right one, one that mixes in its frame loop, one that stops) were written
outside the checkout to run the browser driver, the hold and the judges both ways, and deleted; the judges were
also proven on made-up replies and `probe()` answers, 94 judgements, each passing and failing as it should.
