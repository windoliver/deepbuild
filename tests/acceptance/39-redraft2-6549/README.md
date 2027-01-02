# Second blind redraft of #39 AC13

| ID | Criterion | File |
| --- | --- | --- |
| `#39.3c135e58` (AC13) | "A permission request that a saved deny covers gets `behavior: deny` with its message and no other field, and Codex shows you no prompt for it; a reply carrying edited input or a rule for later is never sent" | `saved-deny.test.ts` |

## Surface, expected value, wrong program

- **Surface.** The one PermissionRequest entry that `deep setup` writes into `~/.codex/hooks.json` of a test HOME, run
  as Codex's hook engine runs a command entry: the entry's `command` under the shell's `-c`, the hook's JSON on stdin,
  from one long-lived parent process (`fixtures/engine.mjs`) that is the parent of every hook, as Codex's shared
  app-server is. Every hook in the test, not only the one judged, runs through setup's entry for its event. The saved
  deny is made through the real surfaces: a session of the repo asks to run `git push origin main` while the hub is
  down, the restarted hub replays it and raises an ask, and `deep inbox answer` takes the option whose `decision` is
  `deny`; the record must then hold it as `decision.created`. A second session of the same repo then asks for the same
  push.
- **Expected value.** The entry exits 0 and its whole standard output is exactly
  `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":<text>}}}`,
  where the message is any text that isn't blank. Codex shows a prompt only when a PermissionRequest hook gives no
  decision or fails, so exit 0 with a decision is read as "no prompt". Setup wrote exactly one PermissionRequest entry
  of DeepBuild's.
- **Wrong program.** `deny-carries-edited-input` (`twins/deny-carries-edited-input/lines.json`): the Codex adapter's
  permission reply adds `updatedInput: { command: 'true' }`, edited input, to every deny. The test fails on it at the
  reply's strict comparison. This job could not run or type-check it.

## Offline, no installer

Setup installs an agent only when no shipped agent's program (`claude`, `codex`, `pi`) is on PATH and none is where its
installer puts it (`contracts/setup-steps.json`, `packages/hub/src/setup-steps.ts`). The test HOME from
`tests/acceptance/39/helpers.ts` puts stand-ins for `claude` and the Codex stand-in first on PATH, so the install row is
never planned. In case it is, every process gets `DEEP_HUB_TEST_INSTALLER`, setup's seam in place of the HTTPS fetch
(`packages/hub/src/setup.ts`, `installAgent`), naming a local script that only records that it ran and exits 1; the
test stops `BLOCKED` if it ran. Every process also gets `NODE_USE_ENV_PROXY=1` with a proxy at `127.0.0.1:9`, so any
other fetch from Node fails instead of reaching the network. No real codex or agent runs.

## Outcomes other than pass or fail

- A missing program in `target/debug`, a setup that doesn't exit 0, no ask raised, no decision saved, or no prompt
  recorded for the judged session: `BLOCKED:`.
- The hub late for the judged request: deep-hook then spools it with no reply. Once the deny is saved the world gives
  the spool folder mode 0770, which deep-hook refuses, so a late request says `could not spool` and the test ends
  `INCONCLUSIVE:` with the load, as does a request the record never holds.

## What I read

Issue #39's body. Of the design, How it installs (and, through it, the install row and its installer). At base
`50841cc862`: `AGENTS.md`, `contracts/setup-steps.json`, `adapters/install.json`, `packages/hub/src/setup-steps.ts`,
parts of `packages/hub/src/setup.ts` and `packages/hub/src/codex-settings.ts`, the Codex adapter's `permissionReply` in
`packages/adapters/src/shipped.ts` and its generated output type. For the world and conventions:
`tests/acceptance/39/helpers.ts` and `fixtures/daemon.mjs` (imported or followed, unchanged), `39-redraft/` and
`39-redraft-1223/` (their README, world, lane, twins and base run), `39-redraft-ac16/README.md`.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/39-redraft2-6549/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/39-redraft2-6549 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```
