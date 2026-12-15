# Blind redraft a of #1583's `channel.test.ts`, which #1582 disputes

Written blind at base `f982cff48a`. I read:

- the redraft brief
- issues #1582, #1855 and #1583
- #1583's README, `helpers.ts`, `judge.ts`, `texts.ts` and `channel.test.ts`
- the fixture channels in `../65-redraft-1582a`
- `AGENTS.md`

I read no code of #1582's implementation.

## The dispute

#1583's `world` installs the shipped `packages/channels/paseo` against #65's stand-in relay, and then reads the cards that relay got. The phone's signed answers go back through the same relay. #1582 moves the shipped paseo channel to a paseo plugin route and stops it passing signatures on, so on a #1582 hub the relay gets no card and the hub gets no signature. The escapes, the card hash and the stored bytes are what these cases check, and those are the hub's, which #1582 leaves unchanged.

## What the redraft changes

`helpers.ts` is #1583's `world`, with its `seed`, which is not exported. It makes one change: it installs `../65-redraft-1582a/fixtures/channels/paseo`, which is the base's paseo channel byte for byte with an `acceptance/` id. Its `cleanup` stops its own relays and then runs #1583's. `channel.test.ts` imports `judge.ts`, `texts.ts` and the rest from `../1583` unchanged.

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| AC5 `#1583.69ea36be`: the summary the paseo relay got for a question holding a zero-width space… shows each as its escape | `channel.test.ts`, same title | the merge base before #1583 |
| AC5 `#1583.69ea36be`: the card hash covers the text as shown… | `channel.test.ts`, same title | the merge base before #1583 |
| AC1 `#1583.f0f56109`: on a channel's card, an option holding each of the three characters shows it as its escape… | `channel.test.ts`, same title | the merge base before #1583 |
| AC1 `#1583.f0f56109`: a link's target holding each of the three characters shows it as its escape in a channel's summary | `channel.test.ts`, same title | the merge base before #1583 |
| AC1 `#1583.f0f56109`: deep inbox prints an option, a question and a link's target… | `channel.test.ts`, same title | a `deep inbox` that prints raw, as the original README names |
| AC4 `#1583.e10b90b9`: a channel's card and deep inbox show a plain question… as they were raised | `channel.test.ts`, same title | a hub that escapes beyond the marked set, as the original README names |
| AC3 `#1583.89af5457`: each ask's question and options, read back from the hub's record… | `channel.test.ts`, same title | an asks core that writes escapes, as the original README names |

The suite's one twin, `card-draws-raw`, is for `app.test.ts`, not for `channel.test.ts`. No case here names a `DEEP_HUB_PLANT` or a planted package, so there is no twin to run. Nothing here is a shipped channel's own provider behavior, so nothing is left to #1582.

## Run

```sh
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1583-redraft-1582a
```
