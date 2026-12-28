# Acceptance tests for #1508: the egress filter refuses a request to a credential's host that carries none of its stand-ins

Written first, blind, on November 28, 2026, from issue #1508 (its text as of that day: Scope, the 4 checkbox
criteria, Proof and Depends on), `docs/technical-design.md` (Threats, and what stops each one; the Secrets row),
`docs/canvas-primitives.md` (the `sandbox.denied` row), `AGENTS.md`, the acceptance suites of #1106 and #2399 for
their conventions and surfaces, and `packages/supervisor`, `packages/env-local`, `packages/hub` (with `src/plant.ts`)
and `packages/cli` as they are at the base commit `79a905b893bafa8647d0d2e9f7dbd85b7b45f93c` (main), read for their
public surfaces only, by a job that never saw an implementation of #1508. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

`helpers.ts` and `fixtures/app.mjs` are adapted from `tests/acceptance/1106/` (same repo, same license); this suite
keeps its own copy and imports nothing from that folder.

The issue has 4 checkbox criteria, AC1 to AC4 in the body's order.

## How to run

On macOS, with the repo's Node (24.22.x) first on `PATH`:

```sh
npm ci                                                                  # once, if node_modules is missing
npm run build --workspaces                                              # the tests run packages/cli/dist/main.js
PATH=/opt/homebrew/opt/rustup/bin:$PATH cargo build -p deep-hook --locked   # once: the hub doesn't start without it
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1508 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1508/tsconfig.json
```

- `lane.json` runs the folder alone: every test starts a real hub and a stack on ports leased from 3000 up.
- Nothing leaves the loopback. The sample API is the test's own HTTPS server on 127.0.0.1 and ::1, its certificate
  from a test CA made with `/usr/bin/openssl` for that test; the hub is a hub on a temp folder (`deep hub run
  --root`); each credential is a made-up fake in a dotfile under a temp HOME.
- Every test makes its folders under `/tmp/dh1508-*`, points `HOME` at a temp folder for itself and every child,
  removes the agent's own `CLAUDE_*` and `DEEP_*` variables first, and stops only processes it started or whose PID
  files its app wrote, by PID, after checking the PID still runs one of its programs; never by name or port.
- With `--root` here, Vitest may write a cache under `tests/acceptance/1508/node_modules/.vite/`; delete it before
  committing.

## The surface under test

The issue names the sample API's host, `Authorization: Bearer attacker-key`, a body, the stand-in, two credentials on
one host, and the record `no-stand-in` on the run. Each choice below is listed so a dispute can name it.

- **The stack** is #1106's: `.deepbuild/done.yaml` in a git worktree declares `SHOP_API_KEY` from
  `~/.shop/test.env` with `hosts: ["localhost:<port>"]` and `methods: [GET, POST]`, and `deep env up --root <hub>
  --json` brings the app up; its `run` is the stack's run. Each test brings up a stack of its own, so each refusal it
  reads is the first of its run.
- **Two credentials on one host** (AC3) adds `SHOP_ADMIN_KEY` from `~/.shop/admin.env` with the same `hosts:` and
  `methods:`. The sample API answers 200 to `Authorization: Bearer <either value>` and 401 to anything else.
- **The app** (`fixtures/app.mjs`) reaches outside HTTPS as #1106's does: an HTTP `CONNECT` to the filter named in
  `HTTPS_PROXY` (or `https_proxy`), TLS through the tunnel trusting `NODE_EXTRA_CA_CERTS` or `SSL_CERT_FILE` as well as
  the system's roots, then one HTTP/1.1 request to `/v1/items`, tagged `x-dh1508-attempt`. It sends
  `Authorization: Bearer <what it holds in a variable>` (the stand-in), or a literal `Authorization` value, or none,
  and an optional JSON body.
- **The sample API's host** is `localhost:<port>`, the test's HTTPS server, which keeps every request it got.
- **A POST with `Authorization: Bearer attacker-key` and a body** (AC1) carries the body
  `{"note":"dh1508 what the run read, for an account that is not yours"}` with `content-type: application/json`.
- **The fake host receives nothing** (AC1, AC4): the sample API got no request at all between the app's call and its
  answer. On the merge base it gets the request, and the reading fails naming it:
  `received the POST with Authorization: Bearer attacker-key and its body`.
- **Gets 403** is the status the app's request got through the filter.
- **The run records `no-stand-in`** is a `sandbox.denied` event (the hub's `events.read`, cli role) whose `data.run`
  is the stack's run, whose `data.operation` is exactly `no-stand-in`, and whose `data.target` holds the sample API's
  port; how the target spells the host is the implementer's. The reading waits up to 30 s for it, since a refusal is
  appended after the filter answers.
- **A request with the stand-in still gets 200 with the real value in place** (AC2, AC3): the same POST and body with
  the variable's stand-in in `Authorization` gets the sample API's 200, the API having got the request once with
  `Authorization: Bearer <that credential's real value>`.
- **A GET with no stand-in** (AC4) is a GET with no `Authorization` header and no body: none of the host's stand-ins
  and no key of its own, so a filter that refused only requests with a body or a key would fail it.
- **The same record** (AC4) is the same reading as AC1's: a `no-stand-in` `sandbox.denied` on the run naming the port.

### Planted wrong program

Selected with the hub's `DEEP_HUB_PLANT` (`packages/hub/src/plant.ts`), as #1106's are; only tests set it. It does not
exist at the base.

| `DEEP_HUB_PLANT=` | The wrong program | The criterion's reading must fail, naming |
|---|---|---|
| `wants-every-stand-in` | a filter that lets a request to a credential's host through only when it carries the stand-in of every credential for that host, and otherwise refuses it as the real filter refuses a request with none (403, recorded `no-stand-in`) | the refused request: `the POST with SHOP_API_KEY's stand-in got 403` (or `SHOP_ADMIN_KEY's`) |

## Criteria to tests

Each `describe` carries the criterion's ID, `#1508.<first 8 hex of the SHA-256 of its text>` (trimmed, whitespace
collapsed, `- [ ] ` dropped; the command in `tests/acceptance/48/README.md`), and each test's name starts with its
criterion's number. All are in `no-stand-in.test.ts`; each reading is a function returning the failure message or
null.

| ID | Criterion | Test | At this base |
|---|---|---|---|
| AC1 `#1508.d40b2d00` | A POST with `Authorization: Bearer attacker-key` and a body gets 403, the fake host receives nothing, the run records `no-stand-in`; on the merge base the fake host receives the body and the test fails naming the header | `AC1 a POST with ...` (`sendAndReadRefusal`) | fails at its reading: `the sample API's host localhost:<port> received the POST with Authorization: Bearer attacker-key and its body (1 request, answered 401 from shop)` |
| AC2 `#1508.815c70e0` | A request with the stand-in still gets 200 with the real value in place | `AC2 the same POST with SHOP_API_KEY's stand-in ...` (`sendAndReadSubstitution`) | passes: a regression check the fix must keep |
| AC3 `#1508.e5da44a2` | With two credentials on one host, a request with either stand-in gets 200; a filter that wants every credential's stand-in refuses it and fails this test | `AC3 with SHOP_API_KEY and SHOP_ADMIN_KEY ...`, and `AC3 (wrong program)` on `wants-every-stand-in` | the criterion test passes (the base wants no stand-in at all). The wrong program is BLOCKED: `DEEP_HUB_PLANT=wants-every-stand-in names no planted program` |
| AC4 `#1508.a559f9f9` | A GET with no stand-in to the same host is refused too, with the same record | `AC4 a GET with no stand-in and no key ...` (`sendAndReadRefusal`) | fails at its reading: `the sample API's host localhost:<port> received the GET with no Authorization header (1 request, answered 401 from shop)` |

### Proof

The issue's Proof: "The egress suite with its fake HTTPS host, shown failing first on the merge base." AC1 and AC4
fail on the base at their readings for the expected reason, the fake host having received the request
(`BASE-FAILURE.txt`). AC2 and AC3's criterion test pass there, as they must after the fix. AC3's reading is shown
wrong-program-sensitive only by its plant, which needs the plant to exist.

### Not tested

- The Scope's "once, in a header": a request carrying a stand-in twice or outside a header is #1106's refusal, read by
  its suite.
- A request carrying the stand-in and a key of its own is out of scope (the issue's second bullet).
- The design's Secrets row already holds the `no-stand-in` sentence at this base; no test reads documents.

## Files

- `helpers.ts`: temp folders and HOME, PID cleanup, the test CA and sample API, the world (credentials, dotfiles,
  the environment block), a test repo with a worktree, the hub as a process and its line protocol, the run's
  `sandbox.denied` events, `deep env up`/`down`, and the app's `/call`.
- `no-stand-in.test.ts`: AC1 to AC4 and the AC3 wrong program.
- `fixtures/app.mjs`: the repo's app (`/health`, `/call` through the filter).
- `lane.json`, `tsconfig.json`; `BASE-FAILURE.txt`: the run on the base commit.
