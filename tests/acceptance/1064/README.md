# Acceptance tests for #1064: sound and music generation jobs

Written first, blind, by a job that saw only the issue, its design sections and the base commit (`850a2d2bf1`); no
implementation exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1064: Scope, the four criteria, Proof, Depends on. The owner's contract for the surface (the brief): the
  plug-in `deepbuild/soundgen` at `packages/jobs/soundgen`, the kinds `sound` and `music`, their params, outputs and
  output checks (`gen.record`, `sound.variants`, `music.grid`), the failed reply, candidates and the `job.pick` taste
  ask, playing a result through a `sounds` entry, and the plants.
- `node scripts/design-section.mjs --issue 1064`: Blocks for extensions that do real work (and its runner, sends, work
  and channels), Score and foley, Spawn and analysis bake, Generation job, Foley `foley.render@1`, Spawn: variants,
  Loudness and caption profiles. `AGENTS.md`.
- At the base, for surfaces and conventions only: the suites `1922` (hub world, deep_job over deep mcp, process counts,
  `job.rule`), `155` (deep-show, `media_mix`, voices, foley's plug-in, pack and plan), `293` (a logic item driving a
  Spawn, its seek, the `wat` assembler), `935` (`media_gen`, `sounds` entries, `fixtures/synth.ts`), `1819` (the model
  host and `bake.beats` on the pinned beat tracker), `125/jobs` and `325` (asks and `deep inbox answer`);
  `packages/extension-host/src/job-kinds.ts` and `jobs.ts` (what `deep.registerJobTool` takes, a local tool's stdin and
  stdout), `packages/jobs/foley` (a local tool's plug-in).

## Criteria and files

Each test's title starts with `AC<n> #1064.<id>` (`scripts/proof-change.mjs`'s `criterionId`).

| AC | ID | File | Tests | Twin |
|---|---|---|---|---|
| AC1 | `#1064.8bfca6e1` | `play.test.ts` | 72 `coin` occurrences of a logic item, their `level` field 1, 1, 1, 2, 2, 2, 3, 3, 3, …, play the `sound` job's takes through a Spawn on `{generator: {job: "coin", output: "variant"}}`: each voice plays `l<level>r<rr>` at the level its field names, no take repeats the level's previous one, all four sound, no fixed cycle; the same spawn over `foley.metal.hit`'s variants picks the same output for every occurrence; the mix seeked back and seeked from nothing into a coin hashes as the straight play does | deep-show `planted: generated_takes_one_level`, failing naming an occurrence that plays `l1r<k>` at level 1, not 2 or 3 |
| AC2 | `#1064.0ebfe6aa` | `prompt.test.ts` | `stub-drift@1.0.0`, whose record's prompt is `"a shiny coin pickup"` for the job's `"a coin pickup"`, answers `failed`, `check: gen.record`, its reason holding both prompts as `JSON.stringify` writes them; none of its outputs is in the evidence store; its rerun is no cache hit. The paid `stub-paid@1.0.0` ($0.02) under your standing rule: a done miss in one process, then a done hit with the same key, the same outputs and no process or ask | hub `gen-keeps-changed-prompt` (answered done); hub `gen-downloads-again` (the rerun starts a process) |
| AC3 | `#1064.81b00290` | `pick.test.ts` | `candidates: 4`: held on one taste ask from `job.pick` with options `c1` … `c4`, each candidate's outputs the stub's and its `sha256` the SHA-256 of their canonical JSON; asked again: held on the same ask, no process, no new ask; your answer `c2`, then the same request: done, `cache: hit`, the outputs `c2`'s, `receipt.pick` `{candidate: "c2", sha256}`, no process, no ask; the prompt `"a softer coin pickup"`: held on one new ask, its tool run | hub `gen-asks-per-candidate`, failing naming the second ask |
| AC4 | `#1064.d25095b8` | `grid.test.ts` | `intensity: [low, high]` on `stub-music@1.0.0`: `music` holds `low` and `high`, each naming its own bed, 100 BPM, 4/4, bus `music`, a loop region on bar lines (115,200 samples a bar) of at least one bar inside its bed, both regions equal, both beds equally long; each level's entry with its bed's `bake.beats` record passes `media_gen` | `stub-long@1.0.0`, whose high bed and region are 17 bars to the low's 16: `failed`, `check: music.grid`, the reason naming `high` |

`twins.json` lists the plants by criterion ID. AC4's twin is a result, not a program, so it has no plant to list.

## Fixtures

All built in code at run time, deterministic, nothing committed:

- The coin's takes: `935/fixtures/synth.ts`'s `takes()` (3 levels at −28, −22 and −16 LUFS × 4 round robins) as
  32-bit float WAVE files. Candidate `c<i>` of AC3 appends `i − 1` zero samples to every take and has its own record
  seed, so the four candidates differ by hash.
- The beds: `low` is `bed(100, 8)` played twice and `high` is `bed(100, 16)`, both 1,843,200 samples (16 bars at
  100 BPM); AC4's twin's high bed is `bed(100, 17)`.
- The logic program: written in this suite as WebAssembly text and assembled by `293`'s `wat` crate: from step 6, every
  6th step (0.1 s) emits one `coin` row `{a: n + 1, b: 0, level: ⌊n ÷ 3⌋ mod 3 + 1}`, 72 rows.

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1064 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Cargo builds (`deep-show`, the `wat` crate) use rustup's 1.99.1 toolchain with `CARGO_INCREMENTAL=0
CARGO_PROFILE_DEV_DEBUG=0` and the tree's own `CARGO_TARGET_DIR`. Proof files go to `$TMPDIR/deep-1064-proof/`.

## Surfaces invented beyond the brief

- **The stub plug-in** `acceptance/soundstub` 1.0.0, written to a temp folder and installed with `deep install`: one
  `deep.registerJobTool` per tool, each `{tool, params: {type: "object"}, run: {dir: "tools/<name>-<version>", entry:
  "run.mjs"}}`, with `cost: {usd}` for the paid one; no qualification field of its own. Its tools are `stub-sound`,
  `stub-paid` ($0.02), `stub-drift` on `sound` and `stub-music`, `stub-long` on `music`, all `@1.0.0`.
- **The stub's program** reads `params.prompt` and `params.candidates` (absent means 1) and answers from
  `answers.json`, `{prompt → [candidate {output name → sha256}]}`, with the bytes in `files/<sha256>`; the empty prompt
  answers `{record: "{}"}`, the kinds' qualification. A prompt it doesn't know exits 2.
- **Params sent:** `sound` `{prompt, duration: 0.3}` (plus `candidates: 4` in AC3); `music` `{prompt: "a hub level
  loop", duration: 38.4, tempo: 100, meter: "4/4", intensity: ["low", "high"]}`.
- **The record:** `{made_by: {model: "stub-model-1", prompt, seed, cost: {usd}, synthetic: true}}`, as JSON text.
- **In the evidence store** means a file at `~/.deepbuild/evidence/<2 hex>/<62 hex>` of the world's home; outputs are
  read from there, and the logic program is put there for deep-show.
- **The standing rule** for the paid stub is `job.rule {tool, usd: 0.05}` on the cli role, as `1922` sets one.
- **The ask:** an `ask.created` event whose data's `kind` is `taste`, whose event text names `job.pick`, and whose
  `options` ids are `c1` … `c4` in order; answered with `deep inbox answer <ask> c2`.
- **`reason`** is read as a string or a list of strings.
- **"Exactly as a foley variant does"** is read as: the same spawn (same seed, ID, variant expression and round robin)
  over a foley job's variants picks the same `l<level>r<rr>` for every occurrence (the design's picks are
  hash(seed, spawn ID, occurrence index), whatever the source).
- **A voice** is `155`'s reading of `media_mix`'s voices: `occurrence` is the coin's index in the list, `start` its
  flick, `job` the `sounds` ID and `output` the take; the `level` and `take` fields are not read.
- **"A seek equals play by hash":** the segment from 500 samples into coin 37 to the end, asked after the straight play
  in the same call and alone in another call, hashes (`media_mix`'s segment `sha256`) as the straight play's samples
  from there do.
- **AC4's audio.gen** runs in a second hub world (`1819`'s, with the model host) holding the same beds by hash, since
  `bake.beats` needs that host; the entries are the job's `music` values with `beats` added.
- **"Naming the level"** is the word `high` in the refusal's reason.
