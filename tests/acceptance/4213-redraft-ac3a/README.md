# Blind redraft of #4213 AC3: every writer layer's picture equals the merge base's

Written blind from issue #4213's body, the design sections it links (`docs/canvas-primitives.md`: Invalidation and
damage, Admission and latch), `docs/technical-design.md` (Dogfooding), AGENTS.md (Proof), GLOSSARY.md, and the base
commit `83767385a` ("Merge pull request #5378"). At the base it read, for surfaces only: `crates/deep-show/src/hub/presented.rs`
(`presented_revision`, the kept pictures), `hub/bands.rs`, `canvas_side.rs` (which answers carry `presented`),
`packages/hub/src/canvas.ts` (how the hub finds and drives `deep-show canvas`), `tests/acceptance/806/` (README,
`helpers.ts`, `figure.ts`, PROOF.md), `tests/acceptance/3222/` (README, `lane.json`), `docs/spikes/3222/harness.mjs` and
`probe.mjs`, and `tests/acceptance/1832/README.md` and `scripts/twins-lint.mjs` for the line twin. It never saw an
implementation of #4213 nor any other draft of its tests.

Criterion: AC3 `#4213.656806e0`, "Every writer layer's picture hash in every `presented` equals the merge base's over
#806's suite and #3222's 16-session script. A planted core that reuses a picture for a writer layer whose document
changed fails, naming the writer layer". The merge base is `83767385a`.

## What the test reads

**#806's suite** is played without the app, because its test files stop INCONCLUSIVE off macOS before they show
anything: the app's replica needs GPUI's Metal renderer. A first run on Linux recorded nothing that way. So `play-806.ts`
imports #806's own scenarios and player and plays every scenario its tests play (`scenarios.ts`: `ENTRIES_393`,
`ENTRIES_384`, and `settle` for each hold at 1,500 ms and 10,000 ms through `deep_show`, and at 10,000 ms through
`deep show --check`), plus #806's figure world (`figure.ts`: the Claude Code session shows the six-item figure on
`DOC.a` and `DOC.c`, the Codex session on `DOC.b`). Each scenario goes through `replay.ts`'s `openWorld` (with
`app: false`) and `play`, each in a real hub with agent stand-ins.

- Only the agents' calls are played: `deep_show`, `render_back`, `deep show`, `revisions`, `messages`.
- The user's calls, which go to the app (`screen`, `input`, `ask`, `scope`, `view`, `presented`), are left out.
- The plants of #806's criteria 2 and 4 and its live sessions are left out.
- A scenario that throws is listed, and the next one is played.

This runs the same on macOS and Linux.

**#3222's 16-session script** is run as its harness runs it: `node docs/spikes/3222/harness.mjs --sessions 16 --home
<tmp> --out <tmp>/harness-16.json`, which must exit 0. Both suites reach `deep-show canvas` only through hubs of this
checkout.

Neither suite passes the hub an environment variable of ours (both drop `DEEP_*` and `NODE_OPTIONS` from what they
start), and the hub finds its canvas core by its own module's folder: `packages/hub/dist/deep-show` first, else the
checkout's `target`. So for the length of each run the test writes a small script at `packages/hub/dist/deep-show`
(`dist/` is ignored by git) that runs `tap.mjs` over the real core: `$DEEP_BIN_DIR/deep-show` when `DEEP_BIN_DIR` is set,
else `target/debug/deep-show`. The tap passes every line both ways unchanged and, for each answer line of `deep-show
canvas` whose `presented` is an object, appends the presented revision's `doc`, `rev`, `hash`, `rect`, `scale` and every
writer layer it lists (each entry of `presented.layers` with a `doc`: its `doc`, `layer`, `band` and `picture`) to a log
of that core process. The test refuses (BLOCKED) when a file is already at that path, and removes the script after the
run only if it is still the one it wrote. Any other `deep-show` command goes straight through.

**How two runs are compared.** The hub's line interleaves #3222's 16 sessions differently on every run, so answers are
not paired by their place. A writer layer's picture is drawn from its document's revision, the panel's rect, the scale,
the look and the record's objects it binds. Each presented writer layer is keyed by its doc, its layer ID, its
document's revision hash, the rect and the scale. The revision hash is `presented.hash` for the presented document's own
layers; for another document's layer on the panel it is the hash in the last `presented` of that document on the same
core process (`unpresented` when that core has not presented it). Every revision a call makes is presented in that call's answer, so
each key also occurs, the same, in some answer of any run that makes the revision.

The record holds, per suite, every key with the pictures the merge base gave it, and which keys were a presented
document's own layers. A test:

- **FAIL** when a presented writer layer's picture is not one the merge base gave its key. The message names the writer
  layer, its doc, the answer (doc and rev) and both pictures, and lists the layers that differ.
- **FAIL** when the run presents a revision the merge base presented but leaves out one of that revision's own writer
  layers.
- **INCONCLUSIVE** when a revision whose layers the merge base presented was never presented in the run (the scenario
  did not get there), or when a presented layer's key has no picture in the record. Neither is a pass.
- **BLOCKED** with no record, a record from another commit, no executable core, an unbuilt hub, or #3222's script
  exiting non-zero. **INCONCLUSIVE** when the record was made on another platform or CPU, or the script passed 25
  minutes and was stopped by its PID group.

#806's scenarios' own replies aren't judged here. The scenarios that threw are named when a revision was never reached.

**Recording** is the same test run with `DEEP_4213_RECORD_BASE=1`, which `record-base-pictures.mjs` sets. It plays both
suites over the core in `DEEP_BIN_DIR` and writes what it read to `base-pictures.json` in place of comparing.
`record-base-pictures.mjs` keeps the file only when both suites recorded presented writer layers. The record also keeps,
per suite, the core's sha256, the load, and the scenarios that threw.

## Readings where the issue leaves a choice

- "Every `presented`": every answer line of `deep-show canvas` carrying a `presented` object, including the answer to
  the hub's `presented` call. Beside answers (`presented: null`) carry none.
- "Writer layer": every entry of `presented.layers` with a document; the shell's question card row has none.
- "Equals": the picture hash string, or `null` for a layer the core gives no picture (the 3D frame's other layers), is
  one the merge base gave the same key.
- "The merge base's": the core built at `83767385a`, driven by this checkout's hub and suites. The hub, #806's files and
  the harness are the same in both runs; only the core differs. A layer the change no longer lists for another document
  (a bound on what the panel holds, which the issue's Scope allows) isn't counted against it.

## The planted twin

`twins/reuses-picture-of-changed-document/lines.json` (`twins.json` names it under `#4213.656806e0`) edits
`crates/deep-show/src/hub/presented.rs`: in the test that a writer layer's kept picture is unchanged, it drops the
lines that compare the kept revision and its hash with the document's current ones. The core then hands back the
picture it kept for a writer layer whose document changed, as long as the size, the bound objects and the look are the
same. Every scenario that presents a second revision of a document at one size, as #3222's sessions do on every round,
gets a layer whose picture is the earlier revision's, and the test fails on it naming that writer layer.

Its `find` lines are the base's. If the change rewrites that check, the twin reads BLOCKED in the before lane and needs
a blind redraft.

## How to run

The record is not committed here. The Spark run records it, on the platform the test will then run on.

```sh
npm ci
npm run build --workspaces
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-show
```

To record (writes `tests/acceptance/4213-redraft-ac3a/base-pictures.json`), from this checkout with a `deep-show` built
at the merge base in its own folder:

```sh
git worktree add <base-tree> 83767385a3ea4a6855901092470f77b7517cccaf
(cd <base-tree> && scripts/lease cargo build --locked --bin deep-show)
DEEP_BIN_DIR=<base-tree>/target/debug node scripts/throttle.mjs test --wait 60 -- node tests/acceptance/4213-redraft-ac3a/record-base-pictures.mjs
```

To run on the change (its `target/debug/deep-show`):

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4213-redraft-ac3a
```

To run on the twin: lay `twins/reuses-picture-of-changed-document/lines.json` over the change's
`crates/deep-show/src/hub/presented.rs` (the before lane, `node scripts/proof.mjs before`, does this), build `deep-show`
into a folder of its own, and run the same command with `DEEP_BIN_DIR=<that folder>`. Both tests are expected to fail at
their first assertion, naming a writer layer.

Node 24, on Linux or macOS; the record and the run are compared only on one platform and CPU. Each run makes its
folders under `/tmp/dh4213p-*` and removes them. #806's helpers and the harness use their own temporary homes and stop
what they start by PID. Nothing uses the network.

## What this suite does not prove

- Nothing was run here: no record, no base failure and no twin run exist yet. The Spark run makes all three.
- The pictures of #806's scenarios after the user's calls in the app: those calls are left out, so a revision the user's
  `input` would make is not made, here or at the merge base. #806's two plants and its live sessions are left out too.
- A picture's bytes, beyond its hash in the evidence store.
- Answers to `deep-show canvas` started other than by a hub of this checkout (#806's stand-in `deep-show run` replies are
  not `presented`).
- A key whose revision is drawn under two looks or two sets of bound objects in one run takes either picture the merge
  base gave it.

## Files

| File | What it is |
|---|---|
| `ac3-pictures.test.ts` | the two tests, one for each named suite |
| `play-806.ts` | #806's scenarios and figure world, played through hubs without the app |
| `pictures.mjs` | the tap's set-up, #3222's run, the keys, the comparison and the record |
| `tap.mjs` | passes the hub's lines to and from the real core, logging each presented writer layer |
| `record-base-pictures.mjs` | runs the test in record mode over a merge-base core given as `DEEP_BIN_DIR`, which writes `base-pictures.json` |
| `twins.json`, `twins/reuses-picture-of-changed-document/lines.json` | the planted core |
| `lane.json` | the folder runs alone |
