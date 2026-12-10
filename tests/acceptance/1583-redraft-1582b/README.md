# #1583's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, `tests/acceptance/1583/` (README, `helpers.ts`, `judge.ts`, `texts.ts`, `channel.test.ts`, `twins.json`, `twins/card-draws-raw/`, `lane.json`), the helpers it builds on (`../16`, `../34`, `../65`, `../65/redraft-1579`), `tests/acceptance/65/fixtures/providers.ts` and `packages/channels/paseo/` as the base has it. Nothing of #1582's implementation was read.

## The dispute

`channel.test.ts` reads how hidden characters and plain text reach a channel's card, through the shipped paseo package against #65's stand-in relay. Once #1582 moves paseo to its real provider, the tests fail on the channel's protocol rather than on the escapes. This redraft keeps the world, the asks, the steps, the IDs and the expected escapes and bytes, and installs paseo's base code as a package of its own.

## How it runs

`helpers.ts` re-exports `../1583/helpers.ts` and replaces `world` and `cleanup`. The world is the original's, step for step (the asks seeded with the same keys, `#1583 <name>`, the relay, `channels.json`, the hub, the phone paired), except that it installs `channelPackage('paseo')` from `../65-redraft-1582b/channels.ts`: the base's `packages/channels/paseo/index.ts` byte for byte with its own `deepbuild.json` (`acceptance/1582b-channel-paseo`, kind `device`). The judges (`judge.ts`) and the texts (`texts.ts`) are the original's.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/1583-redraft-1582b
```

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `channel.test.ts` AC5 `#1583.69ea36be`, a channel's summary shows each escape | `channel.test.ts`, same title | none named |
| `channel.test.ts` AC5, the card hash covers the text as shown | `channel.test.ts`, same title | none named |
| `channel.test.ts` AC1 `#1583.f0f56109`, an option's characters on a channel's card | `channel.test.ts`, same title | none named here; the twin `card-draws-raw` is the app's card, judged by `app.test.ts`, which is not disputed |
| `channel.test.ts` AC1, a link's target in a channel's summary | `channel.test.ts`, same title | as above |
| `channel.test.ts` AC1, `deep inbox` prints each escape | `channel.test.ts`, same title | as above |
| `channel.test.ts` AC4 `#1583.e10b90b9`, plain text unchanged | `channel.test.ts`, same title | none named |
| `channel.test.ts` AC3 `#1583.89af5457`, the stored ask byte-equal | `channel.test.ts`, same title | none named |

## Decisions

- The original's world is private to its helpers, so it is repeated here with only the install changed.
- `card-draws-raw` is a line twin of the app (`crates/deep-app/src/plain.rs`), not a hub plant, and no case in `channel.test.ts` runs the app, so this folder has no twin to run and no `TWINS-RUN.txt`.
