# Blind redraft a of #65's cases that #1582 disputes

Written blind at base `f982cff48a` from the redraft brief, issues #1582, #1855 and #65, #65's README, `helpers.ts`, `fixtures/providers.ts` and the disputed files, the `redraft-1579`, `redraft-1579-ac11` and `redraft-1580` folders, `packages/channels/{paseo,chat,email,text}/index.ts`, `packages/extension-host/src/index.ts` (`packageDigest`), `packages/hub/src/channels.ts` and `plant.ts`, the lane rules in `scripts/lanes-lists.mjs`, and `AGENTS.md`. No code of #1582's implementation was read.

## The dispute

At the base, the four shipped channel packages speak the same made-up provider protocol as #65's stand-in providers (`POST /messages`, `GET /answers`), and paseo's channel is a device that passes the phone's signature on. #1582 moves the shipped packages to real provider APIs (the chat app's, the mail service's and the text service's real APIs, and a paseo plugin route), and paseo's channel stops being a device. So every case below that installs a shipped package fails on a #1582 hub because of the protocol, not because of what it tests. The hub's behavior for a channel of each kind is unchanged.

## What the redraft changes

Each case keeps its world, its steps, its ids, the criterion IDs in its title, and its expected values. Only the package it installs changes. Instead of `packages/channels/<name>`, it installs a package of its own from `fixtures/channels/<name>`:

- `index.ts.fixture` is a byte copy of `packages/channels/<name>/index.ts` at `f982cff48a`.
- The package's `deepbuild.json` has the id `acceptance/channel-<name>-1582a`, and it registers the same channel name and kind as the base package (paseo stays `kind: 'device'`).
- `channels.ts` copies the package into a temp folder, renames `index.ts.fixture` to `index.ts`, and writes the digest from `packageDigest`.

`helpers.ts` calls #65's own `world` with `channels: []`. It starts the same stand-in providers and passes their settings and routes through `extra` and `routes`, in the order #65's world writes them. Then it installs each fixture package with #65's `install` and waits for each one's first provider call, as #65's world does. Everything else is imported from `../65/...`.

## Cases

| Disputed file and case | Redraft file and case | Wrong program it still fails on |
|---|---|---|
| `answers.test.ts` AC2: an approve from your linked chat account on an authority ask is refused… | `answers.test.ts`, same title | none named |
| `answers.test.ts` AC3: the same approve with no signature counts as nothing… | `answers.test.ts`, same title | none named |
| `budgets.test.ts` AC9: through a real hub, an ask raised while chat is connected reaches chat's provider within 10 s | `budgets.test.ts`, same title (timed) | none named; INCONCLUSIVE off the reference Mac, as the original |
| `proofs.test.ts` AC5: a chat answer naming an account the hub holds no link for is refused… | `proofs.test.ts`, same title | `DEEP_HUB_PLANT=trusts-channel-proof` |
| `proofs.test.ts` AC8: "I did it" by email, with no device key and no account link, is refused… | `proofs.test.ts`, same title | none named |
| `routes.test.ts` AC6: the cards every channel carried… hold no token, no diff and no evidence hash | `routes.test.ts`, same title | none named |
| `routes.test.ts` AC7: an urgent authority ask unseen on the phone reaches chat only after its 5-minute wait | `routes.test.ts`, same title | none named |
| `routes.test.ts` AC7: at 23:00 inside quiet hours… | `routes.test.ts`, same title | none named |
| `routes.test.ts` AC14: on chat, the authority ask raised first arrives view only… | `routes.test.ts`, same title | `DEEP_HUB_PLANT=buttons-for-authority` |
| `sends.test.ts` AC11: a send to chat that fails leaves the ask open… | `sends.test.ts`, same title | `DEEP_HUB_PLANT=closes-on-failed-send` |
| `sends.test.ts` AC12: once the chat provider reports a second client… | `sends.test.ts`, same title | `DEEP_HUB_PLANT=takes-turns-at-token` |
| `sends.test.ts` AC13: the phone silent for 2 minutes… | `sends.test.ts`, same title | `DEEP_HUB_PLANT=reconnects-every-channel` |
| `redraft-1580/answers.test.ts` AC3: the phone's signed approve of a held permission request… | `redraft-1580/answers.test.ts`, same title | none named |
| `redraft-1579-ac11/sends.test.ts` AC11: answered in the app while chat's card is in flight… | `redraft-1579-ac11/sends.test.ts`, same title | `DEEP_HUB_PLANT=live-buttons-after-answer` |
| `redraft-1579-ac11/sends.test.ts` AC11: a press on chat's card after its ask closed… | `redraft-1579-ac11/sends.test.ts`, same title | `press-after-close-counts` (a `lines.json` source twin, not a hub plant) |
| `redraft-1579/answers.test.ts` AC1: a choice answered on the paired phone is closed on chat, email and text… | `redraft-1579/answers.test.ts`, same title | none named |
| `redraft-1579/answers.test.ts` AC10: B on the phone, then C in the app 2 s later… | `redraft-1579/answers.test.ts`, same title | `DEEP_HUB_PLANT=last-writer-wins` |
| `redraft-1579/proof.test.ts` AC1 AC2 AC3: a task finished on the phone… | `redraft-1579/proof.test.ts`, same title | none named |
| `redraft-1579/proofs.test.ts` AC5: an answer marked as signed by the paired phone with another key's signature… | `redraft-1579/proofs.test.ts`, same title | `DEEP_HUB_PLANT=trusts-channel-proof` |
| `redraft-1579/proofs.test.ts` AC15: unpaired on the trusted path… | `redraft-1579/proofs.test.ts`, same title | `DEEP_HUB_PLANT=keeps-unpaired-key` |
| `redraft-1579/proofs.test.ts` AC16 ×3: replayed to a second hub, signed 11 minutes ago, card changed on the way | `redraft-1579/proofs.test.ts`, same titles | none named |

## Left to #1582, not redrafted

- `routes.test.ts` AC8, "every text message is the item's link alone". This is about the shipped text channel's own provider behavior, so #1582 proves it on a real account.
- `answers.test.ts` AC3's real-phone case. It is not disputed, and it reads BLOCKED at the base too.
- `budgets.test.ts`'s `benchmarks/channels.mjs` case. It is not disputed.

## Decisions

- The real providers are not named in these files. The text says "the chat app's real API" and so on.
- No file here has a fixed wait, so `node scripts/wait-ratchet.mjs` names none of them. Each sleep in the originals' steps became a wait for an event, and the window stays the same length:
  - **Nothing should happen in the window.** This covers a refused answer counting, chat getting an item early, calls after a conflict, a closed ask, chat resending, and a press changing a closed card. These cases wait through #65's `within` for that unwanted state, for the original's number of seconds. They then make the original's checks.
  - **Waits for the session's reply.** `settledWithin` in `helpers.ts` waits for the reply through #65's `within`, bounded by the original's time.
  - **AC10's "C in the app 2 s later".** C is still sent 2 s after B. That gap is now a bounded wait for a second answer, which no hub should record before C.
  - **AC13's 5 s after the phone goes silent.** This is now a bounded wait for chat to be sent a card twice.
- `press-after-close-counts` is a `lines.json` source twin. Running it means editing source outside these folders, so it is recorded as not run.

## At the base

`BASE-RUN.txt` has the run at the base: 21 cases PASS, the budget case reads INCONCLUSIVE, and the Proof (`redraft-1579/proof.test.ts`) FAILs. The budget case reads INCONCLUSIVE because this machine is not a reference Mac. The Proof's check is not run again within 60 s of the phone's "I did it". I ran the original `65/redraft-1579/proof.test.ts`, which uses the shipped packages, once at the same base, and it fails at the same step. So that failure comes from the base, not from this redraft. It is listed here and not proven.

## Run

```sh
DEEP_LEASE_WAIT=180 scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH DEEP_LEASE_WAIT=180 scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence -p deep-show
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 --no-file-parallelism --root tests/acceptance/65-redraft-1582a
```

To run a twin, set `DEEP_HUB_PLANT=<name>` and filter to its case with `-t`. `BASE-RUN.txt` and `TWINS-RUN.txt` hold the runs.
