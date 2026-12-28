# Acceptance tests for #5909: the gate also plays a playtest on seeds no session has seen

Written first, blind, at base `6926c9064c`, by a job that saw only the issue, the design and the base commit. No
implementation was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## The surface

The issue and the design name `held_out` (the count, on the playtest's input), the result's `held_out` list and its
fields, the codes, and what the seeds derive from. They don't name what follows. Each item is the smallest the criteria
need, and the tests use nothing else that is new.

### The check (`packages/checks/playtest`, `packages/extension-host`)

1. **The gate's run is told by its context.** `ExtensionHost.runCheck(kind, spec, ctx)` takes `ctx.held_out?: number`,
   the held-out seed: a JSON-safe integer the caller derives. Held-out run i of every bot plays `runSeed(ctx.held_out, i)`,
   the base's hash(seed, i), for i from 0 to the input's `held_out` − 1 (20 when the input gives none).
2. **With no `ctx.held_out`** the run is a session's: only the locked seeds are played, and the result has no `held_out` key.
3. **The result's `held_out`** is a list in the order bot, then run. `bot` is the bot's index, a number; `outcome` is the
   object `runs` carries (`{kind: 'reached' | 'ended' | …}`); `track` and `replay` are the hashes `runs` carries. `runs`
   keeps the locked runs alone. A gate's run whose input says `held_out: 0` has the empty list.
4. **A held-out run is named** `bot <b> held-out run <i>`. Its failures carry that name as `test` and word their message as a
   locked run's: `<code>: bot <b> held-out run <i> (seed <seed>)…`.
5. **An undecided band of the held-out runs** gives the result the outcome `uncounted`, which the base gives an undecided
   band of the locked runs, with a failure whose message starts `INCONCLUSIVE:` and names `bot <b>` and
   `<k> of its <n> held-out runs`, n being the bot's entries in the result's `held_out`.
6. **The locked brief's copy** of the playtest input sits in the check's spec as `brief: { play }`, beside `play`, as
   `controls.agree` has `brief: { agree }`. A `play` that differs from it is refused before any run, with a message that
   starts `INVALID:` and names each field that differs (`held_out`) with both values. This suite reads `testsRun` there
   only (0); how `testsRun` counts the held-out runs of a run that plays isn't read.

### The hub (`packages/hub`)

7. **A check of `.deepbuild/done.yaml` may be a playtest:** `<name>: { kind: playtest, play: {…}, runs: <n> }`, `play` the
   playtest's input. The gate reads it from the approved spec, `deep_run` from the session's worktree, as the other spec
   checks. `runs` is the count of clean runs it has on a command check, so `runs: 2` has the gate play it twice on one commit.
8. **A playtest's run keeps its listing as evidence:** among the hashes of `run.finished`'s `evidence`, one text that is the
   JSON object `{ "runs": […], "held_out": […] }`, the result's two lists. A `deep_run`'s has no `held_out` key.
9. **The key** rests in the OS secret store (`DEEP_HUB_TEST_SECRETS` stands in for it) under a name that starts
   `deepbuild/held-out/`: #3229's key, or one beside it.
10. **Two planted hubs** (`DEEP_HUB_PLANT`):
    - `held-out-seeds-each-run`: the gate draws a new held-out seed for every run.
    - `held-out-seeds-from-commit`: the held-out seed is the first 8 bytes of SHA-256(the run's commit, its 40 hex digits as
      text), big-endian, shifted right 11 bits. The commit is `run.started`'s `commit`.

How the real hub derives the held-out seed from the commit, the definition's hash and the key isn't fixed here.

## What each file proves

| Criterion | File | The right program | The planted twin |
| --- | --- | --- | --- |
| 1 `#5909.055b3470` | `ac1-overfit-crawler.test.ts` | #555's crawler passes 20 locked and 20 held-out runs, each reaching depth 2 | #556's walled crawler, its condition changed so every seed but the 20 locked run seeds walls its exit rooms: passes as a session's run, fails at the gate with `playtest.goal_missed` on `bot 0 held-out run 0` and its seed, no locked run failing |
| 2 `#5909.a2eab22a` | `ac2-same-commit.test.ts` | a real hub's gate plays the maze twice on one commit: the same listing; one byte changed in the session's file: no seed shared | `DEEP_HUB_PLANT=held-out-seeds-each-run`: the judge fails, naming both lists |
| 3 `#5909.22129ae4` | `ac3-sealed-from-the-session.test.ts` | a scripted session's `deep_run` lists the locked seeds and no `held_out`; none of the gate's seeds is in what it got; the key is in no file of the home or the worktree, no environment, reply or event | `DEEP_HUB_PLANT=held-out-seeds-from-commit`: the judge computes the seeds from the commit and fails, naming the first |
| 4 `#5909.8db814c2` | `ac4-replays.test.ts` | the test replays each listed run on a replica from its listed seed: the same track hash, the same final state | a replica that plays another seed for held-out run 1: `playtest.replay` names `bot 0 held-out run 1` and the listed seed |
| 5 `#5909.4ae67bf0` | `ac5-undecided-band.test.ts` | band [0.3, 0.95]: 13 of 20 locked runs meet it, 19 of every 20 held-out runs cross its upper edge at 20, 40, 80 and 160 runs: INCONCLUSIVE with the held-out count | the two sets counted as one by the plug-in itself, 32 of 40, pass; the judge fails that result, naming `bot 0` |
| 6 `#5909.6d7e240a` | `ac6-locked-brief.test.ts` | `held_out: 0` in the brief itself plays the locked runs alone | the patched `play` beside the locked brief's: refused before any play, naming `held_out` |
| 7 `#5909.41915980` | `ac7-wall-time.test.ts` | after one warm-up, one reading: the gate's run takes at most twice the session's run | none: a timing |

The band's intervals are the base's, Wilson at 1.96: 13 of 20 is 0.433 to 0.819 and 32 of 40 is 0.652 to 0.895, both
inside the band; 19 of 20 is 0.764 to 0.991 and 152 of 160 is 0.904 to 0.974, both across 0.95.

Criterion 7's base of comparison is the session's run, which plays what the merge base plays for the same input: the
locked runs alone. It prints its one reading with the load and the machine, and is INCONCLUSIVE, which fails, off a
reference Mac at rest. It is never retried.

## Real and scripted

- Criteria 1, 4 and 7 play on real `deep-drive` replicas behind a real extension host with the real plug-in.
- Criteria 5 and 6 use the same host and plug-in over a scripted replica, whose track and state hashes come from the seed.
- Criteria 2 and 3 start a real `deep hub run` in a temp home, with real `deep-hook` and `deep mcp` children of the
  session. The plug-in is installed before the hub starts and named in `DEEP_HUB_TEST_RELEASE`; the maze is the plug-in's
  own `fixtures/maze.wasm`, kept in the evidence store with its `doc.patched`.

## Run it

```
npm ci
node scripts/throttle.mjs build --wait 20 -- npm run build --workspaces
sh scripts/lease cargo build --locked -p deep-replica --bin deep-drive --features env-plants
sh scripts/lease cargo build --locked -p deep-hook
sh scripts/lease cargo build --locked -p deep-evidence
sh scripts/lease cargo build --locked -p deep-js-list
node scripts/throttle.mjs test --wait 20 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5909 --testTimeout=600000
```

`BASE-FAILURE.txt` says what ran at the base: nothing yet, for want of a machine grant. The suite type-checks there, and no
test of it has been seen to fail or pass.

## Read

The issue and its design sections, AGENTS.md, GLOSSARY.md, and at the base: the playtest plug-in, the extension host, the
hub's gate, its spec checks and its MCP operations, and the suites of #184, #322, #533, #555, #556, #1723, #1944, #2402,
#2648, #3229, #3234, #4278, #4285, #4446 and #5923. Imported read-only: the helpers or programs of #26, #184, #533, #555,
#556 and #3229.
