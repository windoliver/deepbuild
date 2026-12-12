# Blind draft of #277's criterion `#277.cda3f5b9`: a hidden web player's tab, judged with each run's cores idle

> In a two-copy match of the eight-seat piece, one copy in the app and one in headless Chrome's web player, hiding the
> web player's tab at step 1,200 for 20 s stamps one `seat {player, absent}` entry at the same step on both copies, from
> which the piece's bot plays that seat; back in view, the web copy runs the 1,200 steps it owes and those since,
> logic.budget with on [web] passes over its catch-up frames, and its full-state hashes equal the app copy's at the next
> hash interval; a planted copy that jumps to the confirmed step without running the steps fails logic.determinism,
> naming the step

A first draft from the sources below, by a job that saw no implementation diff, branch or plan. The implementing agent
doesn't edit these files; a dispute goes to a blind redraft (AGENTS.md, Proof; design: Dogfooding).

## What was read

- Issue #277's body and #4609's body (the rule for how a timing run's load is judged), and the criterion's text.
- At the base export (main `98d8c9d0e`): `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0
  works), `docs/parallel-proof.md`, `docs/canvas-primitives.md` (Budget classes: showpiece, 4 ms of frame CPU, paused
  when hidden), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`,
  `measureOnce`), `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs` (the `// deadline:` marker),
  `tests/acceptance/1832/README.md` (the line form of a twin).
- For surfaces only: `crates/deep-net/README.md`, `src/copy/seats.rs`, `src/copy.rs` (`report`, the planted names),
  `crates/deep-player/src/net.rs` and `src/page.rs` (`visible`, the catch-up's slices, `probe()`'s `golden`),
  `crates/deep-player/web/element.js` (the page's `visibilitychange`), `crates/deep-show/src/net.rs` (`match`'s
  `hide`), `src/picks.rs` (`logic` with `compare: "web"`), `crates/deep-logic/src/budget.rs` (logic.budget's web part
  BLOCKED until the player's timed run), `src/world/seats.rs` (`net.seats`' row layout).
- For conventions only: the suites `549/`, `551/`, `278/` (the eight-seat piece and its program), `546-redraft-ac2/`,
  `311-redraft-4609/`, `309/helpers.ts`. Nothing is imported from them; the helpers here are written for this folder.

## How to run

On a reference Mac, on mains power, Low Power Mode off, thermal state nominal, with Google Chrome installed:

```sh
npm ci                                                 # once, if node_modules is missing
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/277-redraft-4688 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/277-redraft-4688/tsconfig.json
rm -rf tests/acceptance/277-redraft-4688/node_modules    # vitest's cache after a --root run
```

`CHROME_BIN` names another Chrome; `CARGO_TARGET_DIR` is honoured. `lane.json` runs the folder alone and marks the
file timed.

Run time, an estimate: the two builds (`cargo build --locked --bin deep-show --no-default-features --features full`
and `--bin deep-relay`) as long as they take cold; then about 10 minutes: two web exports, six live matches of 3,600
steps at 60 Hz (a minute each, plus Chrome's load of the bundle), and six `logic` replays.

## The test

One test, `hidden-tab.test.ts`: `#277.cda3f5b9 hiding the web player's tab at step 1,200 for 20 s stamps one absent
seat on both copies, the bot plays it, the web copy runs every step it owes within the frame CPU and agrees at the next
hash interval; a planted copy that jumps fails logic.determinism naming the step`. It is one `it` so that the timing
judgement, which the twin breaks, ends the only tagged test.

What it starts: the shipped relay on 127.0.0.1 with a throwaway certificate made by the `openssl` CLI (Chrome trusts
it by its key's pin, the app by the scenario's `relay_ca`); the two bundles served by this process on 127.0.0.1; one
headless Chrome in its own process group; one `deep-show run` per app copy. Everything is stopped by its PID or its
group's, and every temporary folder is deleted, after the test.

### Each of five honest matches

1. The app's copy: `deep show` of the piece, `scope`, a person's click on the app's Join (`input` down and up at the
   centre of `state.join.button`, read from a first run), then `play_match` of 3,600 steps with player 1's seeded
   script (`aim` every 10 steps) and `link_to`.
2. The web copy: the honest bundle's `index.html` with the first player's link's fragment, ready, a person's click on
   its own Join (`[data-deep-join] button`, by DevTools input). It is player 2 and makes no entry.
3. Once `probe().match.ran` reaches 1,200, the page is hidden: its window is minimized (`Browser.setWindowBounds`,
   `windowState: minimized`) and the test waits for `document.visibilityState === 'hidden'`, then for
   `probe().match.away === true`; `ran` then is R, the first step the web copy hasn't run. 20 s pass on the page's own
   clock; the window is restored and the tab activated.
4. Timed from just before the restore until `probe().match` reads `away: false` with a catch-up listed: `idleMark()`
   before, `idleSince()` after (cores left idle over the run, thousandths of a core), and the one-minute load at both
   ends.
5. After the app's copy has played its steps, the web copy's `probe().match` once its `end` is set, and a `logic` call
   in the app (`check: "logic.determinism"`, `compare: "web"`, `web`: the web copy's `golden`, `track`: the app copy's
   `record.track`, `steps`: the least of the record's `confirmed` + 1 and both copies' `ran`).

Expected, each a failure that names what it found:

| | Value |
|---|---|
| The app's copy | ran 3,600 steps |
| Seat entries, player 2, on each copy | exactly one `absent`, exactly one `back`, no `left` |
| The `absent` step S | the same on both copies; 1,200 ≤ S < 1,260 |
| The `back` step B | the same on both copies |
| Who plays seat 2 (`rules.owner[1]` in the replay's rows) | 2 after step S − 1; 0, the piece's bot, after every step S to B − 1; 2 after step B |
| The web copy's `catch_ups` | exactly one; its `from` is R; its `steps` at least 1,200 (20 s × 60 Hz, "the 1,200 steps it owes and those since") |
| Hashes | at N, the first multiple of 60 after the catch-up's `to`, the web copy's full-state hash is present and equals the app copy's |
| logic.determinism, compare web | verdict PASS, no failure: the web run has the app's step hash at every step replayed |
| The catch-up's frames | listed with their CPU ms (`catch_ups[].frames[].ms`) |

### logic.budget on [web] over the catch-up frames, judged with each run's cores idle

The run's figure is its catch-up's worst frame: the largest `ms` of `catch_ups[0].frames`. The limit is the
showpiece class's frame CPU, 4 ms (canvas primitives: Budget classes). The five figures are judged by
`judgeLimit({ limit: 4, runs, fingerprint, loads, idle })`, imported from `scripts/benchmark.mjs` at run time, with
each run's `{ start, end }` load and its `idle` in the runs' order, under the fingerprint read before the first match
and the one read after the planted match.

The load is pinned: for the whole test, `os.loadavg()` reads twice the core count plus one, planted in the test's
process (`module.syncBuiltinESMExports()` after patching `node:os`), while `os.cpus()` stays real. So every load the
judge is given is above the cores; a judge that decides by the idle cores judges normally.

- PASS under both fingerprints passes.
- FAIL fails at an assertion starting `FAIL`.
- INCONCLUSIVE on a fit reference Mac (one of `references` by model, chip and memory; mains power; Low Power Mode off;
  thermal state nominal; a macOS build) with every run's `idle` at least 1,000 is judged once more with the same runs,
  idle and fingerprints but every run's load at 0. If the two verdicts (status and reason) differ, the judge read the
  load, and the test fails at an assertion saying `the judge read the load`.
- Any other INCONCLUSIVE (off the reference Macs, unfit, a run with idle under 1,000 or unread, a run under 100 ms, or
  five runs that straddle the limit, which reads the same at load 0) is a skip whose message starts `INCONCLUSIVE`.
- BLOCKED throws.

### The planted copy

A sixth match runs as above with the bundle exported under the scenario's `planted: "web_catch_up_jumps"` (deep-net's
planted copy that, back from an absence, jumps to the confirmed step without running the steps). Expected:
logic.determinism with compare web over its golden reads FAIL, and the lowest `step` its failures name is R, the first
step the planted copy jumped over.

## Readings where the issue leaves a choice

- **The surfaces.** The issue names a hidden tab, seat entries, the bot, a catch-up, logic.budget, hashes and
  logic.determinism, but no call. This draft uses what the base already names: `play_match` with `link_to` and the
  scenario's `relay_ca`; the web player's Join and `probe().match` with the copy's report (`ran`, `away`, `seats`
  `{step, player, state}`, `catch_ups` `{from, to, steps, frames: [{steps, ms}]}`, `hashes`, `end`) and `golden`
  (`{step_hashes: {<item>: [hash | null]}}`); `logic` with `track`, `check: "logic.determinism"`, `compare: "web"` and
  `web`, whose rows give `arrays["rules.owner"]` and whose `check` gives `{verdict, failures: [{step, …}]}`.
- **How the page is planted.** The base has deep-net's `web_catch_up_jumps` and the player's `net_plant`, but the page
  calls nothing that plants it. This draft reads that a bundle exported under the scenario's `planted:
  "web_catch_up_jumps"` is the planted web copy, as the app's planted programs are reached only through `planted`.
- **"Logic.budget with on [web] passes over its catch-up frames".** logic.budget's web part is BLOCKED until the web
  player's timed run. This draft reads that timed run as the catch-up's frames in the player: each frame's CPU ms
  within the showpiece class's 4 ms frame CPU, the worst frame of each of five runs judged by `judgeLimit`. The
  bake's fuel half of logic.budget is not called here.
- **Five runs.** `judgeLimit` reads five; each is one whole match with one hide at step 1,200, and its catch-up is
  warm (the copy has run 1,200 steps first). The functional rows above are asserted on all five.
- **A run's window for `idle`.** From just before the window is restored to the first `probe()` that reads the
  catch-up done, so it covers the whole catch-up and the page's own reads around it.
- **"At step 1,200".** The test hides the page as soon as it reads `ran ≥ 1200`; the `absent` entry is stamped at the
  copy's next unsent step, so it is allowed anywhere before the next hash interval, 1,260.
- **The player numbers.** Seat entries name the player as the copies number them, from 1: the web copy is player 2.
- **"Naming the step".** The lowest step logic.determinism's failures name is the first step the copy didn't run
  before it was hidden.
- **The piece.** Eight seats, net@1's 60 Hz, delay 2, window 8, a hash every 60 steps, `players: 2`, a timeout of
  120 s so a loaded machine never turns a slow copy into a leave, budget class showpiece. Its logic item `rules` reads
  `net.seats` and `aim`: seats 1 and 2 are the players', the bot plays seats 3 to 8 and any seat whose player is
  `left` or `absent`, and `back` gives an absent player's seat back (`fixtures.ts`).
- **Hiding the tab.** Headless Chrome hides a page by minimizing its window. Where the page stays visible, the test
  fails `BLOCKED`, never passes.

## The twin

`twins.json` maps `#277.cda3f5b9` to `judge-reads-load`, whose `lines.json` replaces the three lines of `judgeLimit`
that read `idle` with three that read `loads`: a run is loaded when the larger of its start and end load is at or
above `cpus().length`, and `idle` is ignored. With the planted load every run reads loaded, the judge answers
INCONCLUSIVE, and on a fit reference Mac with every run's `idle` at least 1,000 the test fails at its assertion that
the judge read the load. `node --check` passes on `scripts/benchmark.mjs` with the twin laid.

## Gates

None is a pass. `BLOCKED:` when cargo or openssl can't run, Chrome isn't at its path, opens no DevTools port, offers
no WebGPU adapter headless, or keeps the minimized page visible. A live phase that doesn't finish within its bound
fails, naming it. No base run was made by this job (no machine slot was granted), so there is no `BASE-FAILURE.txt`.

## Checks this job ran

`node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/277-redraft-4688/tsconfig.json`: no error.
`node --check` on `scripts/benchmark.mjs` with the twin's lines laid: no error. The test itself was not run.

## This return

The first draft's run on the reference Mac (Mac18,1) read five worst catch-up frames of 13.2, 2.5, 2.5, 2.4 and 14 ms
against 4 ms, every run with over nine cores idle, and `judgeLimit` answered INCONCLUSIVE because the five runs were
neither all within 4 ms nor all over it by the margin. The draft failed that as `the judge read the load`, though the
judge had not read it: any INCONCLUSIVE on a fit Mac with idle cores counted as reading the load. Now the test asks
the judge again at load 0 and fails only when the verdict moves with the load; a straddling verdict, the same at both
loads, is a skip starting `INCONCLUSIVE`. The twin, the measurement and the other assertions are unchanged; under the
twin the planted load still turns every run loaded while load 0 does not, so the tagged test still fails at that
assertion.
