# Acceptance test for #2099: logic saves hold world pages, mirrors, service answers, linear writes and a search

Written blind, from issue #2099 (its Scope, its one acceptance criterion and its Proof line), the design sections it
links and the base commit `85163f49e1` ("Merge pull request #5800 …"), by a job that never saw an implementation; no
other branch, worktree or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

The issue's Proof line says #534's blind job already wrote this criterion, as `tests/acceptance/534/ac06-fixture-state.test.ts`
under `#534.73983bd0`, and that this job redrafts it under this issue's ID. This folder is that redraft. It keeps #534's
fixture idea (a 20 Hz item with a linear write, world pages, a mirror of a crowd item, a between-step service and a
search split across steps), its 20 seeded saves, its frames and its planted twin `save_drops_linear_previous`, copied
here and nothing imported from `tests/acceptance/534/`. Where the base now builds a surface #534 had to invent, the test
uses the base's as it stands (below).

## What was read

- The issue, live with `gh issue view 2099 --repo windoliver/deepbuild`.
- `node scripts/design-section.mjs --issue 2099` (technical design: Saves); in `docs/technical-design.md` also
  Interpolated writes and Dogfooding; in `docs/canvas-primitives.md`: Logic: interpolated writes, Logic: work across
  steps, Logic: saves, Logic: saves across changes, Logic: world pages, Logic: between-step services, Logic: mirror
  reads, and Logic `logic@1`'s `live` field.
- AGENTS.md and GLOSSARY.md.
- At the base, only to learn the protocol: `crates/deep-logic` (`src/lib.rs`'s calls, `src/frames.rs`, `src/saves.rs`,
  `src/services.rs`, `src/pictures.rs`, `src/piece/checks.rs`, `src/planted.rs`, `src/main.rs`); `crates/deep-show`'s
  `logic` call and `physics/saves.rs` (to see what it offers); the suites `tests/acceptance/534/` (README, helpers.ts,
  programs.ts, ac06, the assembler), `211/` (README and ac5: the page region), `213/` (README: services and mirrors),
  `545/` (README: linear writes) and `1447/logic/` (helpers: a `gen.ask@1` item with a live template).

## Run it

```sh
npm ci --ignore-scripts                      # once, if node_modules is missing
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo build --locked --bin deep-logic
CARGO_TARGET_DIR=target/acceptance-2099-wat sh scripts/lease \
  cargo build --locked --manifest-path tests/acceptance/2099/wat/Cargo.toml
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/2099 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/2099/tsconfig.json
```

The two builds come first so the test grant isn't spent compiling; the file's own builds then find both fresh. They
honor `CARGO_TARGET_DIR` (a folder of your own on a shared machine; the assembler goes to its `acceptance-2099-wat/`),
with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, and helpers.ts puts Homebrew's rustup or
`~/.cargo/bin` on PATH when present:

- **The assembler** `tests/acceptance/2099/wat/` (crate `acceptance-2099-wat`, #534's renamed; `wat =1.263.0`,
  `wasmparser =0.263.0`; outside the workspace, its own `Cargo.lock`).
- **`deep-logic`**: `cargo build --locked --bin deep-logic` in the checkout, copied into a temporary folder.

The run takes under a minute once both are built. Every test passes a 90-minute timeout. Saves folders, binaries and
assembler output are temporary and deleted. Node built-ins and vitest only. `lane.json` runs the folder alone
(`binary:`): it builds cargo binaries and writes saves folders. Nothing here reads a time, so nothing is pinned to a
host or judged by load.

`BASE-FAILURE.txt` is the run at the base.

## The surface under test

The criterion is driven through `deep-logic`, the logic module's JSON-lines runner, since the issue names "`deep-logic`'s
`frames`" for linear arrays. Its `bake` and `open_save` calls, saves folders, `frames` spans, step records, checkpoints
and saves are as #534's README defines them and as the base builds them; this suite reads only the fields named below.

**What the base already gives, used as it is:**

- A logic item's `saves: {slots, request}`, `checkpoint: {every}`, `writes.<name>.interpolate: "linear"`, `pages`
  (#211: `{max, slots, moves, lead, init, written_max, web_max}`, the page region at the program's `pages_at`, page slot
  s at `pages_at + 65,536 × (1 + s)`), `mirrors: [{array, at}]` (#213), `services: {"gen.ask@1": {max_per_step}}` with
  `live: {<template>: {template, slots, size, per_minute, fallback}}` and the piece's `sources: {<template>: {shape:
  "asset"}}` (#1447), and the program's `services_at`.
- `bake {piece, track, steps, saves_dir?, frames?}` and `open_save {piece, saves_dir, slot, track, steps, frames}`,
  their replies' `steps`, `checkpoints` (`{<item>: [{step, deep_hash}]}`), `saves` (`[{step, deep_hash, …}]`),
  `opened` (`{step, via, …}`), `deep_hash` and `frames` (one list per span of `{t, arrays}`).
- `gen.ask@1`'s region (`src/pictures.rs`): after the u32 request count and 4 zero bytes, a 72-byte request
  `{template: u32, 4 zero bytes, slot values: f64 each}`; at `align8(services_at + 8 + 72)` the u32 result count and 4
  zero bytes, then an 8-byte result `{number: u32, state: u32}`. At the base `deep-logic` binds `gen.ask@1` for an item
  that declares a live template, and binds no other between-step service: `physics.cast@1` is bound only by hosts that
  link the physics module (`deep-show run`'s `logic` call), which have no `frames`.

**What this suite needs that the base lacks (the issue's own Scope, and this job's one invented name):**

- **Frames of a linear array.** A `frames` span may name a linear write (the base refuses it: "fixture.pos is a linear
  write, whose frames a bake doesn't give yet (#2099)"). A frame at flick t reads it as Logic: interpolated writes
  draws it: with k the last step at or before t and α = (t − t(k)) ÷ the step length, the value step k − 1 left
  blended toward step k's by α (f64 by lerp). In `open_save`, a frame of the opened save's own step reads step k − 1's
  value from what the save holds. Frames are compared number by number as f64 bits.
- **The planted twin** `deep-logic --planted save_drops_linear_previous` (#534's name and meaning): a save holds no
  previous values of linear writes, and opening one starts them at zero. Reachable only through this argument; it
  changes nothing else, and the test passes it to the process that writes the save and to the one that opens it.

## The fixture (programs.ts)

- `crowd` (20 Hz): 256 i32 `cells`; each step k adds 1 to cell 37k mod 256 and 3 to cell 101k mod 256, so each step
  changes two ranges the fixture's mirror has pending until its next step.
- `fixture` (20 Hz, reads the slider control `save`, `saves: {slots: 1, request: "request"}`; its `init` writes
  0xFFFFFFFF into both page requests, so nothing is asked after `init`):
  - `pos`, f64, `interpolate: linear`: 1 + k ÷ 4 at step k;
  - world pages `{max 64, slots 4, moves 2, lead 4, init zero, written_max 16, web_max 16}` at `pages_at` 65,536: at
    each step with k mod 7 = 3 it asks for page ⌊k ÷ 7⌋ mod 64 into slot ⌊k ÷ 7⌋ mod 4, so a move is queued at the end
    of that step; every step writes one byte into slot k mod 4; `paged` is the page the slot table names for slot 0;
  - a mirror of `crowd.cells` at `cells_at` 16,384; `mirrored` is Σ (i + 1) × cell i over its 256 cells;
  - `gen.ask@1` (`max_per_step` 1, the live template `card`, one bounded slot `n`) at `services_at` 24,576: at each step
    with k mod 5 = 0 it asks once, n = k; its answer lands after the step and is read at the next, which adds the
    answer's number to `seen`;
  - a search split across steps: from each step with k mod 50 = 10 (its accumulator starting at k), 2,000 iterations a
    step, its progress and accumulator in memory at 8,192, until it passes 20,000 (at k mod 50 = 19), when it writes
    `found`;
  - `request`: 1 when the step read an entry of `save`.
- Both take a checkpoint every step (`checkpoint: {every: 1, budget: 512 MiB}`), the budget large enough that the ring
  never thins (at the base the fixture's ring holds about 289 MB over the never-quit run, the crowd's about 84 MB), so
  every step's checkpoint is in both runs' replies.

The track holds one `save` entry at each of 20 seeded steps in [100, 700) (mulberry32 seeded 209,973): one at a step
that queues a page move, one mid-search (k mod 50 in 11 to 18), one at a step that asks the service, the rest seeded.

## Criterion to test

The ID is `scripts/proof-change.mjs`'s: the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white
space collapsed, from the live issue.

| ID | File (tests) | What it asserts |
|---|---|---|
| `#2099.73983bd0` | `fixture-state.test.ts` (2) | A never-quit bake of the track to the last saved step + 601, with frames from each saved step's time. Then for each of the 20 saved steps k: one process bakes to the end of step k with a saves folder and exits (its newest save is at step k + 1); another opens slot 1 and plays 600 steps. The save opens straight at k + 1; every checkpoint of both items, from the opened state at k + 1 to k + 601, has the never-quit run's full-state hash at that step; every step k + 1 to k + 600 has the never-quit run's hashes and arrays; and the 1,800 frames (60 Hz from t(k), three a step) of `fixture.pos`, `found`, `seen`, `paged` and `mirrored` are the never-quit run's bit for bit. Twin: under `save_drops_linear_previous`, the first frame after opening the save of the first seeded step shows `fixture.pos` [0], and the frame comparison fails naming `fixture.pos`, frame 0 and its time t(k) |

Fails: a save without the page map or the move queue, without the mirror's pending ranges, without the unread service
answer, without the search's progress or without the linear write's previous values; an open that runs `init` again or
numbers checkpoints from the open; frames that hold a linear array or blend it from another step (under the twin
the first frame then shows a value other than 0).

## Readings where the issue leaves a choice

- **"A service answer not yet read"** is `gen.ask@1`'s answer: Logic: between-step services lists it as the second
  between-step service, its result the request's number by the next step, and it is the one `deep-logic` binds at the
  base. The issue names `deep-logic`'s `frames` for the frames, and no binary at the base has both a physics world's
  `physics.cast@1` and `frames`, so this job doesn't ask `deep-logic` to link a physics world. #534's invented
  `physics.cast@1` request layout is therefore not carried over. The save holds an unread answer at every saved step
  with k mod 5 = 0, and the seeded steps hold one.
- **"Saved at 20 seeded steps … quit and reopened"**: a save requested at the end of step k (the save's step is k + 1),
  written by a `deep-logic` process that then exits, and opened by another (#534's reading). "One with a move queued"
  is a step that asks for a page, whose move lands `lead` steps later; "one mid-search" a step after the search's first
  and before its last.
- **"The never-quit run's full-state hashes at every checkpoint"**: both items take a checkpoint every step, so the
  opened state itself is compared with the never-quit run's checkpoint at k + 1, and every one after it to k + 601.
- **"Its frames for the next 600 steps"**: 60 Hz frames over the 20 Hz fixture (three a step, so the linear write
  blends at α 0, 1/3 and 2/3), from t(k), the time of the save's last step, for 600 steps: 1,800 frames.
- **"Blends from zero on the first frame"**: the first frame, at t(k) and α 0, shows the previous value, 0 under the
  twin and 1 + (k − 1) ÷ 4 otherwise. **"Fails, naming the array and the frame"**: the test's frame comparison against
  the never-quit run names `fixture.pos` and frame 0.
- **The live template's fallback** is a short byte string carried in the piece's assets; no picture is drawn here.

## Not tested, because the criterion doesn't reach it

A `cut` on the linear write; vec2, vec3 and quat linear writes; a turn clock; `physics.cast@1` against a world; saves
across a program change; ended slots; more than one slot; seeks (#545 and #211 test them); the web player.

## Harness checks at the base

Before the base run, a probe (not committed) drove this folder's helpers and programs through the base's real
`deep-logic` on this Mac (darwin/arm64):

- Every program assembles, and `check` admits the piece: the fixture's pages, its `gen.ask@1` service (requests at
  24,576, results at 24,656, 72 and 8 bytes), its mirror's list after `save` in the read region, the linear `pos`.
- The never-quit bake runs its 1,256 steps (0 to 1,255) with no trap. `seen` grows by k + 1 one step after each asking
  step k (the service answers by the next step), `paged` names pages 0, 4, 8, … as their moves land, `mirrored`
  changes at nearly every step, `found` takes a new value at each k mod 50 = 19; both items report a checkpoint at
  every step 0 to 1,256 (the ring's spacing stays 1).
- With the frames of `fixture.pos` asked, the base refuses the bake (the expected failure, BASE-FAILURE.txt).
- With `fixture.pos` left out of the frames, each of the 20 saving runs writes its save at k + 1 (the newest of slot 1)
  and every `open_save` of the fixture with its mirror panics at `crates/deep-logic/src/mirrors.rs:223` and exits 101
  (the opened item has no pending ranges for its mirror): the second gap this criterion holds the base to. With the
  mirror also left out, every save opens straight at k + 1, both items' checkpoints k + 1 to k + 601 (601 each), the
  steps k + 1 to k + 600 and the 1,800 frames of `found`, `seen`, `paged` and `mirrored` equal the never-quit run's at
  all 20 saved steps, so the comparisons find nothing wrong where the base is right.
- The planted name `save_drops_linear_previous` is unknown at the base (`bad_input`, exit 2).

Not checked at the base: frames of a linear array and the twin (neither exists), and a reopened save of the fixture
with its mirror (it panics).
