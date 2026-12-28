# Acceptance tests for #77: six fixture films, one per primitive group

Written blind: from the issue, the design and the base commit only, with no look at any #77 implementation.

## What was read

- Issue #77 (five criteria, no comments) and its oracle page (no upstream test for any criterion). Its dependencies
  #239, #417, #500, #501, #502, #504, #521 and #525 are all closed at the base.
- `node scripts/design-section.mjs --issue 77`: Six fixture films ("Each fixture film's manifest lists the kinds,
  fields and canvas modules of its primitive group, and a film that never reaches one is INVALID; it scrubs exactly at
  every cue start and end, one flick either side of each, every occurrence's flick, and 20 seeded off-grid times
  reached from later times"), Determinism, Export and the cost model (the export class's 300 MB a film).
- `docs/canvas-primitives.md` at the base, for the group sections each manifest names.
- The suites this one reuses: `tests/acceptance/239/` (the two films, `determinism`, `export`, `frame_budget`, the
  taste call), `501/` (the JSON readers, `deep-show run`, the reference-Mac gate), `1897/` (`seeded`, `below`),
  `157/` (the receipt's fidelity reader, the MP4 reader, `video_writer_drops_frame`), `1899/` (`budgetOf`, the stub
  fingerprints), `502/`, `504/`, `525/` (the fields of the narration, figure and physics films), and
  `scripts/benchmark.mjs` (`parsePeakRss`).
- `crates/deep-show/src/time.rs` (`determinism`'s `at_times`), `crates/deep-show/src/points.rs` (`world`'s
  `occurrences`), `crates/deep-canvas-marks/src/pathops.rs` (`trim`), and the planted names in
  `crates/deep-show/src/main.rs` and `export.rs`.

## Base

`762da65bf` (`762da65bf7690ca812552d3afe1219e0762e31c4`, "Merge pull request #4126 from
windoliver/feat/945-example-ladder"). At the base, `tests/fixtures/films/` holds `strokes-and-paper` and
`camera-and-transitions` (#239's) with no `manifest.json`. The other four films, the manifests, the check run, the trim
plant and `docs/evidence/77/` don't exist.

## Run them

```
node node_modules/vitest/vitest.mjs run --root tests/acceptance/77 --testTimeout=600000 --no-file-parallelism
```

Run it under the machine's test grant (`node scripts/throttle.mjs test --wait 30 -- …`). Builds happen on first use:
`deep-show --no-default-features --features full`, `deep-gpu`, `deep-gpu --features test-meter`, and, for
`budget.test.ts`, `deep-gpu` at the merge base from a `git archive` of it under `target/base-77/<sha12>/`. A build
that fails reads BLOCKED. Each test reads its film and manifest first, so at the base no build starts. `lane.json`
runs the folder alone, with `budget.test.ts` timed.

Typecheck: `node node_modules/typescript/bin/tsc -p tests/acceptance/77/tsconfig.json`.

## Criteria → tests

| ID | Criterion (short) | Tests |
|---|---|---|
| `#77.8d9bc311` | renders from its document, no film-specific code | `films.test.ts`: no source under `crates/`, `packages/`, `adapters/` names a film or `tests/fixtures/films`; per film, its group's primitives, `deep show` with no error, the middle frame at its size; twin: the same document under another `id` draws the same pixels |
| `#77.2750eb98` | seek = play at 20 even times on the reference Mac; H.264+AAC past the four guards; each planted twin fails naming its fault | `seek-play.test.ts` (20 evenly spaced times, INCONCLUSIVE off a reference Mac after the comparison holds); `exports.test.ts` (delivery read from the receipt and the MP4; twin: `video_writer_drops_frame` is not delivered, export.fidelity naming frame 2) |
| `#77.5cd99373` | GPU budget and under 300 MB on the reference Mac, compared with the merge base | `budget.test.ts`: the frame budget's GPU limit PASSes and `deep-gpu run` peaks under 300 MB, printed beside the merge base's reading; INCONCLUSIVE off the reference Mac or under load; twin: the test meter at 100 ms FAILs the GPU limit |
| `#77.821fb107` | manifest names the group's kinds and fields; unreached reads INVALID naming it; seek = play at cue edges ±1 flick, occurrences, 20 seeded off-grid times; planted trim fails naming the time | `manifest.test.ts` (each manifest; the check run reads all six PASS; twin: `particles@1` added to the strokes manifest reads INVALID naming it); `seek-play.test.ts` (cue edges, ±1 flick, occurrences; 20 off-grid times seeded 77); `trim-twin.test.ts` (unplanted PASS, `trim_keeps_last_frame_length` FAIL naming a time inside a trim) |
| `#77.b55780b5` | screenshots and a recording per film, one taste call | `shown.test.ts`: the 12 files in `docs/evidence/77/`, and INCONCLUSIVE unless `TASTE.json` says `looks_right` on exactly these files |

## Deliverables

### The six films

Each is `tests/fixtures/films/<name>/film.json` plus its files under `tests/fixtures/films/<name>/assets/`, each named
in the document's `assets` by its SHA-256:

- `tests/fixtures/films/strokes-and-paper/` (#239's, kept)
- `tests/fixtures/films/camera-and-transitions/` (#239's, kept)
- `tests/fixtures/films/figure-with-controls/` *(chosen)*
- `tests/fixtures/films/physics-with-sound/` *(chosen)*
- `tests/fixtures/films/narration-with-captions/` *(chosen)*
- `tests/fixtures/films/claims-film/` *(chosen)*

### What each film must hold

Every film: `profile: "film"`; `look.asset` naming a delivered look as `"<id>@1"`; an even `size`;
`transport.{span, frame_rate, sample_rate?}` with a whole number of frames and 300 frames or more; `budget.class` a
class with a frame limit (not `export`); a strip playing a delivered sound asset; and a `cue` marker or a shot, except
the physics film, whose world must raise one occurrence or more instead. The film exports to H.264 with AAC and is
delivered.

- **strokes-and-paper**: #239's group check, unchanged. A `path@1` stroked through a `trim` op, with a channel keying
  its trim start, end or offset through two values or more; a look with basis `drawing` and a `paper` ground; a
  `text@1`; a camera. The trim plant changes the trimmed stroke between the first and last key of a trim channel.
- **camera-and-transitions**: #239's group check, unchanged. Three shots or more on its camera, each moving, of two
  kinds of move or more; transitions of two kinds or more besides cuts.
- **figure-with-controls**: two `assemblies` or more; a control of `class: "document"` and a control with two
  `stages` or more, each with a `shot`; a `card` with a `title`; a driver whose `vars` read `controls/…`.
- **physics-with-sound**: a `worlds.<id>` of `kind: "physics.world@1"` with a dynamic body; a spawn whose `on.list`
  is `<id>.occurrences` and whose `play.src` is a delivered sound.
- **narration-with-captions**: `script.narrator.name`; two `script.lines` or more, each with `t`, `text` and a
  `recording` of a delivered asset; `script.captions.profile`; a `ducking` entry with `key: "narration"` and a
  `target` bus; `strips.music`.
- **claims-film**: a `title`; `record` with `subject`, a non-empty `read` and `fit_to` (Timeline from the record);
  one `script.lines` entry or more.

### The manifest

`tests/fixtures/films/<name>/manifest.json` *(chosen)*:

```json
{
  "film": "<name>",
  "sections": ["<a #### heading of docs/canvas-primitives.md>", "…"],
  "kinds": ["<item or world kind, e.g. path@1>", "…"],
  "fields": ["<a path into film.json, '/'-separated, '*' for any key or index>", "…"],
  "modules": ["<a key of the document's requires.modules>", "…"],
  "shot": "<the time of the check run's screenshot: flicks or \"<n>s\">"
}
```

Every section must be a heading of `docs/canvas-primitives.md`; every kind must be some `kind` in the document; every
field path must match in the document; every module must be in `requires.modules`; `shot` must be inside the span.
Each manifest must name at least its group's entries, *(chosen)* from the design's sections:

| Film | sections | kinds | fields |
|---|---|---|---|
| strokes-and-paper | `Path \`path@1\`: ops`, `Paint (fill and stroke)`, `Look \`look@1\`: paper` | `path@1` | `items/*/params/ops/*/trim`, `items/*/params/paint/stroke`, `look/asset` |
| camera-and-transitions | `Camera \`camera@1\``, `Shot`, `Transition` | `camera@1` | `shots/*/move`, `transitions/*/kind` |
| figure-with-controls | `Assembly`, `Control`, `Field lists: \`card\`` | `camera@1` | `assemblies/*`, `controls/*/stages`, `card/title`, `drivers/*/vars` |
| physics-with-sound | `World and backend \`physics.world@1\``, `Occurrence list`, `Spawn` | `physics.world@1` | `worlds/*/bodies`, `spawns/*/on/list`, `spawns/*/play/src` |
| narration-with-captions | `Narration and captions`, `Ducking`, `Look \`look@1\`: captions` | `text@1` | `script/narrator`, `script/lines/*/recording`, `script/captions/profile`, `ducking/*/key` |
| claims-film | `Timeline from the record`, `Narration and captions` | `text@1` | `record/subject`, `record/read`, `record/fit_to`, `script/lines/*/text` |

### The check run

`scripts/checkpoint-77-films.mjs` *(chosen)*, run as
`node scripts/checkpoint-77-films.mjs --films <dir> --out <dir>`. `--films` is a folder of `<name>/{film.json,
manifest.json, assets/}`, as `tests/fixtures/films`. For each film it plays the film through the shipped binaries and
calls, and reads which manifest kinds and fields the playback reaches. It writes the pictures into `--out`
(`docs/evidence/77/` for the real run). It exits 0 and its **last stdout line** is one JSON object:

```json
{"films": [{"film": "<name>", "result": "PASS" | "INVALID", "unreached": ["<kind or field the film never reaches>"]}]}
```

`result` is `INVALID` exactly when `unreached` is non-empty, and `unreached` names each entry. A copy of the strokes
film whose manifest adds `particles@1` to `kinds` must read `INVALID` with `unreached: ["particles@1"]`.

### "No film-specific code in the app"

The films run through the base's shipped binaries and calls (`deep show`, `deep_show`, `eval`, `determinism`, `world`,
`export`, `verdict`, `frame_budget`). No source under `crates/`, `packages/` or `adapters/` (outside `tests/` and
`fixtures/` folders) names a film or `fixtures/films`. The same document under another `id` draws the same middle
frame.

### Times the seek is compared at

- 20 evenly spaced times: `⌊k × span / 20⌋` flicks, k = 0 … 19 *(chosen)*.
- Every `cue` marker's `t` and `t + span`, and every shot's `start` and `end` *(chosen: a shot is the camera film's
  cue)*, each with the flick before and after it, kept inside `[0, span)`.
- Each occurrence's flick: the `world` call's `occurrences[].t`, or `step × 705,600,000 / step_rate`.
- 20 off-grid times: mulberry32 seeded **77** *(chosen)*, in `(0, span)`, none on a frame's start.
- All through `determinism` with `compare: "same_machine"` and `display_hz: 144`, which reaches each seek by a cold
  jump from a later time. The 20 even times read INCONCLUSIVE off a reference Mac, after the comparison holds.

### Planted names the implementer must add

- **`trim_keeps_last_frame_length`** *(chosen; no trim plant exists at the base)*: a deep-show scenario `planted` name.
  Under it, a `trim` op (`crates/deep-canvas-marks/src/pathops.rs`) measures the path's length from the last frame
  drawn instead of the frame asked for, so a seek inside a trim differs from play. `document.determinism` at ten times
  inside the strokes film's trim channels (key span ± one frame) must PASS unplanted. Planted, it must FAIL with an
  error whose `t` is one of those times.
- The export twin reuses the base's **`video_writer_drops_frame`** (#157's). For each film, the export must not be
  delivered, and an `export.fidelity` issue must name frame 2.
- The budget twin reuses the base's `deep-gpu --features test-meter` with `stub_meter` at 100 ms and the reference
  fingerprint (#1899's). It must FAIL the GPU limit.
- The manifest twin is built by this suite (`particles@1` added to a copy of the strokes manifest). The implementer
  adds no name for it.

### Budgets

`deep-gpu run` with `frame_budget` (#239's call) over each film, run under `/usr/bin/time -l`. The peak memory is
"maximum resident set size", read by `scripts/benchmark.mjs`'s `parsePeakRss`, and must be under 300 MB
(300 × 10⁶ bytes) *(chosen)*. The GPU limit must PASS. The same call runs on `deep-gpu` built at the merge base (`git
merge-base HEAD origin/main`), and both readings are printed side by side *(chosen: compared means reported beside,
not judged against)*. Off a reference Mac, or with the load above the core count, the test reads INCONCLUSIVE.

### Evidence

Written by the check run into `docs/evidence/77/`, from the renderer's own output:

- `<film>.png` for each of the six: one frame at `manifest.shot`, at the film's `size`.
- `<film>.mp4` for each of the six: its recording playing.

Twelve files: `strokes-and-paper.png`, `strokes-and-paper.mp4`, `camera-and-transitions.png`,
`camera-and-transitions.mp4`, `figure-with-controls.png`, `figure-with-controls.mp4`, `physics-with-sound.png`,
`physics-with-sound.mp4`, `narration-with-captions.png`, `narration-with-captions.mp4`, `claims-film.png`,
`claims-film.mp4`.

### TASTE.json

`tests/acceptance/77/TASTE.json` is recorded later by someone else, never by this job:

```json
{
  "issue": 77,
  "criterion": "#77.b55780b5",
  "verdict": "looks_right" | "looks_wrong",
  "who": "<who made the call>",
  "when": "<ISO 8601 time>",
  "screenshots": {"<each of the 12 file names>": "<its SHA-256>"},
  "note": "<optional>",
  "maker": {"<optional>": "…"}
}
```

Without it, or with hashes that aren't this run's files, the test reads INCONCLUSIVE. `looks_wrong` fails.

## At the base

See `BASE-FAILURE.txt`: 7 files and 65 tests, none passing. 64 read BLOCKED: the four new films are missing, and the
two #239 films have no `manifest.json`. The last one, `shown.test.ts`, reads INCONCLUSIVE because there is no
`docs/evidence/77/`. No cargo build ran.
