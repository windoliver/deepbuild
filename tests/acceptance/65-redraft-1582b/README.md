# #65's disputed channel cases, redraft b for #1582

Written blind at base `f982cff48a` from the brief, the suite folders under `tests/acceptance/65/` (README, `helpers.ts`, `fixtures/providers.ts`, the disputed test files, `twins.json`, `redraft-1579/`, `redraft-1580/`, `redraft-1579-ac11/`), `packages/channels/{paseo,chat,email,text}/` as the base has them, `packages/extension-host/src/host.ts` (`deep.registerChannel`), `packages/hub/src/plant.ts` and `scripts/lanes-lists.mjs`. Nothing of #1582's implementation was read.

## The dispute

#1582 moves the four shipped channel packages from the stand-in provider protocol (`POST /messages`, `GET /answers`) to their real providers. #65's tests install those packages against the stand-in in `fixtures/providers.ts`, so once they move, the tests fail for a reason that is no longer about the hub. This redraft keeps each disputed case's world, steps, IDs, titles' criterion IDs and expected values and changes only how a channel reaches a provider: it installs a channel package of its own, `fixtures/<name>/`, which is the base's `packages/channels/<name>/index.ts` byte for byte (kept as `index.ts.fixture` and renamed in the temp copy, so the comment ratchet doesn't count its header) with its own `deepbuild.json` (`acceptance/1582b-channel-<name>`, digest by `packageDigest` of the copy), registering the same channel name and kind as the base did.

## How it runs

`helpers.ts` re-exports `../65/helpers.ts` and replaces `world` and `cleanup`: the world starts the same providers with the same settings (chat's token, email's `to`, text's `to`), hands them to 65's world as `extra` channels so its routes stay the default order, and installs `channelPackage(kind)` from `channels.ts` in place of `packages/channels/<kind>`. `channels.ts` is shared by the other `*-redraft-1582b` folders. Everything else, the hub, the asks core, the sandbox, the phone and the app, is #65's.

```
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/65-redraft-1582b
```

A twin: the same command with `DEEP_HUB_PLANT=<name>` set, as #65's README says.

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `answers.test.ts` AC2, an approve from your linked chat account is refused | `answers.test.ts`, same title | none named |
| `answers.test.ts` AC3, the approve with no signature counts as nothing | `answers.test.ts`, same title | none named |
| `budgets.test.ts` AC9, through a real hub chat's provider gets the ask within 10 s | `budgets.test.ts`, same title | none named; INCONCLUSIVE off the reference Mac or under load, as the original |
| `proofs.test.ts` AC5, a chat answer naming an unheld account | `proofs.test.ts`, same title | `trusts-channel-proof` |
| `proofs.test.ts` AC8, "I did it" by email is refused | `proofs.test.ts`, same title | none named |
| `routes.test.ts` AC6, no token, diff or evidence hash | `routes.test.ts`, same title | none named |
| `routes.test.ts` AC7 ×2, urgent moves on after 5 minutes; quiet hours | `routes.test.ts`, same titles | none named |
| `routes.test.ts` AC14, authority on chat view only, choice answerable and first | `routes.test.ts`, same title | `buttons-for-authority` |
| `routes.test.ts` AC8, every text message is the item's link alone | not redrafted: left to #1582 | provider behavior of the shipped text channel |
| `sends.test.ts` AC11, a failed chat send leaves the ask open | `sends.test.ts`, same title | `closes-on-failed-send` |
| `sends.test.ts` AC12, a second client on the token | `sends.test.ts`, same title | `takes-turns-at-token` |
| `sends.test.ts` AC13, the phone silent for 2 minutes | `sends.test.ts`, same title | `reconnects-every-channel` |
| `redraft-1580/answers.test.ts` AC3, the phone's signed approve | `redraft-1580/answers.test.ts`, same title | none named |
| `redraft-1579-ac11/sends.test.ts` AC11, the card in flight | `redraft-1579-ac11/sends.test.ts`, same title | `live-buttons-after-answer` |
| `redraft-1579-ac11/sends.test.ts` AC11, a press after close | `redraft-1579-ac11/sends.test.ts`, same title | `press-after-close-counts` (a line twin, not run here) |
| `redraft-1579/answers.test.ts` AC1, closed everywhere within 10 s | `redraft-1579/answers.test.ts`, same title | none named |
| `redraft-1579/answers.test.ts` AC10, B then C | `redraft-1579/answers.test.ts`, same title | `last-writer-wins` |
| `redraft-1579/proof.test.ts` the Proof, AC1 AC2 AC3 | `redraft-1579/proof.test.ts`, same title | none named |
| `redraft-1579/proofs.test.ts` AC5, a forged signature | `redraft-1579/proofs.test.ts`, same title | `trusts-channel-proof` |
| `redraft-1579/proofs.test.ts` AC15, the unpaired phone | `redraft-1579/proofs.test.ts`, same title | `keeps-unpaired-key` |
| `redraft-1579/proofs.test.ts` AC16 ×3, replayed, stale, changed card | `redraft-1579/proofs.test.ts`, same titles | none named |

## Decisions

- **AC8's text-only case** is about the shipped text channel's own provider behavior, so it is #1582's to prove on its real provider and is not redrafted onto a fixture.
- **Left as they are**, as the brief says: `answers.test.ts`'s AC3 case on the real phone (BLOCKED at base too) and `budgets.test.ts`'s `benchmarks/channels.mjs` case.
- **AC9's budget message** names the fixture packages (`acceptance/1582b-channel-*`) where the original named `packages/channels/*`, since that is what this run installs.
- **`press-after-close-counts`** is a line twin (a source overlay through `scripts/proof-runs.mjs`), not a `DEEP_HUB_PLANT` value, so `TWINS-RUN.txt` lists it as not run.
- **One copy of the base code** serves every `*-redraft-1582b` folder: they import `channels.ts` from here rather than carry four more copies each.
- **Waits are for events, not time** (the wait ratchet gives a new file none). A check that something does not happen keeps its window as a bound on a wait for that thing: `within` from `../65/helpers.ts` ends early if it comes, and the case's own assertions follow unchanged. A held line's reply is waited for with `settledWithin`, bounded as the original's race was. After chat's card closes, the press case waits for no send of it to be in flight, where the original slept 2 s. AC13 waits for the hub's first call to the silent relay to go unanswered, where the original slept 5 s.
- **AC10's "C in the app 2 s later"** has the app answer C once the record holds B as the paseo channel's answer (`channel.answered`, `data.channel` paseo, `data.answer` B), where the original slept until 2 s after the phone sent B. The 2 s existed so that B is wholly recorded first, and that is now what the case waits for. The record's `ask.answered` alone is too early: the base appends it, then `channel.answered`, whose contract says it names the channel so a later answer is refused naming it, and a C sent between the two is refused "in the app" rather than naming paseo (seen once at the base, Dec 9, 21:04 grant). On the last-writer-wins hub, C is still appended after B and the case fails as before.
- **The Proof fails at base**, on this redraft and on the original alike (the check isn't run again within a minute of the phone's "I did it"; `BASE-RUN.txt`). It is kept as the original has it: the failure is the base's, not the channels'.
