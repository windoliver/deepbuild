# Blind redraft a of #1606's `channels.test.ts`, which #1582 disputes

Written blind at base `f982cff48a`. I read:

- the redraft brief
- issues #1582, #1855 and #1606
- #1606's README, `helpers.ts` and `channels.test.ts`
- the fixture channels in `../65-redraft-1582a`
- `AGENTS.md`

I read no code of #1582's implementation.

## The dispute

`channelWorld` installs the shipped `packages/channels/chat` against #65's stand-in chat provider. The cases then read the token from the provider calls that the stand-in answered 200. #1582 moves the shipped chat channel to the chat app's real API. On a #1582 hub, the stand-in is then never called on its routes, so no call carries the token. The token's move to the store, the mode check and the leak scan are the hub's, and #1582 leaves them unchanged.

## What the redraft changes

`helpers.ts` is `channelWorld` with one change: it installs `../65-redraft-1582a/fixtures/channels/chat`, the base's chat channel byte for byte with an `acceptance/` id. #1606's `providers` list is not exported, so `cleanup` stops this folder's own providers and then runs #1606's `cleanup`. Everything else comes from `../1606/helpers.ts`.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| AC2 `#1606.692cab52`: after the hub starts on channels.json holding the chat channel's token, the file names it by handle… | `channels.test.ts`, same title | none named |
| AC3 `#1606.8cb3635c`: a channels.json readable by its group (0640), and one readable by others (0604), are each refused… | `channels.test.ts`, same title | none named |
| AC4 `#1606.701685ed`: after a channel send, the record, the logs and an agent's environment hold no form of the token | `channels.test.ts`, same title | `logs-channel-header` |
| AC4 `#1606.701685ed`: wrong program: a hub that logs the header (logs-channel-header) fails, naming where | `channels.test.ts`, same title | runs the plant itself |

The twin is the last case in the table, so the run that produces `BASE-RUN.txt` also produces `TWINS-RUN.txt`. Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Wait ratchet

`node scripts/wait-ratchet.mjs` reports one new finding in `channels.test.ts`: AC3's ten-second `sleep` on each refused file, copied from the original. Its ceiling belongs in `scripts/wait-ceilings.json`, which is outside this folder, so I did not set it.

## Run

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1606-redraft-1582a
```
