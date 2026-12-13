# #3222.a59f91a3, second sentence: the harness against a core held busy by the test

A blind redraft. Criterion `#3222.a59f91a3`: "With the planted slow call in flight, the 15 patches' waits are recorded
beside the same patches' waits with no slow call. A harness that times a call from its start in the core, and so reads
no wait, fails against a core held busy by the test, naming the call." This folder tests the second sentence only.

## What I read

Issues #3222 and #3927 as they stand; `AGENTS.md`; the design's Dogfooding, tests written blind, wrong programs, repo
guards and canvas core sections; at the base commit, `docs/spikes/3222/` (`harness.mjs`, `probe.mjs`, the README),
`packages/hub/src/canvas.ts`, `hub-canvas.ts` and `show.ts`, `crates/deep-show/src/hub.rs` and `hub/settle.rs` (the
fault fixture and the 2 s settle), `crates/deep-show/src/main.rs` (how a world's `fault` is read), `canvas_side.rs`'s
header, and `scripts/wait-ratchet.mjs`, `comment-ratchet.mjs` and `alone-lint.mjs` for the rules. No other draft of
this criterion.

## How to run

From the repository root, on macOS with Node 24:

```
npm run build --workspaces
cargo build --locked --bin deep-show --bin deep-hook
node --test tests/acceptance/3222-redraft-5216a/
```

The spike's README says the hub it starts needs `deep-hook` too, so it is built beside `deep-show`. A missing harness,
probe, built CLI or hub, #806's agent stand-in or `deep-show` is BLOCKED, never a pass. The two tests run one after the
other in one file, each starting its own hub, and take a few minutes.

## The surface and how the test holds the core

Each test runs `node docs/spikes/3222/harness.mjs --sessions 1 --patches --gate --home <tmp>/h --out <tmp>/out/run.json`
(the planted one adds `--plant times-from-core-start`), with HOME and XDG_CONFIG_HOME moved under a fresh `/tmp/da3222-*`
folder and `DEEP_HUB_TEST_SHOW` naming a world file the test writes: `{"fault": {"holds": "fallback_pipeline", "ms":
1500}}`. That fault makes every presented revision that asks for pixels wait 1.5 s in the canvas core before its frame
settles (under the core's own 2 s limit), so it holds the core.

Once the harness prints its ready line, the test sends six `deep show --doc <own doc> --document <board> --json --include
issues,pixels` calls of its own through the same hub (bound to no session, so they are yours), each on a document of
its own so none supersedes another. It watches the probe's log, which the harness keeps beside `--out`, until the hub has
written one of those hold calls to the core, and only then sends the harness its go line. The harness's session then
shows its figure and patches one value, behind the holds.

## The check, and why each bound is certain

From the probe's marks (the hub's own clock, in its core thread) the test takes each hold call's span in the core, from
the first line the hub wrote for it to the core's answer to its call line, and each harness call's arrival at the hub,
matched per document in order as the harness itself matches them. A harness call is held when it arrived inside a hold's
span. For each held call, the wait the harness records (`startedMs - arrivedMs` in its record) must be at least the time
left in that hold when the call arrived. This is certain, not a reading of the machine's speed: a whole revision and
whatever runs while a whole revision plays both wait for the hold to be answered (the hub's line lets nothing start
beside a call that plays alone), so the hub cannot write the held call to the core before the hold's answer, and every
time compared is from that one clock. The right harness records arrival to its own core write, so it passes by
construction of the hub. The planted harness records arrival as the core write, a wait of 0, which is less than a
positive remainder, so the check fails and names the call: its session, its kind and its document.

If no harness call arrived inside a hold's span, nothing was held for it, and both tests fail with INCONCLUSIVE, never a
pass. The planted test passes only when the check's verdict is FAIL and its message names every held call's session,
kind and document.

## Criterion to test

| Criterion | Test |
|---|---|
| `#3222.a59f91a3`, second sentence, the right harness reads the wait the test forced | `held-busy.test.mjs`, first test |
| `#3222.a59f91a3`, second sentence, the planted harness fails, naming the call | `held-busy.test.mjs`, second test |

## Choices the inputs didn't fix

- How the core is held: the world file's settle fault and six calls of the test's own, 1.5 s each, a window of about 9 s
  before the harness's first call must arrive. Fewer would risk INCONCLUSIVE on a loaded machine; the fault stays under
  the core's 2 s settle limit so each hold is a full 1.5 s.
- One scripted session with `--patches`: two calls, a whole revision and a patch, both of which the hub holds behind a
  revision in the core. Its document is not seeded by this world file, so the core refuses the patch; only its wait is
  read, as the spike's README says of a held-busy run.
- The bound is the remainder of the hold a call arrived under, not the hold's full 1.5 s, since the call may arrive late
  in it.
- Each test's deadlines (hub ready 300 s, hold in the core 120 s, run 600 s) only turn a hang into a failure.

## Ambiguities and what I could not encode

- The criterion's first sentence (the 15 patches with and without the slow call) is not drafted here.
- The arrival a call is judged by is the probe's `arrive` mark, the same instrument the harness reads. A harness that
  read a wrong arrival from that same mark would be judged by it too; the test can't see a call's arrival at the hub any
  other way without changing the hub.
- If the core played every kept call again after a world change, later calls would take longer; that lengthens spans but
  changes no bound.
- `lane.json` keeps the folder alone for timing: a busy slot raises the chance of INCONCLUSIVE, not a wrong verdict.
