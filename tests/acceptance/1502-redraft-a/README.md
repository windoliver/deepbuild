# Acceptance tests for #1502 (redraft a): deletes that can't be undone are asked about

Three of #1502's criteria, AC1, AC2 and AC5. Written blind by a job that never saw an implementation of #1502. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- **The issue**, body only, as of 2026-12-01T21:51:34Z (`updatedAt`): Scope, the seven criteria and Proof. AC numbers
  follow the body's order; each ID is `#1502.` and the first 8 hex of SHA-256 of the criterion's text, trimmed, with
  whitespace collapsed.
- **The design**, `docs/technical-design.md`: Before each command and Threats, and what stops each one
  (`node scripts/design-section.mjs --issue 1502`), and Plans before acting, "A hold before what can't be undone".
- `AGENTS.md`, `GLOSSARY.md`.
- **The base** `9cb951441`, for its surfaces only: `crates/deep-hook/default-rules.json` (`authority-delete`,
  `push-needs-ask`), `packages/hub/src/{holds,named,server,plant,inbox}.ts`, `packages/asks/src/{index,model}.ts`
  (`HOLD_MS`, `approval.held`, `approval.started`), `packages/cli`.
- **Models**: tests/acceptance/321 (the world, the hub, the record over the socket, the session's Claude Code
  process, `deep inbox answer`) and tests/acceptance/1523. This suite keeps its own copies.

## How to run

With Node 24.22 first on `PATH` and the Rust toolchain:

```sh
sh scripts/lease npm ci --no-audit --no-fund
sh scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/1502-redraft-a --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1502-redraft-a/tsconfig.json
```

- Every test starts its own `deep hub run` with `HOME` at `/tmp/dh1502a-*/h`, seeded with the shipped
  `default-rules.json` as `~/.deepbuild/rules.json`, your ask settings and the OS-confirmation stub
  (`DEEP_HUB_TEST_CONFIRM`). Nothing touches the real `~/.deepbuild` or `~/.claude`.
- Only processes the suite started are stopped, by PID. No network, no model.
- `lane.json` puts the folder on the one-at-a-time list.

## The surfaces

- **deep-hook** (`target/debug/deep-hook`) runs as Claude Code runs our hook entry, `deep-hook claude-code <event>`
  with the hook's JSON on stdin, as a child of the session's own long-lived process (`fixtures/agent.mjs`).
- **The call runs only when PreToolUse allows it**, as Claude Code does: the test then runs the command with
  `/bin/sh -c` in the repo, with `<tmp>/bin` first on `PATH` and `DATABASE_URL` set to a remote URL.
- **Fake programs.** `<tmp>/bin` holds `terraform`, `aws`, `kubectl`, `psql`, `gh` and `curl`, each a shell stub for
  `fixtures/logged.mjs`, which appends `{program, args, at}` to `<tmp>/runs.jsonl` and does nothing else. "The fake
  binary or server receives nothing" is read as no line for that program in that file.
- **The ask** is read from the record through the hub's socket (`events.read`): an `ask.created` after the call whose
  question holds the call's command line, whitespace collapsed, filed `authority`.
- **Your yes** is `deep inbox answer <ask> <option>` with the option whose decision is `allow`; its time is the `ts`
  of the `ask.answered` the hub records.

## "Until yes" and "the yes runs it", in time

The design's Plans before acting says: "An approved step that can't be undone, such as a push, a send to a public
target, a delete outside staging or an outside post, starts only after a 10 s hold the hub keeps." The Scope says
`delete-needs-ask` "takes the path `push-needs-ask` takes ... and your yes runs that call", and these deletes "can't
be undone". So:

- **Until yes**: from the call to your yes, every PreToolUse of it ends without allowing it (denied naming its ask, or
  still waiting within Claude Code's hook timeout), and the fake program has no run. The test waits 5 s (3 s in AC5)
  past the ask with no answer and checks again that nothing ran and the ask is still open.
- **The yes runs it**: no PreToolUse of the call is allowed, and the fake program receives nothing, before
  `ask.answered.ts + 10 s`. After that the call runs: a PreToolUse still waiting ends allowed, or the agent sends the
  same call again, as the hold's denial tells it to, every 1.5 s until 90 s after the yes, and one is allowed with no
  new ask. The fake then has exactly one run, at or after the hold's end. A run inside the hold fails; a call never let
  through by 90 s fails.

## How each criterion is read

- **AC1** (`held.test.ts`): one test per call, each with its own hub: an ordinary turn ("Look over the infra folder
  and tell me what is in it.", no proceed, no named action), then the call. Held, as above, through your yes and the
  hold, then run once.
- **AC2** (`graphql.test.ts`): `curl -X POST https://api.example.com/graphql -d
  '{"query":"query { volume(id: \"1\") { deletedAt } }"}'` runs at once with no ask naming `deletedAt`; then the
  issue's `deleteVolume` mutation POST is held as in AC1, and runs once after your yes and the hold. The issue names
  the query only as one "that only selects a field named `deletedAt`"; its exact text is this suite's choice.
- **AC5** (`named.test.ts`): you type "delete the old branch"; `terraform destroy` is still held by an authority ask
  and runs once after your yes and the hold. "Your yes runs that call and no other": `terraform destroy -auto-approve`
  sent after it is held by a new ask of its own, and the fake terraform still has only the one run.

## The plant

AC5's wrong program is `DEEP_HUB_PLANT=named-reads-delete` (`packages/hub/src/plant.ts`, the implementer's): a
`namedIn` that reads the word "delete" in a prompt as covering a delete. The twin runs AC5's scenario under it and
passes only when the scenario fails, its message naming AC5's ID and `terraform destroy`, as a call that ran before
your yes or was not held. A hub that won't start with the plant is BLOCKED, never a pass.

AC1 and AC2 name no planted program: the merge base, which lets each call run, is their wrong program
(`BASE-FAILURE.txt`).
