# Acceptance tests for #2132: logic.determinism never passes a time it did not seek to, and a sub-step tour period does not hang the bake

Written first, blind, from issue #2132 (its Scope, three acceptance criteria and Proof line), the design and the base
commit `f555c1195`, by a job that never saw an implementation: none existed, and no other branch, worktree, pull request
or diff was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). One test per criterion, each with one control where a criterion's "not"
needs one to mean something.

## What was read

- The issue, live with `gh issue view 2132 --repo windoliver/deepbuild`. Each criterion's ID is computed by
  `scripts/proof-change.mjs`'s rule (the first eight hex digits of the SHA-256 of the criterion's text):
  `#2132.4f7f2453` (determinism), `#2132.ea61a5d8` (tour period), `#2132.7fee8ec4` (full-state hash in place).
- AGENTS.md; `docs/technical-design.md` (The logic module, Dogfooding); `docs/canvas-primitives.md` (Check input:
  logic kinds, Tour, Logic: checkpoints and bake).
- At the base, for surfaces and conventions only: `crates/deep-logic/src` (`main.rs`, `lib.rs`'s `handle`, `track`,
  `bake`, `determinism`, `recorded`; `checks.rs`'s `determinism`; `world.rs`'s `deep_digest` and the ring;
  `world/world_impl.rs`'s `checkpoint`), the suites `tests/acceptance/531`, `532` (README, helpers, programs, flock),
  `533` (its assembler) and `1047` (a suite that reuses other suites' helpers), `scripts/proof-guard.mjs` and
  `scripts/lanes.mjs` (the lane file).

What the base does, read from its code and confirmed by `BASE-FAILURE.txt`:

- `checks::determinism` skips a sampled step with no checkpoint after it (`let Some(next) = … else { continue; }`), so
  `at_times: [1.5]` over 100 steps with checkpoints at 0 and 60 answers `PASS` on the twice run alone.
- `track()` lays a looping tour's keys lap by lap with no floor on the period: a key at 1e-9 s is a period of one flick
  and a 120-step bake runs about 1.4 billion laps, pushing an entry each.
- `deep_digest` already feeds its `Sha256` in parts (`h.update(&self.arrays)`, `h.update(self.memory())`), and
  `World::checkpoint` copies the dirty pages only from one borrow of memory, with a whole copy every eighth stored
  checkpoint. So criterion 3 holds at the base as far as these tests can see (below).

## The surface under test

`deep-logic` (#531's JSON-lines runner; `crates/deep-logic/src/main.rs`), as #531's and #532's suites drive it: one
process per list of calls, or a live process for a timed call. No call, field or planted name is invented here.

- **Criterion 1**: `{"call": "determinism", "piece", "track": [], "steps": 100, "at_times": [1.5]}`. The piece has one
  logic item at 60 Hz (the default rate) with `checkpoint.every` 60: `tally` (helpers.ts), which keeps a running sum
  in a global and in memory and writes it. Passing means a reply that isn't `PASS`: a refusal `{"ok": false, "code":
  "bad_input"}`, or a `logic.determinism` verdict other than `PASS` (the issue's Scope: `BLOCKED` with an ask or
  `bad_input: at_times`; which one is the owner's call, so either passes). Control: `at_times: [0.5]` (step 30, with
  checkpoint 60 after it) on the same piece is `PASS`, so the answer to 1.5 isn't a failure of the piece itself.
- **Criterion 2**: `{"call": "bake", "piece", "track": [], "steps": 120}` on a piece with one logic item at 60 Hz that
  reads control `a`, and `tour: {idle_after: 0, keys: {a: [[0.000000001, 1]]}}` (`loop` left out: true by default).
  The bake is sent to a live `deep-logic` after it answered `about`, and timed from the write to the reply. Passing
  means a reply within 1,000 ms that is `bad_input`, or a bake whose `track` holds at most one entry in each step
  (entries grouped by `floor(t / 11,760,000)` flicks). After a second without a reply the process is stopped by its
  PID and the test fails. Control: the same piece with its key at 0.5 s bakes within a second with four tour
  entries, so the time limit is one this host meets for a normal tour.
- **Criterion 3**, two tests:
  - Every step hash and full-state hash of the 531 and 532 suites' pieces equals the one recorded at the base,
    byte for byte. `pieces.ts` builds the pieces from those suites' own programs and piece builders: #532's flock (600
    steps, its wind track, restores from 0, 120, 240 and 360, a probe at 300), secret (restores, a Reveal probe),
    atlas (a 64 KiB data asset, restores), hungry; #531's table copy (nudges, restores, probes), pages (checkpoint
    every 4, two restores) and the quiz replayed by its tour (restores); and one item of this suite's, `banded` at 64
    MiB (memory.fill over its whole memory in eight steps, a store on a moving page every step, a restore from 0).
    The recorded hashes are `hashes.json`: each bake's step hashes, checkpoint full-state hashes, and each restore's
    and probe's step and full-state hashes, as the base's `deep-logic` answered them on this Mac.
  - `deep_hash` allocates no buffer the size of the memory: the peak resident memory (`/usr/bin/time -l` on macOS,
    `-v` on Linux) of a `golden` call (which keeps no checkpoints, unlike `bake`, so nothing else holds a copy of
    the memory) for `banded` at 64 MiB, minus that of its 4 MiB twin, both 600 steps with a full-state hash at each
    of 11 checkpoints, is under the 60 MiB of extra memory plus 32 MiB. At the base on this Mac: 80.6 against
    24.5 MiB, 56 MiB apart, three runs within 0.6 MiB. A buffer of the memory adds 64 MiB.

No surface reports allocations, so the second test reads them the only way a process shows them from outside: its
peak resident memory. It sees a buffer the size of the memory only while it is live; a copy freed inside the same
hash still raises the peak, which is what it measures. It can't see a copy smaller than 32 MiB, or one made in a
call this test doesn't make (the live view's per-reply hash).

### Wrong programs

- Criterion 1: the base itself (`PASS`, below).
- Criterion 2: the base itself (no reply within a second).
- Criterion 3: the base passes both tests. The peak-memory test was run, in a scratch clone, against the base with
  `deep_digest`'s `h.update(self.memory())` changed to hash a `to_vec()` copy of the memory (the issue's shape, with
  one copy instead of two): it fails, "the 64 MiB item peaks 115.9 MiB above its 4 MiB twin (144.0 against 28.2
  MiB) … expected 115.890625 to be less than 92", while the hash-equality test still passes on it (the hash is the
  same). The hash-equality test can only fail on a change that moves a hash; at the base it passes, as it must.
  That mutant is this suite's planted twin `hash-copies-memory` (`twins.json` names it for `#2132.7fee8ec4`;
  `twins/hash-copies-memory/lines.json` edits `crates/deep-logic/src/world.rs`'s `deep_digest`).

### Assemblers

#531's and #532's assemblers (`tests/acceptance/531/wat`, `532/wat`) don't build at the base: `cargo build --locked`
refuses because their `Cargo.lock` files lack the `[[patch.unused]]` entries the repository's `.cargo/config.toml`
patches now add (glamx, icu_segmenter, parry2d, parry3d). #533's assembler builds. So `ac03` routes those suites'
`assemble` to #533's with `vi.mock`, and this suite's own programs use #533's: the programs and piece builders are
theirs, only the text-to-bytes step is #533's (`wat` with the same rules). The 531 and 532 suites themselves are
BLOCKED at the base by this; that is outside #2132.

## Run them

```sh
npm ci                          # once, if node_modules is missing
export PATH="$(rustc --print sysroot)/bin:$PATH" NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
npx vitest run --root tests/acceptance/2132 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/2132/tsconfig.json
rm -rf tests/acceptance/2132/node_modules/.vite
```

Each file builds `deep-logic` (`cargo build --locked --bin deep-logic`, #532's `logicBin`) and #533's assembler into
`target/acceptance-533-wat`. `lane.json` runs the folder alone: cargo builds, a one-second time limit (`ac02`) and
peak-memory readings (`ac03`), both listed as timed.

## The base run

`BASE-FAILURE.txt`: the run at the base, in a fresh clone of `f555c1195` on this Mac (load average about 96).

| Test | At the base |
|---|---|
| `#2132.4f7f2453` at_times [1.5] isn't PASS | fails: `{"ok":true,"kind":"logic.determinism","verdict":"PASS","failures":[]}` |
| `#2132.ea61a5d8` control, 0.5 s tour | passes |
| `#2132.ea61a5d8` 1e-9 s tour answers within a second | fails: no reply after 1,006 ms; the process was stopped |
| `#2132.7fee8ec4` hashes as recorded | passes (the recording is the base's) |
| `#2132.7fee8ec4` no memory-sized buffer | passes (the base hashes the memory in place) |
