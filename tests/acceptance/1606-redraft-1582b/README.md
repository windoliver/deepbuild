# #1606's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/1606/` (README, `helpers.ts`, `channels.test.ts`, BASE-FAILURE.txt), the helpers it builds on (`../16`, `../65`), `tests/acceptance/65/fixtures/providers.ts`, `packages/channels/chat/` as the base has it and the plant list in `packages/hub/src/plant.ts`. Nothing of #1582's implementation was read.

## The dispute

`channels.test.ts` checks where the chat channel's token lives and goes, through the shipped chat package against #65's stand-in chat provider, which reads the token from the `Authorization` header. Once #1582 moves chat to its real provider, the tests fail on the channel's protocol rather than on the token's handling. This redraft keeps the world, the steps, the IDs and the expected places, and installs chat's base code as a package of its own.

## How it runs

`helpers.ts` re-exports `../1606/helpers.ts` and replaces `channelWorld` and `cleanup`: the same provider, `channels.json` at the same mode, the original's exported `hubWorld`, then `deep install` of `channelPackage('chat')` from `../65-redraft-1582b/channels.ts`: the base's `packages/channels/chat/index.ts` byte for byte with its own `deepbuild.json` (`acceptance/1582b-channel-chat`). The planted hub runs inside the test file, as the original's does.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1606-redraft-1582b
```

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `channels.test.ts` AC2 `#1606.692cab52`, the file holds a handle, the store the value, a call carries it | `channels.test.ts`, same title | none named |
| `channels.test.ts` AC3 `#1606.8cb3635c`, 0640 and 0604 refused naming the file and its mode | `channels.test.ts`, same title | none named |
| `channels.test.ts` AC4 `#1606.701685ed`, no form of the token after a send | `channels.test.ts`, same title | none named |
| `channels.test.ts` AC4, the hub that logs the header fails naming the hub's log | `channels.test.ts`, same title | `logs-channel-header` (hub), run in the test itself |

## Decisions

- The settings file is written through `hubWorld`'s `files` hook, as the original's `channelWorld` does, so the hub reads it at its first start.
- AC3's 10 s after the hub starts on a readable file is a bounded wait for a provider call carrying the token (`within` from 1606's helpers), not a sleep; it ends early if one comes, and the same findings follow.
