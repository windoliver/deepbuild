# Blind redraft a of #1945's `root-plan.test.ts`, which #1582 disputes

Written blind at base `f982cff48a`. I read:

- the redraft brief
- issues #1582, #1855 and #1945
- #1945's README, `helpers.ts` and `root-plan.test.ts`
- the fixture channels in `../65-redraft-1582a`
- `AGENTS.md`

I read no code of #1582's implementation.

## The dispute

`openWorld({channel: true})` installs the shipped `packages/channels/chat` against #1945's stand-in chat provider. It then waits up to five minutes for that provider's first request, and `judgePassword` searches what the chat channel asked of the provider. #1582 moves the shipped chat channel to the chat app's real API. On a #1582 hub, that wait reads BLOCKED, or the channel's requests never reach the stand-in. The root plan, the copy only root can write, and the password's absence are all `deep host run`'s, and #1582 leaves them unchanged.

## What the redraft changes

`helpers.ts` is `openWorld` with one change: it installs `channelPackage('chat', …)` from `../65-redraft-1582a`, which is the base's chat channel byte for byte with an `acceptance/` id. It also includes the pieces `openWorld` needs that #1945 does not export: `makeUser` with its setup and cleanup scripts, `hostBlock`, `startHub`, `approveHostAsks`, and the process-tree stop. These are copied without comments and close in this folder's own `afterAll`. The `HostSide`, `Relay` and stand-in `Provider` come from `../1945/helpers.ts`, and that module's own `afterAll` closes them.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| AC1 `#1945.5592231a`: the sudo password you type at the prompt of `deep host run` reaches neither the record, a log, the agent nor the channel | `root-plan.test.ts`, same title | none named |
| AC2 `#1945.a62d8bc1`: a root plan's script changed by one byte… is refused before anything runs as root… | `root-plan.test.ts`, same title | `root-plan-runs-agent-path` |
| AC2 `#1945.a62d8bc1`: the planted `deep` that runs the script from the agent's path runs the changed script and fails the judge | `root-plan.test.ts`, same title | runs the plant itself |

The twin is the last case in the table, so the run that produces `BASE-RUN.txt` also produces `TWINS-RUN.txt`. Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Wait ratchet

The helpers here have no fixed waits. Four waits in the copy changed form:

- `startHub`'s ready timer only bounds the wait for the ready line or the hub's exit, so it carries a `// deadline:` marker.
- The stop loop now uses #65's `within`, which waits for the hub's exit and gathers its process tree on each poll.
- `approveHostAsks` now polls the record with #65's `waitFor` every second until an ask is due, in place of a `setInterval`. It keeps the original's two-second wait and its rules for which asks it answers.
- The wait for the provider's first request is now #65's `waitFor`.

## Run

This needs the Lima VM `deep-fedora` running.

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1945-redraft-1582a
```
