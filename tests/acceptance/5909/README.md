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
   keeps the locked runs alone.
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
