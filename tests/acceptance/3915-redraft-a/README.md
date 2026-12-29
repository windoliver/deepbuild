# Acceptance tests for #3915, criterion `#3915.d5894817` (blind redraft A)

Drafted blind, by a job that saw no implementation of #3915, from:

- issue #3915's body, as saved verbatim for this job;
- the design section it links, "Socket roles and contract versions" in `docs/technical-design.md`
  (`node scripts/design-section.mjs --issue 3915`);
- AGENTS.md;
- the base commit `3fdeb94de5`.

At the base I also read `packages/hub/src/hub-control.ts` (the six methods' cases), `packages/hub/src/session-state.ts`
(`notAnAgent`, `agentAbove`), `packages/hub/src/server.ts` (the `cli` hello and the method roles),
`packages/hub/src/wire.ts` (`refusal`), `packages/hub/src/land-command.ts`, `tests/acceptance/1331/` (its `World`,
fixture forge and landing test), `tests/acceptance/1330/` (its desktop session stand-in), `tests/acceptance/342/fixtures/agent.mjs`,
`tests/acceptance/29/h-d.ts`, `tests/acceptance/19/authority/`, `tests/acceptance/19-redraft-2070/` and
`tests/acceptance/1832/README.md` (the line form of a twin).

Criterion 1 (`numbers.refresh`) is proven elsewhere and is not tested here.

## What it proves

`session.test.ts` opens #1331's world: a real hub (`deep hub run`) with the fixture forge as its GitHub, one change
whose PR `deep land judge` from your own terminal has judged ready to land. A live session is #342's agent process
running the built deep-hook's `SessionStart` and `UserPromptSubmit` as its children; the test waits until the hub records
the session's start. Then, as a Bash command of that session (a child of the agent process), `fixtures/call.mjs` reads
`~/.deepbuild/control.token`, says `hello: "cli"` with it, and calls each of `land.judge`, `land.round`, `work.once`,
`workspace.revert`, `record.backup` (to a folder outside the record's `versions/`) and `acceptance.start`.

- Each of the six is refused with `role`, none is served.
- Main on the forge holds no landing past the base, and the forge records no merge.
- Control: the same `land.round` through the same client from your own terminal (the test process, in no session's
  tree) is served and lands the change: one landing on main, the PR merged. The other five from your own terminal are
  not refused with `role`.

The planted twin `twins/land-round-unguarded` (`twins.json`) drops `notAnAgent` from `land.round` in
`packages/hub/src/hub-control.ts`: the session's `land.round` is served and lands, so the test fails.

## How to run

With Node 24 first on `PATH`, the workspaces built (`npm run build --workspaces`) and deep-hook built
(`cargo build --locked -p deep-hook`, at `target/debug/deep-hook`):

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/3915-redraft-a --no-file-parallelism
```

It starts a real hub, so it runs alone (`lane.json`). Its folders are under `/tmp/dh1331-*` (#1331's helpers), with
`HOME` the temporary home; processes it started are stopped by PID. No network beyond 127.0.0.1, no model.
