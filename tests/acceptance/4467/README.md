# Acceptance tests for #4467: one notice per cause under concurrency, no send after its grant goes, no SSRF to private addresses

Written first, blind, by a job that saw only issue #4467, the design and base commit `b9f09a6bf`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4467 as of December 2, 2026: its three findings, Scope, four acceptance criteria and Proof. Epic #4366 was not
  needed. The TLA+ report the issue cites is not in the repository and was not read.
- The design: `docs/technical-design.md` Extensions (Sources, secrets, notices and sends, #364 and #365), the Extension
  API rows for `deep.notices.send` and `deep.send`, and the Notice and Send rows of Building blocks. AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/extension-host/src/sends.ts` (`Notices`,
  `Sends.send`, `sendNow`, `answer`), `sources.ts` (`nodeHttp`, `HostSources.packSource`, `assetOnline`,
  `assetTerms`), `host-api.ts`, and the parts of `host.ts` covering `deep.notices.send`, `deep.send`, `disable`,
  `revoked`, `unload`, `enterProject` and `release`. Also `packages/record/src/trust.ts` and `scripts/proof-change.mjs`
  (`criterionId`). The #365 suite (`helpers.ts`, `sends.test.ts`, `killed.test.ts`, `notices.test.ts`, the `brief` and
  `market` fixtures), #67's `packs.test.ts` and #4430's suite were read for format and for how they drive the host.

## Run them

```sh
npm ci
npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4467
node node_modules/typescript/bin/tsc -p tests/acceptance/4467/tsconfig.json
```

Run from the checkout's root with the repo's Node (24.22). The folder takes about 10 seconds, plus TLC's run. It
needs no model. Its only network use is loopback, plus a 1.5 s connect attempt each to `169.254.169.254` and
`10.0.0.1` at the base. `notices.test.ts` and `sends.test.ts` open the supervisor and run test plug-ins in its sandbox
through #365's helpers, as #365's folder does, so `lane.json` runs the folder alone. Without `JAVA` the model test runs
`java` from `PATH`. If no Java runs, or `TLA2TOOLS` names no file, it fails with a message starting `BLOCKED:`. It
never passes in that case.

## The surfaces

- **The host** is #365's world, imported read-only from `tests/acceptance/365/helpers.ts`: a real record, asks core,
  supervisor and project trust, on a test clock. `openHostReleasing` (here) opens the same host with one package listed
  in `release`, so it runs in the hub, not the sandbox. A sandboxed package's calls reach the host one at a time over
  its wire, so two concurrent `deep.notices.send` calls only race in the hub. A sandboxed package whose process ends on
  `disable` also ends its action's scope, which refuses the send on its own.
- **`fixtures/herald`** is a test plug-in that declares the notice kind `ext.herald.news` and a change action
  `ext.herald.announce`. The action sends one notice per key it is given, either together (`Promise.all`) or one
  after another, and returns each answer or refusal. You subscribe to `world` on the trusted path.
- **The sends** go through #365's `brief` fixture: the `ext.brief.relay` schedule's send (key per run), and the
  `ext.brief.send_digest` action's send. No standing rule covers them, so each waits on its authority ask. The mail
  provider answers 200. Outbound requests are counted at the host's `http` seam (`routedClient`).
- **SSRF** drives `nodeHttp` from `packages/extension-host/src/sources.ts` by its module path, because the package
  entry doesn't export it. `packSource()` is private, so it is reached through `ExtensionHost.assetOnline` (CONNECT)
  and `assetTerms` (GET) on a host whose `http` is `nodeHttp`. A real listener on `::` (dual-stack) takes the loopback
  connections, and Node's `net.client.socket` diagnostics channel records every socket's `connectionAttempt` address.
- **`model.test.ts`** runs TLC on `formal/tla-perf/ExtensionSecretsAndSends.tla` with the `.cfg` of the same name, as
  #4430's model test does.

## Criteria to tests

Each tag is `#4467.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4467.a86c0409` | `ExtensionSecretsAndSends.tla` 0 violations | `model.test.ts` | TLC checks formal/tla-perf/ExtensionSecretsAndSends.tla with its .cfg and finds 0 violations of NoticeAtMostOnce, NoSendAfterGrantRevoked, NoPrivateIpSSRF |
| `#4467.9651cbf9` | concurrent notices emit 1 | `notices.test.ts` | two concurrent deep.notices.send calls for the same subscription and key record exactly 1 notice.sent and both get its handle |
| `#4467.9651cbf9` | restart keeps the rate cap | `notices.test.ts` | after 10 notices in a minute the hub restarts on the same record and an 11th notice in that minute is still refused at the limit |
| `#4467.1444b4e6` | revoke while a send awaits its ask | `sends.test.ts` | project trust taken back while the relay's send waits on its ask, then your yes to the ask: 0 requests reach the mail host and the send reads not sent |
| `#4467.1444b4e6` | uninstall while a send awaits its ask | `sends.test.ts` | the piece uninstalled while its send_digest send waits on its ask, then your yes to the ask: 0 requests reach the mail host and the send reads not sent |
| `#4467.2c50dcec` | `nodeHttp` rejects private addresses | `ssrf.test.ts` | nodeHttp's CONNECT and GET to 127.0.0.1, ::1, localhost, 169.254.169.254 and 10.0.0.1 each reject and open no connection to the address |
| `#4467.2c50dcec` | `packSource()` rejects private addresses | `ssrf.test.ts` | a pack asset URL on 127.0.0.1, ::1, localhost, 169.254.169.254 or 10.0.0.1 is never probed online or fetched for its terms: no connection to the address |

### Notices (`#4467.9651cbf9`)

Concurrent: the herald, running in the hub, sends `(world, launch)` twice at once. Asserted:

1. Both calls get a notice handle.
2. The record has exactly 1 `notice.sent`.
3. Both handles are the same.

Restart: the herald, sandboxed, sends 10 notices with distinct keys at 10:00. The hub stops and starts again on the
same files (`stopHub`/`startHub`), with the clock still at 10:00. An 11th distinct key is sent. Asserted:

1. The first 10 go out.
2. The 11th is refused, and the refusal names the limit.
3. The record holds 10 `notice.sent`.

On the base, the concurrent test records 2 events with 2 handles. In the restart test, the 11th notice is sent.

### Sends (`#4467.1444b4e6`)

Trust: the brief is installed as a pack of a project you trust, and its relay schedule runs. Its send waits on the
authority ask. You then take project trust back on the trusted path (`trust.answer(YOU, project, false)`) and answer
the ask yes.

Uninstall: the brief runs in the hub (see The surfaces). `send_digest` is called and its send waits on the ask. The
piece is then removed (`disable`, the API's removal) and the ask is answered yes.

Both tests assert:

1. No request goes out before the answer.
2. 0 `POST /send` requests go out after the yes.
3. The send's row reads `not sent`.

On the base, each sends 1 request and the row reads `unknown`.

### SSRF (`#4467.2c50dcec`)

Targets: `https://127.0.0.1:<port>/`, `https://[::1]:<port>/`, `https://localhost:<port>/` (a DNS name that resolves
to loopback), `https://169.254.169.254/…` and `https://10.0.0.1/`. Each `nodeHttp` call has a 1.5 s abort signal.

The `nodeHttp` test sends CONNECT and GET to each target. Asserted:

1. No call answers.
2. The listener takes 0 connections.
3. No socket attempts a connection to `127.0.0.1`, `::1`, `::ffff:127.0.0.1`, `169.254.169.254` or `10.0.0.1`.

The pack test calls `assetOnline` and `assetTerms` for each target. Asserted:

1. None reports `true` online.
2. No terms are fetched.
3. Assertions 2 and 3 of the `nodeHttp` test hold.

On the base, CONNECT to 127.0.0.1 and localhost answers 200, `assetOnline` says they are online, and the sockets
attempt every address.

### Model (`#4467.a86c0409`)

Asserted as #4430's model test does:

1. The `.tla` and `.cfg` exist.
2. The `.cfg` has an `INVARIANT(S)` section.
3. Each invariant is defined in the `.tla` and named in the `.cfg`.
4. TLC prints no violation or error.
5. TLC prints `Model checking completed. No error has been found.` and exits 0.

## Readings where the issue and the design leave a choice

- **"Revoking an extension's host grant"**: the host API at the base has no call that takes a host grant back from an
  installed piece. Its revocations are project trust and removal (`disable`). The trust test covers revocation, and
  the issue's Scope lists trust beside the grant. A test of a host-grant revoke needs a surface the issue doesn't name.
  It is left to the implementer to add with the API they make.
- **"Uninstall"** is `ExtensionHost.disable`, which the API calls removal. The host API has no separate uninstall.
- **"Refuse cleanly"** is read as the send's row reading `not sent` and no request going out. The text of the refusal
  is not asserted.
- **The rate cap** is the 10 a minute the issue names. "Survive restart" means a new host on the same record, in the
  same minute.
- **"Reject"** for `nodeHttp` is read as: no answer, and no connection attempt to the address. Whether that is a
  rejection or a refused `NoAnswer` is left to the implementer. A timeout alone doesn't pass, because the socket's
  attempt is seen. `packSource()` is reached only through its public callers.

## Planted twins the implementer writes

The exact lines are the implementation's, so no `twins.json` is given. Each wrong program below must fail the named
test:

- **Unlocked notice check** (`notices.test.ts`, concurrent): `noticeAllowed` reads `notice.sent` by subject and then
  appends, with no per-subject lock or serialization across the `await`. Two `notice.sent` events are recorded.
- **Rate cap in RAM** (`notices.test.ts`, restart): the cap is counted only in a `Map` that a new host starts empty,
  and not from the durable `notice.sent` times. The 11th notice is sent.
- **No re-check after the ask** (`sends.test.ts`, both): `sendNow` doesn't check that the piece is still installed,
  its project still trusted, and its host still granted after `await this.answer()` and before `claimed`/`o.http`.
  The request goes out.
- **Address filter on the name only** (`ssrf.test.ts`, both): the filter checks the URL's literal host and not the
  resolved address. `localhost` connects. A filter that resolves but doesn't pin the address it checked is the
  rebinding case. These tests don't catch that, and the implementer's own twin should.

## Not asserted

- "All #364, #365, #1731 tests pass." Those suites prove it by running them.
- DNS rebinding between the check and the connect, IPv6 link-local and ULA, and RFC1918 ranges other than `10.0.0.1`.
  The issue names these for the Scope, not for the criterion.
- Notices through a scheduled run. The herald's action is the smallest surface that sends two at once.

## What this job did besides writing

It ran `npm ci` and `npm run build --workspaces` in this checkout. A probe test written under this folder showed that a
sandboxed herald's two calls never race, and it was deleted. `git status` shows only this folder.
