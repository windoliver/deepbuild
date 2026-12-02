# Acceptance tests for #510: narration beyond the shipped defaults

Written first, blind, from issue #510 (its opening paragraph, both Scope bullets, four acceptance criteria, Proof and
Depends on), the design sections it links and those they lean on, and the base commit `a04b680c5` ("design(#510): a
line's direction and its engine's marks, the networked engine, profile rows and mix.loudness, as they are built", a
docs-only commit on top of `a75521550`), by a job that never saw an implementation; none exists at the base, and no
other checkout, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). The issue's Oracle line says no upstream test checks
these criteria, so there is no oracle lane.

## What was read

- The issue's body as given to this job. Each test's name starts with its criterion's ID, `#510.` and the first 8 hex
  digits of SHA-256 of the checkbox's text after `- [ ] `, trimmed, white space collapsed (`scripts/proof-change.mjs`).
  The issues it names (#156, #310, #509, #200, #511) for the words it cites.
- `docs/canvas-primitives.md` at the base: Loudness and caption profiles (its "As built (#510)": the two registries,
  a row's targets and rules, `sources: [{value, page, read}]`, the kit's rules `targets` and `sourced`, the pack
  check's error naming the registry, the row, the rule and `targets/<target>`); Check input: mix kinds (its "As built
  (#510)": `mix.loudness {measure, reading, target, tolerance}`, the INCONCLUSIVE row with one approval ask); Check
  input: `narration.transcript@1`; Narration and captions (its "Direction and marks (#510)": `narration.direction`,
  the record's `direction` and `direction_ignored`, the notice, tags taken out of both sides, `media_heard`'s `tags`,
  marks, the three conditions, the receipt's `words`); Narration: speech engines (its "As built (#510)": the param
  `direction`, which engines take which fields, `elevenlabs@1.0.0`, its price, `elevenlabs-key`, `ELEVENLABS_API_KEY`,
  `ELEVENLABS_API_URL`, the one call a line and its answer, `marks`); Analysis bake; Registry and seal: registries;
  Registries and closed lists; Marker; Time and the flick; Export.
- `docs/technical-design.md`: Narration, captions and profiles; `deep.registerJob` and `deep.registerJobTool`; the Job
  row; Budget; Dogfooding. `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`.
- At the base, for call shapes and conventions only: `crates/deep-show/src/{heard,narration,verdict}.rs`,
  `crates/deep-canvas/src/document/packs.rs` (a refused entry's issue), `crates/deep-canvas-media/src/{script,
  captions,delivery}.rs` (marker names, the shipped rows), `packages/hub/src/jobs.ts` (the paid gate),
  `packages/extension-host/src/job-kinds.ts`, `packages/jobs/speech` (the extension and its host). The suites `509/`
  (imported: the hub world, the speech host, deep_job, takes spoken by `say`, films, `heardBack`), `501/` and `502/`
  (imported: the build, scenarios, the store, a film whose master is one sound), `200/` (packs with `entries`,
  `install_pack` with `session`, `registries`, the approval ask), `306/`, `499/mix/`, `1819/`, `1922/`, `3569/`.

What the base already does and these tests don't credit: #509's speech kind with three tools, the transcript row,
`media_heard`, words records and word markers, exports and receipts; #200's registries, pack entries, pack check and
the author binding; the hub's paid gate, which holds any tool with a `cost` on one authority ask and reserves its
price before its call. What it lacks: `profile.loudness@1` and `profile.caption@1` (a pack that fills one is refused,
"this build declares no registry"), the check kind `mix.loudness` (its requirement is BLOCKED, `module_missing`),
`direction` on a line (ignored) and on `speech` (refused, "/direction unlisted_field"), `tags` in `media_heard`
(ignored), `elevenlabs@1.0.0`, `marks`, and `words` on a receipt.

## Run them

macOS with the repo's Node and the pinned Rust toolchain first on `PATH`, one file at a time:

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci && npm run build --workspaces                # once: the hub runs packages/cli/dist/main.js
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked -p deep-hook                   # the hub won't start without it
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/510 <file> --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/510/tsconfig.json     # exits 0
```

A `--root` run leaves Vitest's cache in `tests/acceptance/510/node_modules/.vite`; delete it. Each file builds
`deep-show` once (`--features full`, #501's `useShow`); every `it` carries #501's 3,600,000 ms timeout.

- **Lanes:** `lane.json` puts the folder in `alone` (the sandbox log stream, the speech host's fixed port, the GPU
  export). No file is timed, and none is listed slow: `engines.test.ts` took 22 to 67 s at the base and 61 to 66 s
  against the throwaway guess below. No line is needed anywhere else in the repository.
- **Needs:** `rows.test.ts` and `direction.test.ts` need only the build. `engines.test.ts` needs macOS `say` with the
  Samantha voice, `uv`, the speech host's weights in the model cache, `ps`, and a shell that may start the
  supervisor's sandbox for the test extension's tool.
- **Safety:** the hub world is #509's (`<tmp>/dh509-*`, removed after the file; the hub, `deep` and `deep mcp` with
  `HOME` in that folder; the speech host with your `HOME`, started with the design's run line, `uv run --script
  packages/jobs/speech/host/host.py --port 8720`). Every process is stopped by its PID. Nothing leaves 127.0.0.1 and
  nothing is paid: the host reads `ELEVENLABS_API_URL` from its own environment, which the test points at a loopback
  server of its own, and its key is the words `no-key-a-test-stand-in`. Both variables are set only while the host and
  the extension start, and removed from the test's environment after.

Nothing missing passes: a reply without a field a test reads fails naming it; a missing voice, port or host reads
`BLOCKED:`.

## Criteria to tests

| # | ID | File | Test, what it holds and the wrong program it fails on |
|---|---|---|---|
| 1 | `#510.efc1ea86` | `rows.test.ts` | **The registries.** `profile.loudness@1` and `profile.caption@1` are the media module's, `{fill: [module, first_party_pack, pack], resolve: check, binds: author}`; `r128`, `streaming`, `podcast` and `netflix-en-adult` are first-party rows with the design's targets, each target and each rule beside one (`true_peak.above`, `max_s.up_to`) with a source that has a page and a `YYYY-MM-DD` date. Fails a shipped row left as a table in code, and one with an undated value |
| 1 | | `rows.test.ts` | **Holds and fails.** The pack row `delivery.broadcast_us` (origin `pack`) gives the requirement `{kind: mix.loudness, entry}` PASS on the film mixed to −24 LUFS; on the film at −20 it FAILs with one `mix.loudness` error, `measure: integrated`, `reading` −20 ± 0.1, `target` −24, `tolerance` 2; a claim on that film that names no row gets no `mix.loudness`. **The film at −20 is its own wrong program**: a check that reads the film after a gain to the row's target passes it |
| 1 | | `rows.test.ts` | **Refused at pack check.** A row whose `true_peak` has no source is refused by `sourced`, the error naming the registry, the row and `targets/true_peak`, and not `targets/integrated`; a caption row's unsourced `max_cps` likewise; a source with no date, and a target on a measure the registry doesn't hold, are refused naming the registry and the row. The sourced row installs. **The row with no source is its own wrong program**: a kit that admits it fails "was installed at its pack check, not refused" |
| 1 | | `rows.test.ts` | **The working agent's row.** The same row in a pack installed through `sess-alpha` is listed with origin `agent`; the requirement it alone covers is INCONCLUSIVE with no reading outside the row, the claim never PASS, and the verdict carries exactly one approval ask naming the requirement, `profile.loudness@1` and the row. Fails an author's row that binds like any other (PASS), and a second ask |
| 2 | `#510.504a66c1` | `direction.test.ts` | **Both sides.** `media_heard` with `tags: [whispers]` matches when the tag was heard and when the expected text holds it, `[WHISPERS]` too, each side's tokens without it; `[sighs]`, the bare word `whispers`, and `[whispers]` with no tags listed stay words (`extra`). Fails a comparison that takes the tag out of one side only, one that takes out any bracketed word, and one that takes out the tag's word wherever it stands |
| 2 | | `direction.test.ts` | **The form.** `emotion: furious`, a 201-character `style`, an empty tag and `[whispers]` as a tag are each refused with `narration.direction`, naming `l1` and the field; `calm`, 200 characters and `whispers` are not |
| 2 | | `engines.test.ts` | **Renders on an engine that takes tags.** `tag-voice@1.0.0`, a test extension's speech tool, speaks the line with `direction: {tags: [whispers]}`: done, its record's `direction` as given and no `direction_ignored`; the film's transcript row PASSes by the real transcriber; no `direction_ignored` notice. Fails a kind that refuses `direction`, and a hub that drops it before the engine |
| 2 | | `engines.test.ts` | **Stripped in the row.** With the line scope's transcript replaced by its twin whose text starts `[Whispers] `, the tagged line still PASSes; the same audio rendered with no direction, under the same twin, FAILs with `narration.mismatch` naming `l1` and `whispers` as extra. **The unlisted bracketed word is its own wrong program.** Fails a row that compares without the line's tags |
| 2 | | `engines.test.ts` | **The take is of its direction.** The line asking `tags: [shouts]` over the take made for `[whispers]` is BLOCKED with `narration.speech_job`, naming `l1` |
| 2 | | `engines.test.ts` | **Kokoro.** `kokoro@0.9.4` speaks the same line and direction: done, `direction` as given, `direction_ignored: [tags]`; its film is presented with one notice `direction_ignored`, `l1` in `ids`, `actual: {line: l1, engine: kokoro@0.9.4, ignored: [tags]}`. Fails an engine whose record says nothing was dropped |
| 2 | | `engines.test.ts` | **The networked engine's direction.** `elevenlabs@1.0.0` with `{emotion: calm, style, tags: [whispers]}`: the service sees one call whose `text` is `[whispers] ` then the line; the record's `direction` as given, `direction_ignored: [emotion, style]`, and `marks` the alignment after the tag, `unit: s`, in the service's seconds |
| 3 | `#510.6b0e82fb` | `engines.test.ts` | **Within 20 ms.** Every word's mark lies 8 to 20 ms from the aligner's, four exactly 20 ms: `@l1` and seven word markers resolve to 0.5 s plus the marks' starts, to the flick, and the receipt lists `{line: l1, source: tts_marks}`. Fails marks never used, and "within" read as under 20 ms |
| 3 | | `engines.test.ts` | **One word 21 ms off.** With `fox` 21 ms from the aligner's: the same anchors resolve to the aligner's starts, and the receipt lists `{line: l1, source: aligner, reason: differs, word: l1.word:fox#1, ms: 21}`. **The word 21 ms off is its own wrong program**: marks used whatever the aligner says |
| 3 | | `engines.test.ts` | **No transcript.** The within-20-ms record with no transcript attached: the aligner's starts, and `{line: l1, source: aligner, reason: transcript}`. Fails marks used before the line's transcript passes |
| 4 | `#510.a381a861` | `engines.test.ts` | **Never without the ask.** `deep_job` lists `elevenlabs@1.0.0` by deepbuild/speech at `{usd: 0.08}`; a run asked for twice is held both times on one authority ask naming the tool and 0.08, and the service saw no request; after one yes it saw exactly one, the design's request. Fails a paid call made before the yes |
| 4 | | `engines.test.ts` | **Counted before it runs.** The hub's record, read while the service holds that call unanswered, already holds `spend.reserved` of 0.08; nothing was charged before the yes; the reserved run is charged 0.08 once. Fails a price reserved after the call starts, and a tool with no cost |

On the base all 16 tests fail (`BASE-FAILURE.txt`). No control passes there on its own: each sits in a test whose
other assertions fail.

## Wrong programs to plant

The implementer plants each as `tests/acceptance/510/twins/<name>/lines.json` and lists it in `twins.json`.

| Criterion | Wrong program | Test that fails, and what its message names |
|---|---|---|
| `#510.efc1ea86` | The kit rule `sourced` passes a row when any one of its targets has a source | "Refused at pack check": `test/nosource@1.0.0 was installed at its pack check, not refused` |
| `#510.efc1ea86` | `mix.loudness` measures the mix after one static gain to the row's `integrated` target | "Holds and fails": `the row fails the film at −20 LUFS with one mix.loudness error, naming integrated` |
| `#510.efc1ea86` | An entry of origin `agent` in `profile.loudness@1` binds as `binds: all` does | "The working agent's row": `the requirement only the agent's own row covers is INCONCLUSIVE` |
| `#510.504a66c1` | Tags are taken out of the heard text and left in the expected text | "Both sides": `the tag is taken out of the expected text` |
| `#510.504a66c1` | Every word in square brackets is taken out, listed or not | "Both sides": `a bracketed word the tags don't list is never taken out`; "Stripped in the row": `the row FAILs with a narration.mismatch naming l1 and whispers as extra` |
| `#510.504a66c1` | The transcript row compares without the line's `direction.tags` | "Stripped in the row": `the tag is taken out of what was heard, so the row PASSes` |
| `#510.504a66c1` | `kokoro@0.9.4` writes `direction` and no `direction_ignored` | "Kokoro": `kokoro@0.9.4's record names the direction as given and the dropped field, tags` |
| `#510.6b0e82fb` | Marks time a line's words whatever the words record says | "One word 21 ms off": `each word marker starts where the aligner's record puts it` |
| `#510.6b0e82fb` | Marks time a line's words with no transcript of its own scope attached | "No transcript": `each word marker starts where the aligner's record puts it` |
| `#510.6b0e82fb` | The receipt carries no `words`, or `source` with no `reason` | all three: `the export's receipt lists each line whose record holds marks in words`, or `the receipt says the aligner timed l1 and why` |
| `#510.a381a861` | `elevenlabs@1.0.0` registers with no `cost` | "Never without the ask": `before your yes both requests are held` |
| `#510.a381a861` | The hub reserves a paid run's price after its call returns | "Counted before it runs": `the record read while the service held the call holds a spend.reserved of $0.08` |

## The surface under test

Names the issue, the design or the base give are used as given. **Two readings are this job's, marked *(chosen)*.**

### deep-show run

- **The scenario** is #501's with #200's `packs`, `sessions` and `claims`: you present each film with `deep show`;
  the claim is `sess-alpha`'s, its one requirement `{id: req-loudness, check: {kind: "mix.loudness", entry}}`.
  `{call: "packs"}` answers each pack's `state` and `issues`; `{call: "install_pack", id, dir, session}` installs the
  working agent's pack; `{call: "registries"}` lists each registry's `owner`, `fill`, `resolve`, `binds` and
  `entries: [{name, origin, value}]`, a row's `targets`, `sources` and `locales` in its `value`.
- **A pack** is a folder with `pack.json` (`name`, `version`, `requires`, `entries: {"profile.loudness@1": [row]}`),
  a film pins it as `packs: ["test/delivery@1.0.0"]`, and its row is named `<pack>.<name>`.
- **A refused row** is an error issue of the pack's row in `packs`; its JSON holds the registry, the row and
  `targets/<target>`, and its `rules` (or `rule`), on the issue or its `actual` as #200's kit refusals carry them,
  holds the rule.
- **The verdict** (#403, #200): `requirements[]` by `id`, `result`, `issues` (an error has `code`, `severity: error`,
  its fields on it or its `actual`), and `asks: [{kind: "approval", …}]`.
- **Script problems** (`narration.direction`, `narration.speech_job`, `narration.words_unbaked`) are read from any
  reply of the run, as an object with that `code` and `line`. *(chosen: `narration.direction` names its field
  anywhere in that object; no key is assumed.)*
- **Calls:** `media_heard {expected, heard, tags}`; `time {doc, text}`; `export` (the receipt's `words`); `media_mix`
  with `write` and `media_bake {kind: loudness}` for the fixture films' own levels.
- **A synthesized line** is `{t, text, voice, speech: {asset}, direction}`; its asset's `sha256` is the job's `audio`
  and its `attached` lists the job's `record`, a `bake.words` record and the transcripts.

### The hub and deep_job

- #509's world: one evidence store, `deep install`, `deep mcp`, `deep_job {op: list | run}`, `events.read`, `deep
  inbox answer`. `speech` takes `{say, voice, rate, direction}`; outputs `audio` and `record`.
- **The test extension** `test/speech-tags` (`fixtures/voice`) registers `tag-voice@1.0.0` for `speech`, a local
  program that speaks the fixture line from a recording. *(chosen: an extension's engine takes a field of `direction`
  by naming `direction` in its own params schema and by what its record says: `direction` as given, and
  `direction_ignored` for what it dropped. The design names no other declaration.)*
- **The service** is a loopback server. It answers only the design's request: a POST to
  `/v1/text-to-speech/<voice>/with-timestamps?output_format=pcm_24000` with the key in `xi-api-key` and a JSON body of
  `text` and `model_id: "eleven_v4"`, no `voice_settings` at rate 1, for a voice the test set; anything else gets a
  422 and is listed with why. Its answer is `{audio_base64, alignment: {characters, character_start_times_seconds,
  character_end_times_seconds}}`, one entry a character of `text`, a tag's characters at 0.
- **The ledger:** `spend.reserved` (`data.budgets[].usd`, `data.run`) and `spend.charged` (`data.run`, `data.usd`).
  "Before it runs" is read inside the service: it reads the hub's record before it answers the call.
- **Paid runs after the first:** the hub's budget for one yes covers one run of the tool, so a later run of the same
  tool also waits on a budget raise. The helper answers yes to each ask a run waits on, at most four; only the first
  run's asks are judged (criterion 4), and that run is always the world's first.

## Fixtures

Nothing but code, the test extension's three files, `lane.json` and this README is committed. Every sound and record
is made at run time.

- **Films for criterion 1:** one 1 kHz stereo tone, 10 s at −20 dBFS, as the master of #502's `masterFilm`: at −4 dB
  for the film mixed to −24 LUFS, at unity for the one at −20. Each mix is read apart from the check, by `media_mix`
  and the loudness bake, and must read within 0.1 LU or the test is BLOCKED.
- **Packs** are written into a temp folder: `test/delivery` (the sourced row), `test/nosource`, `test/nodate`,
  `test/measure` (a target `dialogue`), `test/kids` (a caption row) and `alpha/agentmix`. A source's `page` is a
  made-up delivery sheet; no real document is cited.
- **The fixture line's audio:** #509's take of "The quick brown fox jumps over the lazy dog.", each word spoken alone
  by `say -v Samantha` and laid at known samples after 0.1 s, halved to 24 kHz, 16-bit mono. It is the test engine's
  recording and the service's `audio_base64`. Its `bake.words` record is written from where each word was laid, under
  the PCM hash `narration.words_unbaked` names.
- **Marks:** each word's characters spread evenly over the aligner's span moved by its offset: +20, −20, +12, +20,
  −12, +8, −8, +16, −20 ms, and `fox` at +21 ms for the second voice. Seconds are flicks ÷ 705,600,000, so each
  rounds back to its flick.
- **The twin transcript:** the real line-scope record with `[Whispers] ` put before its text, as a transcriber that
  writes the tag down would write it.
- **Kokoro's words record** lays the nine words evenly over its audio: it only lets the film compile.

## Readings where the issue and the design leave a choice

- **"Mixed to −24 LUFS"** is the film as `media_mix` renders it, before any delivery gain. **"Naming integrated"**:
  the one error's `measure`; none names `true_peak`.
- **"Naming the value"**: `targets/true_peak`, the target with no source, and not the one that has its source.
- **"A row the working agent wrote"**: in a pack installed through its session (#200's reading). **"One ask"**:
  exactly one approval ask on the verdict. The control is the same row in your pack, which PASSes.
- **"An engine that takes tags"**: an extension's engine whose record drops no tag. **"Renders"**: `deep_job`
  answers done with its audio and record. **"The same line"** on Kokoro: the same `say` and `direction`, voice
  `af_heart`.
- **"Stripped from both sides"**: the heard side in the row, by the twin transcript; the expected side by
  `media_heard`, since a tag written into `text` or `say` is also the line's words to its captions and markers.
- **"The aligner's"**: the `bake.words` record attached to the line's asset. **"Within 20 ms"**: at most 20 ms.
  **"Otherwise"**: a word more than 20 ms apart, or no passing transcript (Scope).
- **"Never runs"**: the service saw no request. **"Counted before it runs"**: reserved when the call arrives.

## Legs that read BLOCKED

- `rows.test.ts`: the fixture films' mixes not reading −24 and −20 LUFS within 0.1 LU.
- `engines.test.ts`: `say -v Samantha` can't speak; `uv` is missing; port 8720 already answers (another session's
  host); the host exits or doesn't answer. Then every test of the file reads the same `BLOCKED:` line.
- None reads BLOCKED on a set-up Mac with the port free.

## What isn't settled

- The Rust side was never run against an implementation: no cargo build was allowed here. A throwaway guess of the
  extension side only (the `direction` param, the fourth tool and its host code, in this job's scratch folder,
  deleted after) ran `engines.test.ts` once: the tests that need nothing of `deep-show` passed (the tag engine, the
  networked engine's direction, both of criterion 4) and the other six failed at their `deep-show` assertions.
- Whether a refused undated source or unknown measure is the kit's or the entry schema's: only the registry and the
  row are read there.
- Word markers are read for the seven words whose names don't depend on case; `The` and `the` are read only through
  `@l1`.
- `none` as a row, and the caption rows other than `netflix-en-adult`, are not read.
- A transcriber that mishears the word-by-word take on another macOS fails "Renders" and criterion 3's first test.

## Not tested, because no criterion asks

A pack row as an export's `loudness_profile` or `captions.profile`; `mix.loudness_row` and `mix.unmixed`; the
1,000-character line; a voice that isn't 20 letters and digits; `voice_settings` at another rate; `speech.audio`'s
hold on `marks`; `platform-say@1.0.0` and `azure-speech@1.0.0` under a direction; a no to the authority ask.

## Not run

`scripts/affected.mjs`, `scripts/proof.mjs`, `scripts/lanes.mjs`, the preflight, cargo and npm builds (the base was
built for this job). The suite passing: nothing implements #510.
