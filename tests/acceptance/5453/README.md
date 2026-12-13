# Acceptance tests for #5453: a MIDI file whose tempo changes inside a bar imports, on the import job

Written first, blind, from issue #5453 (its opening paragraph, Scope and one acceptance criterion), the design sections
it names (canvas primitives: Tempo map and cue alignment; the import job's MIDI tool as `packages/jobs/import/README.md`
and `index.ts` describe it, with its `import.midi` check and qualification), AGENTS.md (Proof), the technical design
(Dogfooding; Repo guards), and the closed predecessor's suite `tests/acceptance/516` as the house pattern for this
surface, at base commit `1adbe542c4` (`1adbe542c4bb77ee847dff685dc028078ea683b3`), by a job that never saw an
implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-midbar-tempo.test.ts` | `#5453.8a223d34`: every onset of the imported score, through its tempo map, on the file's 48 kHz sample; planted `moves_change_to_bar_line` fails naming `5:3.5` or tick `8880` | 2 |
| `helpers.ts` | the planted plug-in, its install by `deep install`, and `deep_job {op: list}`; the rest (the hub, `deep mcp`, the import, `deep-show run`) is `../516/helpers.ts` | |
| `fixtures.ts` | `midbar.mid`'s generator and the file's note times; `node tests/acceptance/5453/fixtures.ts <folder>` writes it and prints its SHA-256 | |
| `plant/` | the planted importer's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`, as #516's) | |
| `twins.json`, `lane.json` | the criterion's ID to its planted name; the folder runs alone (it starts a real hub) | |
| `BASE-FAILURE.txt` | the suite run once at the base (pending) | |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence -p deep-show --bin deep-hook --bin deep-evidence --bin deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5453 --no-file-parallelism --testTimeout=1800000 --hookTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5453/tsconfig.json
```

The hub needs the debug `deep-hook` and `deep-evidence`, and the score plan the debug `deep-show` (all from
`target/debug`; a test names what it lacks with `BLOCKED:`). The file starts its own hub in a temp home under
`/tmp/dh516-*` (#516's helper) and stops every process it started by its PID; `deep install` of a planted plug-in runs
as a child the test waits for. Node built-ins and vitest. No network past 127.0.0.1, no model, no GPU, no app.

## The surface under test

The issue names the MIDI import (`midi-import@1.0.0`, `import.from: midi {file, map}`), its tempo map, and
`import.midi`'s hold of every onset to the sample at 48 kHz. It leaves open where a mid-bar change lives (a segment
starting inside a bar, or a bar split into segments of a shorter meter keeping the bar numbering); the tests read only
what either gives: the onsets deep-show plans through the fragment's `tempo_map`. **Every name marked *(chosen)* is this
job's choice**, the least the criterion needs; the implementer builds exactly these, or a dispute goes to a blind
redraft. Failures are matched by what the criterion says they name, never by a sentence.

### The world and the call

As #516's: a real hub (`deep hub run`) in a temp home, `packages/jobs/import` installed with `deep install`, a `deep mcp`
the test talks to as an agent's MCP client does. The kind `import` lists exactly one tool matching
`^midi[a-z0-9_-]*@\d+\.\d+\.\d+$`, registered by the plug-in's default export through `deep.registerJobTool` with
`run: {dir, entry}`. A run is `deep_job {op: "run", kind: "import", tool, params: <JSON text>, inputs: [{name: "file",
path}]}` with params `{"from": "midi", "map": SCORE_MAP}`: program 0 → `{source: {synth: {preset: triangle}}, stem:
keys}`, program 33 → `{source: {synth: {preset: saw}}, stem: bass}` *(chosen, as #516's map)*.

### The onsets (first test)

The run is `done`; its `fragment` output is a JSON object holding `tempo_map` and exactly one `score.music@1` item. The
test takes those two into its own film (a camera, `transport {span: 30s, frame_rate: 24, sample_rate: 48000}`), shows
it by `deep-show run` (`deep show`, outcome `presented`), then asks `{call: "score_plan", doc, item}`: its `note_on` has
one entry a note of the file (40), and their `sample`s, sorted, equal the file's note-on times sorted, each
`round(seconds × 48000)` exactly, seconds through the file's tempo events (500,000 µs a quarter to tick 8,640, 666,667
µs after). The first note after the change, `5:3.5` (tick 8,880), must sound at sample 448,000 (464,000 with the change
at bar 5's line, 444,000 with it at bar 6's).

### The planted importer (second test)

As #516's suite plants tools, with this suite's own names. The test makes a plug-in with one tool for `import`,
registered under **the right midi tool's own descriptor** (read from the import plug-in's default export called with a
`deep` that only records) with its `tool` changed and `run.entry` set to `deep-5453-plant.mjs` *(chosen)*, laid with
`deep-5453-plan.json` *(chosen)* in a copy of the right tool's folder. That entry runs the tool's own entry with
**`DEEP_5453_PLANT=moves_change_to_bar_line`** *(chosen)* in its environment. The right tool, seeing it, imports with
every tempo or meter change that falls inside a bar moved to a bar line (the bar's own line or the next one, the
implementer's pick: the fixture makes the first wrong note the same either way) and does nothing else differently.

| Plant (`twins.json`) | Tool *(chosen)* | Control *(chosen)* |
|---|---|---|
| `moves_change_to_bar_line` | `moves-change-to-bar-line@1.0.0` | `midi-as-is@1.0.0` |

The control, through the same entry with no plant, must install, be listed, and import `midbar.mid` (`done`). Then the
plant is installed, and the kind's own judges must fail it naming the first note after the change, `5:3.5` (its bar
and beat) or `8880` (its tick), as a word:

- if the kind's qualification holds this suite's `midbar.mid` (the implementer's choice), `deep install` refuses it
  (exit ≠ 0), it isn't listed, and the install's output names the note;
- otherwise it installs and is listed, and its run on `midbar.mid` is `failed` or `refused` with no output kept, its
  `reason` naming the note (as `import.midi` names the first note that lands elsewhere).

A plant that installs but isn't listed, or is listed after a failed install, fails the test.

## Fixture

Written by `fixtures.ts` at test time, the same bytes on every run:

| File | SHA-256 | What it is |
|---|---|---|
| `midbar.mid` | `2fb08d74f0d6df8661dae84774eb35407c4b8631ad0e79675cf7c2f41994fca1` | format 1, 480 ticks a quarter, 3 tracks: a conductor (4/4 at tick 0; 500,000 µs, 120 BPM, at tick 0; 666,667 µs, 90 BPM, at tick 8,640 = bar 5 beat 3; ends at bar 9); program 0 on channel 0 (note-on velocity 0 as note-off), keys on every beat of bars 1–4 and 6–8, 7:2.5, and in bar 5 only 5:1, 5:3.5 and 5:4; program 33 on channel 1 (note-off events), bass on each beat 1 of bars 1–8; 40 notes |

Bar 5 holds no note after its downbeat and before 5:3.5, none at the change itself, so with the change moved to
either bar line the first note whose onset moves is `5:3.5`, tick 8,880. At the base the MIDI tool refuses the file,
`tempo_off_bar` naming tick 8,640 (checked once outside the suite with the base's `midi.mjs`).

### The oracle

The file's note times are the MIDI timing rule #516's suite ported from the upstream MIDI libraries' tests (tick to
seconds through each tempo event's microseconds a quarter note), as `sampleOf` in `fixtures.ts`, run on the canvas's own
score plan. No upstream file is copied.
