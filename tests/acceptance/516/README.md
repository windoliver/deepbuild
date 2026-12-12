# Acceptance tests for #516: sprite sheets as flipbooks and MIDI files as scores, on the import job

Written first, blind, from issue #516 (its opening paragraph, Scope, three acceptance criteria, Proof and Depends on),
its parent #216 and sibling #515, its oracle page (`doneright/oracles/issues/516.md`), the design sections it links
(Asset job, Asset job: imports and its as-built notes, Score `score.music@1` and `score.render@1`, Pack: pixel@1
drawing on a grid, Asset job: pixel kinds, Check input: pixel kinds, Tempo map and cue alignment, Mark set: atlas
tiles), AGENTS.md, and base commit `850a2d2bf1` (`850a2d2bf1267211780180b489cc7612e5368b2b`), by a job that never saw an
implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-sprites.test.ts` | `#516.9a8b41f3`: 12 frame images at their offsets and the three clips with the file's durations; planted `drops_trim_offsets` refused at install naming `frame.4`; with `pixel` set every frame passes pixel.grid | 3 |
| `ac2-midi.test.ts` | `#516.8719f43a`: every onset of the imported score, through its tempo map, on the file's 48 kHz sample; planted `ignores_tempo_change` refused at install naming `9:2`; program 81 left out of the map fails naming `81` | 3 |
| `ac3-taste.test.ts` | `#516.e95c476f`: the screenshots and the walk's recording from the canvas's own frames, and the one taste call on them | 1 |
| `helpers.ts` | the world (hub, `deep mcp`, the import plug-in), the import, readers of what it writes, the plants, `deep-show run`, `deep-canvas-render raster`, PNG and APNG | |
| `fixtures.ts` | every fixture's generator; `node tests/acceptance/516/fixtures.ts <folder>` writes them and prints their SHA-256 | |
| `plant/` | the planted importer's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) | |
| `twins.json`, `lane.json` | each criterion's ID to its planted names; the folder runs alone | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence -p deep-marks-render -p deep-show --bin deep-hook --bin deep-evidence --bin deep-canvas-render --bin deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/516 --no-file-parallelism --testTimeout=1800000 --hookTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/516/tsconfig.json
```

The hub needs the debug `deep-hook` and `deep-evidence`; the score plan the debug `deep-show`; the pictures the debug
`deep-canvas-render` (all from `target/debug`; a test names what it lacks with `BLOCKED:`). Each file starts its own
hub in a temp home under `/tmp/dh516-*` and stops every process it started by its PID. Node built-ins and vitest. No
network past 127.0.0.1, no model, no GPU (`raster` is the canvas's CPU path), no app.

## The surface under test

The issue names `import.from: sprites {file, layers}` and `midi {file, map: {program → score instrument}}` and their
outputs in words. **Every name marked *(chosen)* is this job's choice**, the least the criteria need; the implementer
builds exactly these, or a dispute goes to a blind redraft. Refusals are matched by what the criterion says they name,
never by a sentence.

### The world and the call

A real hub (`deep hub run`) in a temp home, `packages/jobs/import` installed with `deep install`, a `deep mcp` the test
talks to as an agent's MCP client does. The kind `import` lists exactly one tool whose name matches
`^sprites?[a-z0-9_-]*@\d+\.\d+\.\d+$` and one matching `^midi[a-z0-9_-]*@\d+\.\d+\.\d+$` *(chosen: names starting
`sprite` and `midi`)*, each registered by the plug-in's default export through `deep.registerJobTool` with
`run: {dir, entry}`. A run is `deep_job {op: "run", kind: "import", tool, params: <JSON text>, inputs: [{name, path}]}`.

### Sprites (criteria 1 and 3)

- **Params**: `{"from": "sprites"}`; with a palette set, `{"from": "sprites", "pixel": {"palette": "meadow8", "cell":
  16}}` *(chosen: `pixel {palette, cell}`, the drawing kind's field, whose `pixel.grid` output check runs only with it
  set)*. `layers` (`merge` by default) isn't read: the fixture has one layer.
- **Inputs**: `file`, the sheet's JSON, and `image`, the sheet's PNG *(both the kind's existing inputs)*.
- **Outputs** *(chosen)*:
  - `frame.0` to `frame.11`: one PNG a frame, in the file's frame order. Each is the sprite's own size (the JSON's
    `sourceSize`, 32 × 32) with the trimmed frame's pixels placed at its offset (`spriteSourceSize.x`, `.y`) and
    alpha 0 elsewhere, so a frame keeps its size and offset, and pixel.grid can read each as one frame of whole cells.
  - `clips`: JSON `{<tag>: [{"frame": <index of frame.N>, "ms": <duration>}]}`, one key a tag, its frames in order.
  - `fragment`: a whole document the canvas draws, holding one item a clip whose `name` is the tag (`idle`, `walk`,
    `hit`), each playing its clip's frames for their durations at their offsets (an atlas tile set with an animated
    row is one way: Mark set: atlas tiles). Every asset it names is one of the job's outputs.
- **Criterion 1**: every pixel of each `frame.N` equals `framePixel(N, x, y)` (alpha 0 pixels match on alpha alone);
  `clips` deep-equals `CLIPS`; with `pixel` set, `gridHolds` of `packages/jobs/asset-tools/check/pixel.mjs` (pixel.grid)
  on the 12 frames, each read as one frame, with `meadow8` and 16 returns no failure.

### MIDI (criterion 2)

- **Params**: `{"from": "midi", "map": {"<program>": <score instrument>}}`, each value a `score.music@1` instrument
  entry `{source, stem}` *(chosen: the instrument's ID is the implementer's)*. **Program numbers are as stored in the
  file, 0 to 127**: program 81 is the program change byte 81 (0x51), not one-based.
- **Input**: `file`, the .mid bytes.
- **Output** *(chosen)*: `fragment`, a JSON object holding `tempo_map` (the document field, `{segments}`) and `items`
  with exactly one `score.music@1` item, one event a note of the file. It may be a whole document; the test takes those
  two fields into its own film (a camera, `transport {span: 40s, frame_rate: 24, sample_rate: 48000}`).
- **The onsets**: that film shown by `deep-show run` (`deep show`, outcome `presented`), then `{call: "score_plan",
  doc, item}`: its `note_on` has one entry a note, and their `sample`s, sorted, equal the file's note-on times sorted,
  each `round(seconds × 48000)` exactly, seconds through the file's tempo events (500,000 µs a beat to tick 15,360,
  666,667 µs after).
- **The unmapped program**: the same file with a map of programs 0 and 33 only: `status` `refused` or `failed`, no
  outputs, and the `reason` holds `81` as a word.

### The planted importers

As #515's and #2388's suites plant tools: the judge is the kind's qualification, run by `deep install` with no
person. `plant()` makes a plug-in at test time with one tool for `import`, registered under **the right tool's own
descriptor** (read from the import plug-in's default export called with a `deep` that only records) with its `tool`
changed and `run.entry` set to `deep-516-plant.mjs` *(chosen)*, laid with `deep-516-plan.json` *(chosen)* in a copy of
the right tool's folder. That entry runs the tool's own entry with **`DEEP_516_PLANT=<plant name>`** *(chosen)* in its
environment. The right tool, seeing `DEEP_516_PLANT`, imports wrong exactly as the plant is named and does nothing else
differently. A control through the same entry with no plant must qualify and be listed.

| Plant (`twins.json`) | Tool *(chosen)* | Control *(chosen)* | Imports wrong | At install |
|---|---|---|---|---|
| `drops_trim_offsets` | `drops-trim-offsets@1.0.0` | `sprites-as-is@1.0.0` | each frame's pixels at (0, 0), its offset dropped | refused (exit ≠ 0) naming `frame.4` (or `frame 4`), the walk's first frame and the first whose offset isn't (0, 0); not listed |
| `ignores_tempo_change` | `ignores-tempo-change@1.0.0` | `midi-as-is@1.0.0` | 120 BPM throughout | refused naming bar 9's first note as `9:2` (its bar and beat) or `15840` (its tick); not listed |

The kind's qualification holds **this suite's `sheet.json`, `sheet.png` and `song.mid`, byte for byte**, with the
params above (`map` as `SCORE_MAP`) *(chosen)*, so each plant's refusal can name the frame or the note.

### The taste call (criterion 3)

`ac3-taste.test.ts` imports the sheet, copies the job's outputs into a store by SHA-256, and draws with
`deep-canvas-render raster` (`look: "clean"`) the fragment with only one clip's item: idle, walk and hit, each at the
middle of each of its frames, set side by side as one PNG a clip, and the walk at 25 fps over two loops as an APNG. They
are written outside the tree to `<os tmp>/deep-516-shown/<name>-<sha256>.(png|apng)` and listed; attach them with
`node scripts/evidence-media.mjs push 516 <file>…` and show them in the session. The call is recorded in
**`docs/evidence/516/taste.json`** *(chosen)*: `{"criterion": "#516.e95c476f", "screenshots": [3 SHA-256s],
"recordings": [1 SHA-256], "call": "looks_right" | "looks_wrong", "by", "delegation"}`, as #132's. With no file, or one
on other files, the test fails `INCONCLUSIVE:`, never PASS; `looks_wrong` fails it. Nothing in criteria 1 and 2 reads a
picture.

## Fixtures

Written by `fixtures.ts` at test time, the same bytes on every run (PNG IDAT stored by `deflateSync` at level 0):

| File | SHA-256 | What it is |
|---|---|---|
| `sheet.json` | `862fa64d709290a0eefadca918a3d2cc394af25c4fd074acd12300bc379b7723` | a sheet's JSON in an upstream sprite editor's array form: 12 frames, each `trimmed`, `frame` its place in the sheet, `spriteSourceSize` its offset and trimmed size, `sourceSize` 32 × 32, `duration` in ms; `meta.frameTags` idle 0–3, walk 4–9, hit 10–11 |
| `sheet.png` | `c35879d590dd4fb9d10b8b7974c8225019e2ed2bf411afe37aa80c9387967129` | 128 × 96 RGBA, frame k's trimmed pixels at (32·(k mod 4), 32·⌊k ÷ 4⌋), every opaque pixel a `meadow8` color |
| `song.mid` | `21ee48a9c5bbaa8f4878ac73a09a8c834ef8f31eecdd4ca0a2c8ec0e41e7f960` | format 1, 480 ticks a beat, 4 tracks: a conductor (4/4, 500,000 µs at tick 0, 666,667 µs at tick 15,360 = bar 9); program 0 on channel 0 (note-on velocity 0 as note-off), 33 on channel 1 (note-off events), 81 on channel 2 (running status); 73 notes, none at bar 9's downbeat, bar 9's first at 9:2, tick 15,840, sample 800,000 (792,000 if the change is ignored) |

Idle frames sit at offset (0, 0) and walk and hit frames don't, so dropping offsets moves the walk first. Durations:
idle 200, 100, 100, 400; walk 80, 80, 120, 80, 80, 120; hit 60, 240 ms.

### The oracle

The upstream sprite editor's `tests/cli/sheet.sh` (at `331e898ef4`) rebuilds a sprite from a trimmed sheet by placing
each frame's pixels at its `spriteSourceSize` offset; criterion 1's per-pixel check is that rule, run on our output,
with this suite's own sheet in the same JSON form. The upstream MIDI libraries' tests (tick to seconds at 500,000 µs a
beat, a tempo change mid-file, a format 1 merge) are ported as `sampleOf`, run on our score's plan. No upstream file is
copied.
