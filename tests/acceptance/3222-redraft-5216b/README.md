# Blind redraft for #3222.a59f91a3: the harness reads the wait behind a core the test holds busy

Written blind from issue #3222 (its second criterion, ID `#3222.a59f91a3`) and issue #3927, the design and base commit
`6ce58701fd` (`origin/main`). Only the criterion's second sentence is drafted here: "A harness that times a call from its
start in the core, and so reads no wait, fails against a core held busy by the test, naming the call." No other draft of
this criterion was read.

## What was read

- Issues #3222 (body, criteria, the readings comment and the closing comment) and #3927 (the 60 s call deadline and
  newest-wins admission).
- `docs/technical-design.md`: Wrong programs, Dogfooding, Built to be hard to get wrong (Repo guards: no fixed waits, no
  comments, the `// deadline:` marker), and the principles. `AGENTS.md`.
- At the base: `docs/spikes/3222/` (`harness.mjs`, `probe.mjs`, `README.md`); `packages/hub/src/canvas.ts` (the
  `Canvas` lanes, `startable`, `send`, the 60 s deadline, the world `fault` key, `WorldFile`), `hub-canvas.ts` (`show`,
  `showCli`: a `deep show` outside any session's process tree writes as you), `show.ts` (the `deep show` CLI);
  `crates/deep-show/src/canvas_side.rs` (one call at a time; a fault holds a call each time it is played),
  `crates/deep-show/src/hub/settle.rs` and `main.rs` (the `fault: {holds, ms}` fixture: a visible revision that asks
  for pixels can't settle for `ms`), `hub.rs` (`present`, `doc_visible`); `scripts/wait-ratchet.mjs`,
  `scripts/alone-lint.mjs`; `tests/acceptance/4372/` and `tests/acceptance/806/README.md` for style.

## How to run

```
npm run build --workspaces
cargo build --locked --bin deep-show
node --test tests/acceptance/3222-redraft-5216b/
```

The spike's README also builds `deep-hook` for the hub; if the hub the harness starts can't come up, the harness says
BLOCKED and so does the test. The spike's README says its harness runs on macOS. When the harness exits before its
ready line, the test waits for the harness to exit and for its stderr to close, then reports the exit code and the end
of its stderr. It leaves out the `sysctl: cannot stat` lines, which the harness's machine reading prints off macOS.

## The surface and the choices made

Each test runs `node docs/spikes/3222/harness.mjs --sessions 1 --patches --gate --home <tmp>/h --out <tmp>/o/run.json`
(the second adds `--plant times-from-core-start`), with HOME and XDG_CONFIG_HOME in a temp folder under `/tmp`, and
`DEEP_HUB_TEST_SHOW` naming a world file the test writes: `{"fault": {"holds": "rebuild_queue", "ms": 1500}}`.

1. The test waits for the harness's `{"ready": true}` line: its session is established and no canvas call is made yet.
2. It holds the core: six `deep show --include issues,pixels` runs of a one-rect board, each on a document of its own
   (`01JC32…0901` to `…0906`), from outside any session, so they write as you. Each is a whole revision, which the hub
   plays alone, and the world's fault keeps each from settling for 1.5 s each time it is played.
3. It waits, by watching the probe's log beside `--out`, until all six held calls have arrived and one was written to the
   core, then sends the harness its gate line. The harness's session then shows its figure and patches it.
4. Once the harness ends, the check reads its output rows and the probe's log. A row counts as held when its call
   arrived at the hub after a held call was written to the core and before that held call was answered, that held call
   took at least 1.5 s in the core, and the row's call was written to the core only after the held call was answered.
   For each held row, the wait the harness records (`startedMs - arrivedMs`) must be at least the held call's answer
   minus the row's arrival. A row the probe never wrote to the core fails, naming the call.

**Why each bound is certain.** The hub plays a whole revision alone (`startable`: nothing starts while an alone call
plays), so a call that arrives while the held call is in the core cannot be written before that held call's answer.
The bound compares only the probe's own marks (the same clock, in the hub's core thread) and needs no machine speed:
the 1.5 s is the fault's floor, used only to say the held call was really held. The right harness records exactly the
arrival-to-write time, which is at least that bound; the planted twin records arrival as the write, so its wait is 0,
below a bound that is strictly positive, and the check names the session, the kind and the document.

If no harness call arrived while a held call was in the core, the test fails as INCONCLUSIVE, never passes. A missing
harness, built CLI, built hub, agent stand-in or canvas core fails as BLOCKED before anything runs; a harness that says
BLOCKED is reported as BLOCKED.

## Criterion to test

| Criterion | Test | Wrong program it fails |
|---|---|---|
| `#3222.a59f91a3` (second sentence) | `held-busy.test.mjs`, first test: the right harness's recorded waits meet the held bound | the planted harness |
| `#3222.a59f91a3` (second sentence) | `held-busy.test.mjs`, second test: the planted harness fails the same check, naming each held call | a check that can't fail |

## Ambiguities

- "Held busy by the test": the test holds the core with its own calls and the world file's fault, not by stopping the
  core's process; a stopped core would meet #3927's 60 s deadline and be restarted. Six holds of 1.5 s keep each call
  far under 60 s even when a fresh hub plays every held call again.
- Which of the harness's calls is judged: every one the hold covered. The first, its figure, is covered when the
  harness's call arrives while the six held calls are still in line; a patch may be covered too.
- The criterion's first sentence (the 15 patches side by side) is not drafted here.

## What could not be encoded

- The harness's arrival is read from the probe it loads into the hub, the same apparatus the harness uses; the test
  can't observe a call's arrival in the hub any other way.
- Whether the harness's call arrives inside the held window depends on how fast it starts its `deep mcp`; when it
  doesn't, the run is INCONCLUSIVE, not a pass.
