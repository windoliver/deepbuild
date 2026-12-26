# #6004: `story@1`, talk, barks, objectives and its three checks

Written blind from the issue, the design sections it links and base commit `708434bda8`, before any implementation existed.

## What was read

Issue #6004 and the design sections it names, printed by `node scripts/design-section.mjs --issue 6004`. On the base commit: the `behave` pack's own suite (`1805/`, `1805-redraft-a/`), the grid-form crawler (`555/`), the replica's plays (`184/`), pack layouts (`416/layouts/`), the speech host and its suites (`509/`, `509-redraft-4688/`), claims on documents (`1938/`, `526/evaluation/`), and the code of `deep-logic`'s `judge`, `behave.reach`, bots and point entries. No other branch, worktree, pull request or plan was opened.

## What the base already does

- `deep-logic` lists first-party packs, links a program to a library, bakes, restores from checkpoints, plans a web run and judges `behave.reach`. It has no pack named `story`.
- `deep-drive` plays one run of a piece with an explorer bot on the grid form and answers its entries.
- `deep-show run` validates a file against a listed layout, installs a pack and refuses one whose validator accepts its twin, and answers a claim's `verdict`. It has no `story.graph@1` and no `story.voices`.
- The speech host speaks with `platform-say@1.0.0` and transcribes with `whisper-cpp@1.9.5`.

So, by reading, every test here fails on the base for want of the pack, its layout or its checks. That has not been seen: no grant came for a base run (40 minutes for a build grant), so there is no `BASE-FAILURE.txt`, and the two driver programs in `programs.ts` have been type-checked but never assembled.

## Criteria and tests

| Criterion | File | What proves it | Its planted twin |
|---|---|---|---|
| 1 `#6004.0dfb00a1` | `ac1-talk.test.ts` | the listings at the steps two choice nodes are entered, `trust`, objective 3 and the journal around the step "promise" is taken | `story_reads_at_start`: the same listing comparison names node 3 and step 30 |
| 1 | `ac1-hosts.test.ts` | every step and full-state hash, straight and restored from each of 10 checkpoints: macOS arm64 with headless Chrome in one test, Linux x86_64 in another | |
| 2 `#6004.16191870` | `ac2-barks.test.ts` | each line's start step and the drop count at 60 and 120 Hz; 8 situations posted one step later, and under another seed | `story_cuts_line` names speaker 0 and step 60; `story_picks_by_step` names the situations whose line moved |
| 3 `#6004.9bf5680f` | `ac3-cooldown.test.ts` | 20 seeded runs of 60 s at 60 and 120 Hz, a situation posted every half second | `story_keeps_no_last` names the speaker and the step |
| 4 `#6004.ead2e6d6` | `ac4-layout.test.ts` | the three faults' `offset` and `field`, and the same graph without them admitted | the story's own validator and three twins install as a pack; a validator that accepts them all is refused with its pack, naming a twin |
| 5 `#6004.d6c86cbb` | `ac5-reach.test.ts` | 20 explorer runs played by the replica and baked again from their entries enter all 40 nodes and 3 endings, and `story.reach` passes | the smith never sets `bell`: `story.reach` names node 10 and ending 2 |
| 6 `#6004.1452ed3f` | `ac6-objective.test.ts` | the village passes `story.on` | the letter's objective opens nothing: `story.on` names the run, step and objective of exactly the replica's runs that hand the letter over |
| 7 `#6004.5c3d0387` | `ac7-voices.test.ts` | two lines spoken and transcribed by the real speech host at test time pass `story.voices` | a take in the other speaker's voice names the node and both voices; a take 300 ms short, its records made again, names the node and both lengths |

`graph.ts` writes `story.graph@1`, `fixtures.ts` holds the small graphs, `village.ts` the village, `programs.ts` the two driver programs, `helpers.ts` the pack and the runs' arrays, `playtest.ts` the explorer runs and `speech.ts` the speech host.

A missing Linux container, browser or speech host fails its test as `BLOCKED:`. `ac5` and `ac6` need macOS, where the replica runs. `ac7` needs the voices Samantha and Daniel and starts its own speech host on a free port.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/6004 --no-file-parallelism --testTimeout=600000
```

It builds `deep-logic`, `deep-show` and `deep-drive`, so it runs under a build grant, alone (`lane.json`).

## The surface

The issue names the pack, the interface, the library, the layouts, the exports, the fields and the checks. This section fixes what it leaves open. All numbers are little-endian. "Nothing changes" means the state's bytes stay as they were.

### The pack

`first_party` lists `story`, version `1.0.0`, origin `first_party`, in the shape every first-party pack's entry has:

| Key | Value |
|---|---|
| `interfaces["story.lib@1"]` | `{exports, layout: "story.state@1", planted, plants, …}`, so a program links `lib:story.lib@1.<export>` as it links `bt@1`'s |
| `libs["story.ref@1.0.0"]` | the reference library, `implements: ["story.lib@1"]` |
| `libs["<plant>@1.0.0"]`, and `plants.<plant>` in the interface | the four planted libraries below, each linked as `lib:<plant>.<export>` |
| `layouts["story.graph@1"]` | `{validator, max_bytes: 4142720, twins: [asset ID], doc}`, with the validator's and the twins' bytes in the reply's assets |

`story.graph@1` is also a first-party data layout, so `deep-show run`'s `{"call": "validate", "layout": "story.graph@1", "path"}` answers for it with `offset` and `field`. `deep_kinds` lists `story.lib@1` under `lib.interface@1`, `story.graph@1` under `data.layout@1`, and `story.reach`, `story.on` and `story.voices` under `check.kind.doc@1`.

### The exports

Every parameter and result is `i32`. `s` is the state's address and `g` the graph's, both multiples of 8 in the program's memory. Each export returns `0` when it acted and `-1` when it refused, and then nothing changes. `situation` alone returns more.

| Export | What it does |
|---|---|
| `story_init(s, g, rate) → i32` | Fills the state from the graph: `values` at their `start`, no objective opened, no talk, nothing said. Keeps the 8 seed bytes at `s + 8`. Refuses a graph without `STG1` version 1, or `rate < 1` |
| `talk(s, node) → i32` | Opens a talk at `node` and enters it. Refuses a node not in `starts`, a talk already open, or an ended story |
| `choose(s, i) → i32` | Takes the `i`-th **listed** choice: applies its `then`, then enters its `to` in the same step, or closes the talk at `end`. Refuses an `i` that isn't listed |
| `advance(s) → i32` | Enters the node's `next`, or closes the talk when it has none. Refuses with no talk open, while a choice is listed, or at an ending |
| `situation(s, kind, speaker) → i32` | Posts a situation. Returns the bark row picked, or `-1` when none matches |
| `set(s, value, v) → i32` | Sets a story value, held to its `min` and `max`. Refuses an index past the graph's values |
| `step(s, k) → i32` | Moves the story to step `k`. A program calls it once a step, before any other export of that step |

**The run's seed.** The program writes it as an `i64` at `s + 8` before `story_init`. The program's own `init(seed)` receives it. No export takes a seed.

**Seconds** count in steps as `round(seconds × rate)`, ties away from zero.

**Entering a node** does these in order, all in the step it is entered:

1. `node`, `speaker` and `line` take the node's own, and `entered[node]` becomes 1.
2. The node's own `then` effects apply, in their order.
3. Its choices' conditions are read, after those effects, and the choices that hold are listed in the graph's order. The list stays as it is until another node is entered or the talk closes, whatever the values do.
4. Its line starts, or waits as below.
5. An `ending` sets `ended` and `endings_entered[ending]`. `node` stays on it, and later `talk`, `choose`, `advance` and `situation` calls are refused.

A choice's `then` applies before its `to` is entered, so that node's conditions see it. Closing a talk sets `node`, `speaker` and `line` to −1 and lists no choice.

**Lines.** A line started at step `k` holds its speaker until step `k + round(length × rate)`: at that step the speaker is free and may start another. A talk's line starts at once when its speaker is free. Otherwise it waits with no limit, ahead of every bark, and is never said if the talk leaves its node first. `choose` and `advance` may be called while a line is said, and never cut it.

**Barks.** `situation` numbers each accepted call from 0 in call order (`posted`), a call that finds no row included. The rows with this `situation` and `speaker` that aren't in cooldown or already waiting are its candidates. The highest `priority` wins, and the lowest row index breaks a tie. The line is picked in that call: the row's lines without the one it said last (all of them for a row of one line), at index `hash(seed, number) mod count`. The hash is the library's own, of those two numbers alone. The line starts in that call when the speaker is free and nothing waits for them, otherwise it waits.

`step(s, k)` does these in order:

1. Lines whose end step is `≤ k` end: `saying` becomes −1.
2. For each free speaker the waiting talk line starts, otherwise the waiting bark with the highest `priority`, the earlier posted first.
3. Barks posted at step `p` still waiting at `k ≥ p + round(wait × rate)` are dropped, and `dropped` rises by one for each. A bark whose speaker is free at exactly that step starts.

A row's cooldown runs from the step its line starts: it is a candidate again from `start + round(cooldown × rate)`. A bark line's node gets `entered[node] = 1` when the line starts. Its `next`, `choices` and `then` aren't read. At most 64 barks wait, and one more is dropped and counted in its call.

**Effects.** `set` and `add` are held to the value's `min` and `max`. `open` opens an objective never opened, and does nothing otherwise. `done` on an objective that isn't done sets it done, then opens each of its `opens`. `failed` sets it failed.

### `story.graph@1`

A 64-byte header, then the sections in this order with no gap but the two paddings named. A copy key is an `i32`: the row's key in the item's copy table. An unused slot and every reserved field is zero bytes.

| Header offset | Type | Field |
|---|---|---|
| 0 | 4 bytes | `STG1` |
| 4 | u32 | version, 1 |
| 8 | u32 | speakers `S` ≤ 64 |
| 12 | u32 | values `V` ≤ 256 |
| 16 | u32 | starts `T` ≤ 256 |
| 20 | u32 | nodes `N` ≤ 4,096 |
| 24 | u32 | barks `B` ≤ 1,024 |
| 28 | u32 | objectives `O` ≤ 256 |
| 32 | u32 | endings `E` ≤ 16 |
| 36–63 | | reserved |

| Section | Starts at | A row |
|---|---|---|
| speakers | 64 | 8 B: `i32 name` at 0, `i32 voice` at 4, an index into the item's `story.voices` or −1 |
| values | 64 + 8 S | 16 B: `i32 min` at 0, `i32 max` at 4, `i32 start` at 8, reserved at 12 |
| starts | values + 16 V | 4 B: `i32 node`, the section padded to a multiple of 8 |
| nodes | starts + 8 ⌈T / 2⌉ | 984 B, below |
| barks | nodes + 984 N | 96 B, below |
| objectives | barks + 96 B | 32 B, below |
| endings | objectives + 32 O | 4 B: `i32` copy key, the section padded to a multiple of 8 |

The file ends there: `endings + 8 ⌈E / 2⌉` bytes, at most 4,142,720.

| Node offset | Type | Field |
|---|---|---|
| 0 | i32 | `speaker` |
| 4 | i32 | `line`, a copy key |
| 8 | i32 | `take`, an index into the item's `story.takes`, or −1 |
| 12 | i32 | `next`, a node or −1 |
| 16 | f64 | `length`, seconds |
| 24 | i32 | `ending`, or −1 |
| 28 | u32 | choices ≤ 8 |
| 32 | u32 | `then` effects ≤ 4 |
| 36 | u32 | reserved |
| 40 | 4 × 12 B | `then` |
| 88 | 8 × 112 B | `choices` |

| Choice offset | Type | Field |
|---|---|---|
| 0 | i32 | `text`, a copy key |
| 4 | i32 | `to`, a node, or −1 for `end` |
| 8 | u32 | `when` conditions ≤ 4 |
| 12 | u32 | `then` effects ≤ 4 |
| 16 | 4 × 12 B | `when`: `i32 value`, `u32 cmp` (0 `eq`, 1 `ne`, 2 `lt`, 3 `le`, 4 `gt`, 5 `ge`), `i32 to` |
| 64 | 4 × 12 B | `then` |

An effect is 12 B: `u32 op` (0 `set`, 1 `add`, 2 objective), `i32` value or objective index, then `i32 by`, or for an objective its new state: 1 `open`, 2 `done`, 3 `failed`.

| Bark offset | Type | Field |
|---|---|---|
| 0 | u32 | `situation` |
| 4 | u32 | `speaker` |
| 8 | u32 | `priority`, 0 to 255 |
| 12 | u32 | lines ≤ 16 |
| 16 | f64 | `cooldown`, seconds |
| 24 | f64 | `wait`, seconds: an encoder writes 1 where the row gives none |
| 32 | 16 × i32 | `lines`, nodes |

| Objective offset | Type | Field |
|---|---|---|
| 0 | u32 | `source`'s kind: 0 none (refused), 1 speaker, 2 node, 3 item |
| 4 | i32 | the speaker's or node's index, or for an item its index in the item's `story.items` |
| 8 | i32 | `hint`, a copy key |
| 12 | u32 | opens ≤ 4 |
| 16 | 4 × i32 | `opens`, objectives |

The validator's three refusals the criteria name, each `code: "layout_refused"`:

| Fault | `offset` | `field` |
|---|---|---|
| objective `i` with source kind 0 | objectives + 32 i | `objectives[i].source` |
| node `n` that isn't in `starts`, a bark's `lines`, a `next` or a choice's `to` | nodes + 984 n | `nodes[n]` |
| choice `c` of node `n` whose `to` is `N` or more | nodes + 984 n + 88 + 112 c + 4 | `nodes[n].choices[c].to` |

### `story.state@1`

The library may use up to 65,536 bytes from `s`. The first 7,776 are fixed:

| Offset | Type | Field |
|---|---|---|
| 0 | 4 bytes | `STS1`, written by `story_init` |
| 4 | i32 | rate |
| 8 | i64 | the run's seed, written by the program before `story_init` |
| 16 | i32 | the step last given to `step`, 0 before |
| 20 | i32 | `node`, −1 with no talk |
| 24 | i32 | `speaker`, −1 with no talk |
| 28 | i32 | `line`, the node's copy key, −1 with no talk |
| 32 | i32 | how many choices are listed |
| 36 | 8 × i32 | `choices`: the listed choices' `text` keys, then −1 |
| 68 | i32 | `ended`: the ending entered, −1 before |
| 72 | i32 | `dropped` |
| 76 | i32 | `posted`, the situations numbered so far |
| 80 | 64 × i32 | `saying`: the copy key of the line each speaker is saying, −1 when free |
| 336 | 64 × i32 | `said`: the end step of the line each speaker last started, −1 before any |
| 592 | 256 × i32 | `values` |
| 1616 | 256 × i32 | `objectives`: 0 never opened, 1 open, 2 done, 3 failed |
| 2640 | 256 × i32 | `journal`: the open objectives by the step they opened, then the done ones in the same order, then −1. Objectives opened in one step keep the order they opened in. A failed one isn't listed |
| 3664 | 4,096 × u8 | `entered`, 1 for each node entered or barked |
| 7760 | 16 × u8 | `endings_entered` |

### The planted libraries

Each is `story.ref` with one fault, and exports the same seven functions.

| Plant | Fault |
|---|---|
| `story_reads_at_start` | reads the conditions of every node's choices when `talk` opens the talk, and lists by those readings at each node entered later |
| `story_cuts_line` | starts a new line, a bark's too, at once over its speaker's unfinished one |
| `story_picks_by_step` | picks a bark's line by `hash(seed, the step last given to step)` in place of the situation's number |
| `story_keeps_no_last` | leaves the row's last line among those it picks from |

### What a piece declares

A logic item names its stories in `params.story`, as `params.behave` names its trees:

```json
{"graphs": [{"asset": 0, "state": 8388608}],
 "copy": "lines",
 "voices": [{"engine": "platform-say@1.0.0", "voice": "Samantha"}],
 "takes": ["<asset ID>"],
 "items": ["<item ID>"]}
```

`asset` is an index into the item's own `assets`, and `state` the address of that graph's `story.state@1`. `copy` names the table that copy keys read, `data.copy[<locale>][<table>]["<key>"]`. `takes` holds keys of the document's `assets`. A key that a check doesn't need may be missing.

### `story.reach` and `story.on`

Both are rules of `deep-logic`'s existing `judge` call, answered per item as `behave.reach` is:

```json
{"call": "judge", "piece": {}, "steps": 1800, "track": [],
 "rules": {"story.reach": {"runs": 20, "seed": 7, "play": {}, "bot": {"explorer": {"every": 1}}},
           "story.on": {"runs": 20, "seed": 7, "play": {}, "bot": {"explorer": {"every": 1}}}}}
```

- `play` is the piece's `game.play@1` interface and `bot` a playtest's bot, both spelled as the replica's `play` call takes them. Without them each run plays `track`.
- Run `i` is the playtest's run `i`: its seed is the playtest's own for `(seed, i)`, the first 8 bytes of SHA-256 of `seed` as u64 LE then `i` as u32 LE, read big-endian and shifted right by 11. It seeds both the bot and the piece, so the replica's `play` with that `seed` and `"piece_seed": "run"` gives the same entries.
- A run lasts `steps` steps.

`items.<id>.rules["story.reach"]` is `{"verdict": "PASS" | "FAIL", "runs", "fails": […]}`. `fails` has one `{"graph", "node"}` for each node, and one `{"graph", "ending"}` for each ending, that no run entered, in index order.

`items.<id>.rules["story.on"]` has the same shape. `fails` has at most one `{"graph", "run", "step", "objective"}` a run: the first step at whose end no objective is open and the story hasn't ended, and the objective whose closing left none open, or −1 when none was ever opened.

### `story.voices`

It is a claim's requirement, asked of `deep-show run` through the existing `verdict` call as other document checks are:

```json
{"id": "req:…", "check": {"kind": "story.voices", "item": "<the logic item's ID>"}}
```

What reaches it, all by existing shapes:

- **The take:** the document's `assets` entry that `story.takes[<node's take>]` names, `{sha256, license, attached: [record sha256, …]}`. Its bytes, and each record's JSON bytes, are in the scenario's evidence store under their SHA-256.
- **The speech record:** the attached record with `kind: "speech"`, as the speech host's `say` tools write it: `{kind, engine, voice, rate, say, sample_rate, samples, audio_sha256}`.
- **The transcript:** the attached record with `kind: "narration.transcript"` whose `pcm_sha256` is the take's own decoded PCM (interleaved f32 LE), as `whisper-cpp@1.9.5` writes it. It is compared as `narration.transcript@1` compares a line in its own scope. There is no mix scope.
- **The line:** `data.copy[<the document's locale>][<story.copy>]["<node's line>"]`.

A voiced node is one whose `take` isn't −1. The row's `result` is `PASS` when every voiced node holds. It is `FAIL` with one issue a fault, each `{"code": "story.voices", "severity": "error", "actual": {…}}`:

| Fault | `actual` |
|---|---|
| the record's engine or voice isn't the speaker's | `{"graph", "node", "voice": <the speaker's voice>, "made": <the record's voice>}` |
| the record's `say` isn't the line | `{"graph", "node", "line", "say"}` |
| the transcript doesn't match | `{"graph", "node", "expected", "heard"}` |
| the take isn't as long as the line says, within one step of the item's `step_rate` | `{"graph", "node", "length": <the node's seconds>, "lasts": <the take's seconds>}` |

A missing take, speech record or transcript is `BLOCKED`, never `PASS`, and names the node.

### Changes to this section

Corrected after it was first saved, while the tests were written:

- The interface's key is `interfaces["story.lib@1"]`, as `bt@1`'s is, not `interfaces["story.lib"]`, and `implements` is a list.
- The planted libraries' row says how each is linked: `lib:<plant>.<export>`.
- `story.reach` and `story.on`: the replica's `play` is given `"piece_seed": "run"`.
