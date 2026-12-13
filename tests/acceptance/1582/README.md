# Acceptance tests for #1582: the paseo channel meets the real paseo, and the chat, email and text channels their real providers

Written blind, from the issue, the design and base commit `f982cff48a` (origin/main, December 9, 2026). Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: issue #1582 (Scope, its six criteria, Proof, its one comment) and the folded-in #1855 (Scope, criteria, Proof), as of December 9, 2026; `node scripts/design-section.mjs --issue 1582`; in `docs/technical-design.md` the Decided row "The first channels" and the Channel paragraph of "More blocks: the runner, sends, work and channels"; `AGENTS.md`; the job's surface brief (below); the suites `tests/acceptance/65` (README, `helpers.ts`, `kit.test.ts`, `answers.test.ts`, the planted channel), `55` (README, `helpers.ts`'s real daemon, `real.test.ts`, `env.ts`) and `3428` (README, `real.test.ts`); at base, `packages/channels/*/index.ts`, `packages/conformance/src/slots/channel.ts`, `packages/hub/src/channels.ts` (`ctx()`, `draw()`), `packages/asks/sources.json`'s `may_answer`, and the 0.17.6 `@getpaseo/client` (`DaemonClient.invokePluginRpc`, `observePluginRpc`, `createHostClient`), `@getpaseo/protocol` (`plugin.rpc.*` messages), `@getpaseo/server` (`server-id`, `readLocalCredentialForTarget`) and `@getpaseo/cli` (`daemon pair`) packages, installed in a scratch folder. The base run below started real 0.17.6 daemons through this suite's own `Daemon`: each listened, took DeepBuild's plugin from `packages/paseo` as running, and answered the app client's `needs_you.items` subscription with `Plugin deepbuild does not contribute subscription needs_you.items`.

## Criteria

| ID | Criterion | Tests | Planted twin |
| --- | --- | --- | --- |
| `#1582.e443e5d4` AC1 | On the pinned paseo and a real phone, an open ask shows in paseo's app, and a choice answered there reaches the session once | `paseo.test.ts`: the choice in paseo's app through `needs_you.items`, answered through `needs_you.answer`, taken once; the phone run (live) | a second `needs_you.answer` on the same thread must not be taken or counted |
| `#1582.115d3cf5` AC2 | An authority ask there has no answer control and names the trusted path. A planted channel that marks it answerable fails, naming the ask | `paseo.test.ts`: the hub's item for the paseo channel; the item in paseo's app, and its answer not taken | `fixtures/device-paseo`: a paseo channel registered as a device; the check fails naming the ask |
| `#1582.4f59451d` AC3 | A replay of the recorded run passes the kit with no phone, and a planted route name fails, naming it | `kit.test.ts`: the shipped paseo channel on `fixtures/channel/paseo.json` with no network | the shipped paseo channel with `/needs-you` renamed `/needs-them` fails, naming `POST /needs-them` |
| `#1582.e09064eb` AC4 | A channel call answered with a redirect is refused, naming the host. The merge base follows it | `redirect.test.ts` | the merge base: its `ctx.fetch` follows the 302 and the target gets a request |
| `#1582.211f34c8` AC5 | On a real account of each provider, an ask reaches the chat app, a mailbox and a phone number through the shipped channels; a choice answered in the chat app reaches the session once, and the text message carries only the link (from #1855) | `live.test.ts` (live) | none planted; a person's answer, counted once |
| `#1582.675b55bd` AC6 | A replay of each recorded run passes channel@1's kit with no network; a planted channel that posts to `/messages` gets no acknowledgement from the recorded provider and is recorded stalled, naming the provider (from #1855) | `kit.test.ts`: the shipped chat, email and text channels on `slack.json`, `resend.json`, `twilio.json` | a `/messages` channel declaring each of `paseo`, `slack`, `resend`, `twilio` fails as stalled, naming the provider and `POST /messages` |

IDs: `#1582.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed, whitespace collapsed (`scripts/proof-change.mjs`, `criterionId`).

## Run

```sh
npm ci && scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1582 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1582/tsconfig.json
```

- Node 24 or newer (type stripping), on macOS. `kit.test.ts` needs neither a build nor paseo. `redirect.test.ts` and the first AC2 test start a hub (#65's `world()`).
- **The daemon tests** (AC1's first, AC2's second and third) need a real paseo at the pinned version: `npm i --prefix <dir> @getpaseo/cli@0.17.6` (no account), then `DEEP_PASEO_CLI=<dir>/node_modules/.bin/paseo` on the command above. Missing, they read `BLOCKED`, never a skip. Each starts `paseo daemon run` with HOME the hub's test home (`<tmp>/h`), a free port on 127.0.0.1, the relay off, plugins on and `PASEO_SERVER_ID` set; installs DeepBuild's plugin from `packages/paseo` as #55's suite does; and opens a client as paseo's app does (`@getpaseo/client` from the same `<dir>`, `clientType: 'mobile'`, the daemon's local credential).
- `lane.json` runs the folder alone: hubs, a real daemon and live waits.

## Live runs

Both read `BLOCKED` without their opt-in, never PASS and never a skip.

- **AC1's phone run**: `DEEP_PASEO_PHONE=1` with `DEEP_PASEO_CLI`. The daemon starts with its relay on, and the test prints `paseo daemon pair --relay`'s link and QR. Pair paseo's app on your phone with it, open DeepBuild's Needs you and answer the printed question with "Plain files", once. It waits `DEEP_PASEO_PHONE_WAIT` minutes (15). Record the phone for the issue's Proof.
- **AC5's provider run**: `DEEP_CHANNEL_LIVE=1` with `DEEP_SLACK_TOKEN` (a bot token), `DEEP_SLACK_CHANNEL` (a channel ID the bot is in), `DEEP_SLACK_USER` (your Slack user ID, linked with `channel.link`), `DEEP_RESEND_KEY`, `DEEP_RESEND_FROM`, `DEEP_RESEND_TO`, `DEEP_TWILIO_SID`, `DEEP_TWILIO_TOKEN`, `DEEP_TWILIO_FROM`, `DEEP_TWILIO_TO`. The test reads each provider's own API for what arrived (Slack `conversations.replies`, Resend `GET /emails/<id>`, Twilio `GET Messages/<sid>.json`), then prints the question: reply `files` in Slack's thread. It waits `DEEP_CHANNEL_LIVE_WAIT` minutes (15).

## The surface (from the brief)

- `ctx.fetch` never follows a redirect: a 3xx is refused, the call throws, the target gets no request, and the hub's stderr has `deep hub: channel <name>: refused a redirect from <api origin> to <target host>`.
- channel@1's kit: a fill may declare `provider` (`paseo`, `slack`, `resend`, `twilio`); `runKit` replays `packages/conformance/fixtures/channel/<provider>.json` with no network; a call the recorded run didn't answer gets 404 and no acknowledgement, and the case fails saying the send is recorded stalled, naming the provider and the route.
- The paseo channel registers `kind: 'chat'`, `provider: 'paseo'`; its authority items are `answerable: 'view'`, `options: []`, summary ending `(answer in the app or on your paired phone)`. Its provider is DeepBuild's paseo plugin, listening on the `paseo` entry's loopback `api`: `POST /needs-you`, `GET /needs-you/answers`. In paseo's apps (plugin `deepbuild`): subscription `needs_you.items` (`{items}` events), invoke `needs_you.answer` `{thread_key, option, revision}` → `{taken: true}` or `{taken: false, reason}`; a taken answer's account is the daemon's server ID.
- chat → Slack (`/api/chat.postMessage`, `conversations.replies`), email → Resend (`/emails`), text → Twilio (`/2010-04-01/Accounts/<user>/Messages.json`, form body, Basic auth), each `secret` in `channels.json`.

## Readings

- **"Reaches the session once"** is read in the hub's record: one `ask.answered` for the ask and one `channel.answered` from the channel by the linked account (`proof: account_link`), with a second answer to the same thread not taken. An ask raised by a running agent is #65's ground, not changed here.
- **"A planted channel that marks it answerable"** is a paseo channel registered as a device (`fixtures/device-paseo`), which the hub draws with answer controls; the test's view-only check must fail on what paseo's app then shows, naming the ask.
- **"Naming the host"**: the target is `localhost:<port>`, the api `http://127.0.0.1:<port>`; the line may name the target with or without its port.
- **AC3's planted route** renames the shipped channel's delivery route through its `ctx`, so the shipped code runs unchanged with one route name planted.
- **No network** in a replay: `globalThis.fetch` and `net.Socket.prototype.connect` refuse and record any call while `runKit` runs; none may happen.

## Run at the base

`BASE-FAILURE.txt`: every test fails or reads BLOCKED for the expected reason. `TWINS-RUN.txt`: what this job could run of the twins at the base.
