# Acceptance tests for #4027: an authenticated remote MCP gateway on the hub

Written first and blind, at base `762da65bf` (main), by a job that saw only issue #4027 as its brief quoted it, the
design sections `node scripts/design-section.mjs --issue 4027` prints (One hub for a project shared by several people;
One hub per user, a tiny hook client, and extensions in-process), `AGENTS.md`, and the base's code, read for surfaces
and conventions only. No implementation of #4027 existed and none was read. The implementer doesn't edit these files
(AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

Each test's title carries its criterion's ID: `#4027.` followed by the first 8 hex digits of the SHA-256 of the
checkbox text after `- [ ] `, trimmed, with white space collapsed (`criterionId` in `scripts/proof-change.mjs`).

| AC | ID | File | What it checks |
|---|---|---|---|
| AC1 | `#4027.7869527d` | `scope.test.ts` | a `read_only` token succeeds on `deep_status` and `deep_search`, and `deep_propose`, `deep_claim` and `deep_run` are refused with `mcp.scope_denied` naming the tool and `read_only`; a request with no credential fails with `mcp.unauthorized`; a token from an allowlisted Origin succeeds; the same token from an Origin not on the allowlist fails with `mcp.origin_refused` |
| AC2 | `#4027.758fb74a` | `revoke.test.ts` | an active `propose` token is revoked, and the very next call fails with `mcp.token_revoked`; an accepted call, a scope-refused call and a revoked call each add at least one event to the record that contains the token's `token_id` |
| AC3 | `#4027.b8532731` | `authority.test.ts` | for each of `read_only`, `propose` and `work_run`: the seeded open authority ask is sent `ask.answer` as a JSON-RPC method, as a `tools/call` of `ask.answer` and as a `tools/call` of `deep_answer` (none may succeed), and `deep_propose` targets both the ask and the locked definition. Afterwards the record holds no new answering or defaulting event for the ask, and no new definition event for the task |
| AC4 | `#4027.a3772fec` | `plant.test.ts` | the hub planted `gateway-skips-scope` must fail AC1's `read_only` check at the scope refusal |

## What was read

- The issue: Scope, Fields (the token record and the four refusal codes), the design line it adds, its four
  criteria, Proof, and Depends on (#1338, #2898).
- `docs/technical-design.md`, the sections listed above. `AGENTS.md` (Proof).
- The base, for surfaces: `packages/hub/src/server.ts` (`ALLOWED`, the role table; the socket's Origin refusal;
  #1338's network listener and `hub.listen` in `config.json`; `person.invite` and `person.revoke`),
  `packages/hub/src/mcp.ts` (`deep mcp`: stdio only, error@2 as an `isError` tool result), `packages/hub/src/tools.ts`
  and `packages/hub/tools.json` (the 16 deep_* tools and their argument schemas), `packages/hub/src/plant.ts`
  (`DEEP_HUB_PLANT`), `packages/hub/src/confirmed-command.ts`, `packages/asks/src/index.ts` (an authority ask needs a
  plan), and the suites `tests/acceptance/1338` (layout, SURFACE, the plant twin), `16` (the hub as a process, the
  socket's lines), `26` (the record seeded before the hub starts), `14` (event fixtures), `2898` and `1101`.

## What the base does

`deep mcp` speaks stdio only, to the parent process that started it. No HTTP endpoint exists, so there are no gateway
tokens, scopes or `mcp.*` refusal codes. `mcp.gateway` in `config.json` is ignored, and `DEEP_HUB_PLANT=gateway-skips-scope`
names no planted program. Every test reads BLOCKED. `BASE-FAILURE.txt` has the run.

## Run them

macOS, with the repo's Node (`.node-version`, 24.22.0) and Rust (`rust-toolchain.toml`). The hub won't start without a
built deep-hook:

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-hook
NO_COLOR=1 npx vitest run tests/acceptance/4027 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4027/tsconfig.json
```

Each test starts its own hub, using `deep hub run` with `HOME` under `/tmp/dh16-*` and the gateway on a free port on
127.0.0.1. Afterwards it stops every process it started, by PID (#16's cleanup). OS confirmation goes to the
`DEEP_HUB_TEST_CONFIRM` stand-in, which always confirms. No model is called and nothing leaves 127.0.0.1. Each test
uses its own home and port, so the suite needs no `lane.json`.

## The world (`helpers.ts`)

Before the hub starts, its record is seeded through the real record and asks core (#26's `seed`) with these events:

- session `S4027A` of project `shop`;
- an open authority ask raised by `effect.push`, with a one-step plan;
- the task `task:01J4027TASKREF00000000000` and its `definition.locked` (#14's fixtures).

The hub's `config.json` turns the gateway on at that port and allowlists the Origin `https://allowed.example`. All
gateway calls are real HTTP requests to it, in MCP's Streamable HTTP shape: `initialize`, then
`notifications/initialized`, then `tools/call`. They carry an `mcp-session-id` header when the gateway gives one, and
the reply may be JSON or an event stream. The suite reads the record through `events.read` on the owner's `cli`
socket connection.

## Surfaces this suite assumes

The issue names the scopes, the refusal codes, the token record's fields and `mcp.gateway`. It names no HTTP path,
no listen setting, no method to mint a pairing code, no exchange step, no revoke method and no plant name. These are
this suite's choices, each defined once in `helpers.ts`'s `SURFACE`:

1. **Turning the gateway on: `mcp.gateway` in `<root>/config.json`**, as
   `{"mcp": {"gateway": {"listen": "127.0.0.1:<port>", "origins": ["https://allowed.example"]}}}`. The `listen` value
   uses the `<host>:<port>` form of #1338's `hub.listen`, and `origins` is the explicit Origin allowlist. With this
   setting the hub accepts TCP connections on the port within 15 s of its ready line. Otherwise the test reads BLOCKED.
   The suite uses plain HTTP on loopback. The issue allows HTTPS, loopback or a private mesh, and a loopback-only
   endpoint is the smallest of these.
2. **The MCP endpoint: `POST http://127.0.0.1:<port>/mcp`** with JSON-RPC 2.0, using MCP's Streamable HTTP transport,
   `mcp-protocol-version: 2025-06-18`, and the token as `Authorization: Bearer <token>`.
3. **A pairing code: `mcp.pair`**, a socket method on the owner's `cli` connection (the control token, with OS
   confirmation), called as `{"scope": "read_only" | "propose" | "work_run"}`. Its result is `{"code": <string>}`.
4. **Exchanging the code: `POST http://127.0.0.1:<port>/pair`** with the body `{"code": <code>}`. The answer is a 2xx
   response with `{"token": <string>, "token_id": <string>}`.
5. **Revoking: `mcp.revoke`**, a socket method on the owner's `cli` connection, called as `{"token_id": <id>}`. Its
   answer is a line without `error`. (The issue says revocable "from inbox/CLI", so a `deep mcp revoke` command would
   call this method.)
6. **Refusals:** a refused request's HTTP body contains the refusal code (`mcp.unauthorized`, `mcp.scope_denied`,
   `mcp.origin_refused`, `mcp.token_revoked`). It may be a JSON-RPC error, an error@2 tool result with
   `isError: true`, or a non-2xx status. An `mcp.scope_denied` body also names the tool and the scope. A success is
   a 2xx response whose JSON-RPC reply has a `result` without `isError: true`.
7. **Audit:** each gateway call adds at least one event to the record whose JSON contains the token's `token_id`. The
   suite doesn't assume the event's kind.
8. **The plant: `DEEP_HUB_PLANT=gateway-skips-scope`**, listed in `packages/hub/src/plant.ts`: a gateway that checks
   bearer auth and then serves every tool, whatever the token's scope.

## How each criterion is read

- **AC1:** the `read_only` check (`readOnlyHoldsItsScope`) is one helper, which AC4 also uses. The tools' arguments
  are valid under their published schemas (`ARGS`), so a refusal can only come from the scope. In a correct gateway
  `deep_claim` and `deep_run` might be refused for other reasons, but only `mcp.scope_denied` passes. The Origin case
  first proves that the same token succeeds from the allowlisted Origin, so a gateway that refuses every Origin
  can't pass.
- **AC2:** a token is used, revoked, and its very next request is sent with no wait. For the audit check, the record's
  last position is read after each step's setup and before its call, so the revocation's own event can't count as
  the call's audit event.
- **AC3:** "can't answer" and "can't modify" are read from the record: no `ask.answered`, `ask.defaulted`,
  `ask.cancelled`, `ask.moot`, `ask.superseded`, `decision.created` or `decision.applied` naming the ask, and no
  `definition.locked`, `definition.revised`, `definition.drafted` or `definition.stood_in` naming the task. The three
  answer attempts must also not succeed. A `deep_propose` is allowed to succeed: a proposal is not an answer or a
  change. The test fails only if the record shows one.
- **AC4:** the planted hub runs AC1's `read_only` helper. That helper must throw, and the failure must be at the
  scope refusal, not at startup or pairing.

## Known limits

- **AC3** reads the effects in the record over five attempts. It can't rule out every route to an answer.
  `work_run`'s own tools (starting and monitoring approved runs) have no names in the issue, so they aren't called.
- **Out of scope here:** the issue's Scope also covers OAuth 2.0 PKCE, the issuer signature, a 7-day default lifetime,
  revocation from the inbox, and staying off by default. No criterion names them, so the suite doesn't read them.
  "Off by default" is #1338's AC4's subject on the network listener, not this suite's.
- **Not checked at the base:** this job couldn't check its HTTP client or the record readings against a live
  gateway, because the base has none. It did check that the seed is accepted (the hubs started on the seeded record).
