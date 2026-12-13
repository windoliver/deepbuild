# Blind redraft a of #3252's `surfaces.test.ts`, which #1582 disputes

Written blind at base `f982cff48a`. I read the redraft brief, issues #1582, #1855 and #3252, #3252's README, `helpers.ts` and `surfaces.test.ts`, the shared fixture channels in `../65-redraft-1582a`, and `AGENTS.md`. I read no code of #1582's implementation.

## The dispute

`withChannel` installs the shipped `packages/channels/paseo` against #65's stand-in relay. At the base they speak the same made-up protocol. #1582 moves the shipped paseo channel to a paseo plugin route and makes it a chat-kind channel rather than a device. So on a #1582 hub, the relay is never called and the case fails before it reads a hold length. #1582 does not change the hold, the receipt or the channel summary that the case reads.

## What the redraft changes

`helpers.ts` contains `withChannel` with one change: it installs `channelPackage('paseo', …)` from `../65-redraft-1582a`. That package is the base's paseo channel, byte for byte, with an `acceptance/` id of its own. The redraft waits for the relay's first call with #65's `within` instead of a sleep loop. Everything else in `surfaces.test.ts` is imported from `../3252/helpers.ts` unchanged.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `surfaces.test.ts`: `#3252.509d46ea` the receipt, the announced line and the channel's summary of one 30 s hold read the same number | `surfaces.test.ts`, same title | `receipt-prints-ten` |
| `surfaces.test.ts`: `#3252.509d46ea` a planted receipt that prints 10 under a 30 s setting (`receipt-prints-ten`) fails, naming the receipt | `surfaces.test.ts`, same title | runs the plant itself, `DEEP_HUB_PLANT=receipt-prints-ten` |

Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Run

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/3252-redraft-1582a
```

The twin is the second case, so the same run that produces `BASE-RUN.txt` also produces `TWINS-RUN.txt`.
