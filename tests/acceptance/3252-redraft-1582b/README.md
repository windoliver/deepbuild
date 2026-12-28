# #3252's disputed channel case, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/3252/` (README, REDRAFT.md, `helpers.ts`, `surfaces.test.ts`, `lane.json`), the helpers it builds on (`../1101/helpers.ts`, `../16/helpers.ts`), `tests/acceptance/65/fixtures/providers.ts` and `packages/channels/paseo/` as the base has it. Nothing of #1582's implementation was read.

## The dispute

`surfaces.test.ts` reads a hold's length on three surfaces, one of them the summary the paseo channel sends its provider. It installs the shipped `packages/channels/paseo` against #65's stand-in relay, so once #1582 moves paseo to its real provider, the test fails on the channel's protocol rather than on the hold. This redraft keeps the world, the steps, the ID and the expected 30 s, and installs paseo's base code as a package of its own.

## How it runs

`helpers.ts` re-exports `../3252/helpers.ts` and replaces `withChannel` and `cleanup`: the same relay, `channels.json`, hub restart and phone pairing, then `deep install` of `channelPackage('paseo')` (from `../65-redraft-1582b/channels.ts`: the base's `packages/channels/paseo/index.ts` byte for byte with its own `deepbuild.json`, `acceptance/1582b-channel-paseo`, same channel name and kind `device`). The planted receipt runs inside the test file, as the original's does.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/3252-redraft-1582b
```

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `surfaces.test.ts` AC6 `#3252.509d46ea`, the receipt, the announced line and the channel's summary read the same number | `surfaces.test.ts`, same title | none named |
| `surfaces.test.ts` AC6, the planted receipt that prints 10 fails naming the receipt | `surfaces.test.ts`, same title | `receipt-prints-ten` (hub), run in the test itself |

## Decisions

- The pairing call the original makes through its own private helper is made here through `control` from `../16/helpers.ts`, the same connection the original's helper opens.
- The wait for the channel's first call is `waitFor` from `../65/helpers.ts`, 60 s as the original, BLOCKED when it times out as the original.
