# Acceptance tests for #4028: resumable SSE and signed webhook streams on the remote MCP gateway

Written first and blind, at base `5a45d96cc` (main), by a job that saw only issue #4028 as its brief quoted it, the
design sections `node scripts/design-section.mjs --issue 4028` prints (One hub for a project shared by several people;
One hub per user, a tiny hook client, and extensions in-process), `AGENTS.md`, and the base's code, read for surfaces
and conventions only. No implementation of #4028 existed and none was read. The implementer doesn't edit these files
(AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

Each test's title carries its criterion's ID: `#4028.` followed by the first 8 hex digits of the SHA-256 of the
checkbox text after `- [ ] `, trimmed, with white space collapsed (`criterionId` in `scripts/proof-change.mjs`).

| AC | ID | File | What it checks |
|---|---|---|---|
| AC1 | `#4028.fe27218e` | `resume.test.ts` | 50 seeded asks stream from `after_seq=0`; the client cuts at the 50th, takes its `seq`, and disconnects; the hub stops, 200 more asks are appended to `ledger.db`, the hub starts again on the same home; the client resumes with `after_seq` = that `seq` and must receive asks 51..250 in exact order, none dropped, none duplicated (nothing from 1..50 again), each `seq` rising strictly past `after_seq` |
| AC2 | `#4028.e1cba00f` | `webhook.test.ts` | every delivery to a real local receiver carries `x-deep-signature: sha256=<HMAC-SHA256 of the raw body under the shared secret>`; a 15 s lease delivers an ask opened within it and nothing opened 3 s after it lapsed; `http://169.254.169.254/latest/meta-data/` is refused with `webhook.ssrf_refused` though it is on the allowlist and the loopback test switch is on; `lease_s` 3601 is refused with `webhook.lease_over_cap` while 3600 to the receiver is accepted |
| AC3 | `#4028.54fcd86e` | `scrub.test.ts` | an ask whose question holds a planted gitleaks `github-pat` key (`ghp_` and 36 letters and digits, new each run) is written unscrubbed into `ledger.db`; the SSE stream and a webhook each deliver that ask, and neither the SSE bytes nor any delivery's headers and body hold the key's 36 characters |
| AC4 | `#4028.695e56dc` | `plant.test.ts` | the hub planted `stream-memory-buffer` runs AC1's check, which must fail on its own assertions, not read BLOCKED |

## What was read

- The issue: Scope, Fields (the subscription record and the two refusal codes), what it can never do, the design line
  it adds, its four criteria, Proof, and Depends on (#4027).
- `docs/technical-design.md`, the sections above. `AGENTS.md` (Proof).
- The base, for surfaces: `packages/hub/src/gateway.ts` and `gateway-tokens.ts` (#4027's gateway: `/mcp`, `/pair`,
  bearer tokens kept in `gateway-tokens.json`, so a token outlives a hub restart), `packages/hub/src/mcp-operations.ts`
  (`deep_propose` raises an ask whose question carries the proposed change), `packages/hub/src/plant.ts`
  (`DEEP_HUB_PLANT`), `packages/evidence/src/scrub.ts` and `patterns.ts` (the hub's scrubber: gitleaks rules), and the
  suites `tests/acceptance/4027` (gateway, pairing, SURFACE, plant twin), `16` (the hub as a process, cleanup by PID),
  `26` (seeding `ledger.db` through the real record and asks core) and `scripts/lanes-lists.mjs`.

## What the base does

The gateway serves `/mcp` and `/pair` only and answers every other path 404. No SSE stream, no webhook subscription,
no `webhook.*` refusal code and no `stream-memory-buffer` plant exist. Every test reads BLOCKED.

## Run them

With the repo's Node (`.node-version`) and Rust (`rust-toolchain.toml`). The hub won't start without a built
deep-hook:

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-hook
NO_COLOR=1 npx vitest run tests/acceptance/4028 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4028/tsconfig.json
```

Each test starts its own hub (`deep hub run`, `HOME` under `/tmp/dh16-*`, the gateway on a free port of 127.0.0.1) and
its own webhook receiver on another, and stops every process it started by PID (#16's cleanup). No model is called and
nothing leaves 127.0.0.1. Since every test has its own home and ports, the suite needs no `lane.json`:
`scripts/lanes-lists.mjs` reads a lane file only as `"alone": true`, and nothing here is shared.

## The world (`helpers.ts`)

Before a hub starts, `ledger.db` is seeded through the real record and asks core (#26's `seed`): `session.start` of
`S4028A` in project `shop`, then choice asks raised one at a time, each question carrying a marker `[m4028:<n>]`, so
log order is marker order. Events for AC1 are made the simplest real way: asks 1..50 before the first start, and asks
51..250 appended the same way while the hub is stopped between its two runs. That restart is the criterion's own,
and a stream that kept events in memory has none of 51..250 after it. AC2's live events come from `deep_propose`
through the gateway with a `propose` token, which opens an ask in the owner's inbox.

## Surfaces this suite assumes

The issue names `after_seq`, the subscription fields (`kinds`, `after_seq`, `target`, `lease_s`), the cap of 3,600 s,
HMAC-SHA256, the two refusal codes and the four event kinds. It names no path, kind spelling, header, allowlist
setting, test switch or plant name. These are this suite's choices, each once in `helpers.ts`'s `SURFACE`:

1. **SSE: `GET /events?after_seq=<n>&kinds=<k,...>`** on the gateway with `Authorization: Bearer <token>` (a
   `read_only` token), answered `text/event-stream`; each event's `data:` is JSON whose `seq` is its log position.
2. **Event kinds:** `verdict`, `ask.opened`, `session.state`, `work_run.milestone`. The tests subscribe to
   `ask.opened` alone, so one ask is one event.
3. **Webhooks: `POST /subscriptions`** with a bearer token and `{kinds, after_seq, target, lease_s, secret}`, the
   client choosing the shared secret; acceptance is a 2xx with `{sub_id}`, a refusal a body holding its code.
   Deliveries are POSTs whose `x-deep-signature` is `sha256=` and the hex HMAC-SHA256 of the raw body.
4. **The allowlist: `mcp.gateway.webhooks.allow`** in `config.json`, a list of target origins or URLs.
5. **The local-test switch: `DEEP_HUB_TEST_WEBHOOK_LOOPBACK=1`** in the hub's environment lets a loopback `http://`
   target through. Every hub here runs with it, so the metadata refusal passes only if the hub refuses link-local
   targets whatever the switch and the allowlist say.
6. **The plant: `DEEP_HUB_PLANT=stream-memory-buffer`**, a stream served from a 100-item in-memory buffer.

## Known limits

- AC1 takes `after_seq` as the `seq` of the event carrying the 50th ask, not the literal 50, since other events share
  the log; the 200 events are 200 asks, not a mix of the four kinds.
- AC2's lease test is timed: 15 s lease, a delivery expected by 12 s, the second ask opened 3 s after the lease and
  watched for 8 s. Under heavy load a slow first delivery reads as a failure.
- Verdicts, session-state and work-run milestones aren't produced; the scrubber is checked on one gitleaks rule.
- Not checked at the base: this job ran nothing (no build was allowed), so neither the HTTP clients nor the seed's
  second pass on a stopped hub's record were tried against a live hub.
