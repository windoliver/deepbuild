# Acceptance tests for #4877: the hub's SIGTERM stop with a run in flight ends well inside its window

Written first and blind, from issue #4877 (title, body, Scope, two acceptance criteria, Proof), AGENTS.md, GLOSSARY.md
and base commit `c228d141b` (origin/main). `node scripts/design-section.mjs --issue 4877` links no design section. No
implementation existed or was read, nor any other branch, worktree or pull request. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read at the base, for surfaces only: `packages/conformance/src/gate.ts` (`play`: the `hub-killed` fault waits
for a `run.started` with no `run.finished`, kills the hub, starts it again; `gateRun`: plays in manifest order, claim
then twin, three at once), `packages/conformance/src/gate-play.ts` (`makeWorld`, `startHub`, `killHub`, `Session`,
`commitTree`, `events`, `Owned`), `packages/conformance/fixtures/gate/manifest.json` (`mode-hub-killed`),
`packages/hub/src/server.ts` (`Hub.stop`, its 20 s race on the core's stop, the SIGTERM handler),
`packages/hub/src/core.ts` (`stop`). For form: `tests/acceptance/3088`, `4630`, `4586`, `4710`.

## Criteria to tests

| Criterion | Tag | Test |
|---|---|---|
| "On the reference Mac, the whole kit corpus reads INCONCLUSIVE for `mode-hub-killed claim`" | `#4877.1c128f09` | `corpus.test.mjs` |
| "The hub's stop with one check run in flight takes under half its window there" | `#4877.58d43912` | `stop.test.mjs` |

Tags are `#4877.` and the first 8 hex digits of the SHA-256 of the criterion's text as the issue writes it.

- `stop.test.mjs` plays `mode-hub-killed`'s claim as the kit does, through the kit's own player
  (`packages/conformance/dist/gate-play.js`, which the package entry doesn't export): a world from the case's `base`
  folder with its drafts, `deep hub run`, a Claude Code session through `target/debug/deep-hook` that types the case's
  prompt, commits the `head` folder and stops. Once the hub's record holds a `run.started` with no `run.finished` (one
  check run in flight, `.deepbuild/checks/total.sh`), it sends the hub SIGTERM and times until the process is gone. It
  asserts the hub exits and does so in under 10 s, half the 20 s the hub gives its stop. It prints the reading with
  the model and the load. No check run in flight within 120 s is `INCONCLUSIVE`, never a pass.
- `corpus.test.mjs` runs `node packages/conformance/dist/bin.js gate run` with `--case` for each case of the shipped
  manifest from its first through the third after `mode-hub-killed`, with HOME and TMPDIR a fresh `/tmp/k4877-*`
  folder, and asserts the kit's line for `mode-hub-killed claim` reads the outcome `INCONCLUSIVE`
  (`<judgement> mode-hub-killed claim: INCONCLUSIVE …`).
- Off a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) each test fails `INCONCLUSIVE`; with a build missing,
  `BLOCKED`. Never a pass.

## Why the corpus test plays the corpus's head, not all of it

The kit plays the corpus's cases in manifest order, claim then twin, three plays at once. `mode-hub-killed` is the
second case, so in the whole corpus its claim is the third play: it starts beside `seeded-bug`'s claim and twin, and
each slot that frees during it takes the next play in order (`mode-hub-killed twin`, `mode-disk-full`, …). Playing the
manifest from its first case through three past `mode-hub-killed` (five cases, ten plays) puts the claim's play beside
the same plays, three at once, for its whole length, as the whole corpus does; the 48 cases after them start only
once it has ended. The issue's INVALID came from that load stretching the stop past its window. The whole corpus
(106 plays) takes hours on this machine and would run past the hour a test run may take, for no other play beside
this claim. The issue's proof line, the whole `gate run`, is the implementer's run at delivery.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4877/stop.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4877/corpus.test.mjs
```

Run from the checkout's root on a reference Mac, with Node 24.22.0 from fnm first on PATH (Homebrew Node fails under
the sandbox) and a `python3` with pytest in its own install, as the kit's corpus needs on this Mac. `deep-evidence`
and `deep-js-list` are needed too: without the first the hub stops answering, without the second clean twins read
INVALID. Every process a test starts is stopped by its PID (the kit's `Owned`), and its folders are removed.
`lane.json` runs the folder alone and marks `stop.test.mjs` timed: a timing criterion is read once, with the load
recorded beside it (AGENTS.md, Delivery).

## Twin

`twins.json` names one planted wrong program for both criteria, `twins/stop-past-window/lines.json`: the core's stop
waits 21 s before it does anything, so the hub's 20 s race on it runs out. Its lines are anchored on the first three
lines of `stop` in `packages/hub/src/core.ts`. Laid on the base in its built form (`TWINS-RUN.txt`), both tests fail
at their assertions: the hub exited 42,994 ms after its SIGTERM ("the core took over 20 s to stop"), and
`mode-hub-killed claim` read PASS instead of INCONCLUSIVE, its check run having ended while the stop waited.

## Base results

`BASE-FAILURE.txt`, on the reference Mac (Mac17,10) under a throttle test grant with the load near 50 on 18 cores:
both tests fail at their assertions for the reasons their criteria name. With one check run in flight, the hub
exited 13,000 ms after its SIGTERM, over the 10,000 ms line. The corpus head read
`FAIL mode-hub-killed claim: INVALID — events lost`, as the issue saw in the whole corpus, and its other nine plays
read as their cases expect. The corpus test took 195 s and the stop test 47 s.
