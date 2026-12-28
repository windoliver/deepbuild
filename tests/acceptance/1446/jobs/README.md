# #1446 acceptance tests, part J: image-model jobs on a real hub

Blind tests for windoliver/deepbuild#1446 (generation jobs on a model you serve: an image model on vLLM or a hosted
image API, run through deep_job, each picture kept by hash), written from the issue, its design sections, the owner's
surface brief and the base commit `fe5c2e690b` only. No implementation of #1446 existed anywhere this job could read.

## What was read

- The issue's body (scope, fields, nine criteria, proof); its one comment is an outside suggestion and was not used.
- `node scripts/design-section.mjs --issue 1446`: Generation job (with its As built for #125); Blocks for extensions
  that do real work (Source and reading, Secret, the Runner bullet with `images@1`); Blocks for work on your other
  machines (GPUs on hosts, Exposure).
- At the base, for surfaces and harness only: `packages/jobs/meshgen` (its `drawing` kind, params and output checks),
  `packages/hub/src/trusted-actions.ts` (`extension.install`), `held.ts` (`DEEP_HUB_TEST_SECRETS` and the secret
  key `deepbuild/<extension>/<name>`), `plant.ts` (an unknown `DEEP_HUB_PLANT` stops the hub), `confirm.ts`, the
  `job.ended@3`, `lease.acquired@4` and `lease.released@2` schemas, and the suites 1944 (README, helpers, the
  `served.ts.fixture` package code), 125/jobs (world, meshgen install, deep_job, paid asks), 1923 (`deep mcp`, joins),
  325 (world, hub socket, record, `deep inbox answer`) and 1915 (`encodePng`).

## Criteria

IDs are `#1446.` and the first 8 hex of SHA-256 of each checkbox's text, trimmed and whitespace collapsed
(`scripts/proof-change.mjs`'s `criterionId`). Every test's name starts `AC<n> #1446.<id>`.

| AC | ID | Part | File | Tests | Planted twin (`DEEP_HUB_PLANT`) |
| --- | --- | --- | --- | --- | --- |
| AC1 | #1446.059cab05 | A (`../agents/`) | | | |
| AC2 | #1446.3ae33311 | J | `ac2-https.test.ts` | the https drawing ends done by hash with made_by filled and no form of the key anywhere; a redirect to another host ends BLOCKED naming it | none named |
| AC3 | #1446.a201e11e | J | `ac3-down.test.ts` | endpoint down: BLOCKED naming the model, no picture kept; the planted twin | images-placeholder-on-down |
| AC4 | #1446.f493dc9e | J | `ac4-answers.test.ts` | not_png, wrong_size, over_max_bytes, flat each refused naming the case, nothing kept; the planted twin, naming each case | images-stores-any |
| AC5 | #1446.7e42fa94 | J | `ac5-calls.test.ts` | two requests with one key make one call; with `concurrent: 1` two keys never overlap at the fixture; the planted twin | images-unbounded |
| AC6 | #1446.1c6e523a | J | `ac6-qualify.test.ts` | a fixed-picture model and a model that times out each fail qualification at install naming `images@1` and the case, are never listed, and run no job | none named |
| AC7 | #1446.9d9f919d | J | `ac7-cost.test.ts` | a served model records GPU-hours under the local GPU lease; a hosted model's paid drawing is held with no call, then records USD per picture | none named |
| AC8 | #1446.5e2d2824 | J | `ac8-plain-http.test.ts` | `http://192.0.2.10:8000/v1` refused at install naming the address, never listed, while plain http on 127.0.0.1 installs | none named |
| AC9 | #1446.314aed33 | B (`../budget/`) | | | |

`twins.json` maps each criterion's ID to its planted programs. A planted test passes only when its judge finds the
failure the twin must cause; a world that can't start (the base lists no such plant) fails it, never passes it.

## How to run

```sh
npm ci --ignore-scripts
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-hook    # the hub doesn't start without it
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1446/jobs \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1446/jobs/tsconfig.json
```

Needs `openssl` on `PATH` (the TLS fixture's CA). Each world is a real hub (`deep hub run`) in a temp home made by
325's `makeWorld`, with `DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_SECRETS` (a file outside the home), `DEEP_HUB_PLANT`
for a twin and `NODE_EXTRA_CA_CERTS` (the fixture's CA) for an https world; a copy of `packages/jobs/meshgen`
installed first; the test model packages installed with the cli role's `extension.install`; deep_job through `deep
mcp` (1923's client). The fixtures are servers in the test process on 127.0.0.1. No real key, model or network host
outside loopback is used: 192.0.2.10 is a documentation address nothing answers on.

## Surfaces invented beyond the brief (mine)

- **The fixture** answers `POST /v1/images/generations` only (404 otherwise), 401 when a key is set and the request's
  `Authorization` isn't `Bearer <key>`, and a 307 with `Location` when told to redirect. Its picture is an opaque RGBA
  PNG of the size asked, in diagonal stripes of two colours taken from SHA-256 of the prompt, seed and size. It logs
  each call's start, end, method, path, query, raw body, whether it was authorized, the SHA-256 of the picture bytes it
  answered, and how many calls were open when it started (its overlap reading). A held call waits on an event (a
  second call arriving) bounded by 5 s, or, for the late model, until the fixture closes; no test waits a fixed time.
- **The TLS fixture**: a CA and a server certificate made with openssl for each https world, the certificate's names
  `IP:127.0.0.1` and `DNS:localhost`. "Another host" for the redirect is `https://localhost:<a second fixture's
  port>`, the endpoint being `https://127.0.0.1:<port>/v1`; `cause.redirect` is read as text containing `localhost`.
- **The secret** is held before the install, in `DEEP_HUB_TEST_SECRETS` under `deepbuild/<package id>/<secret
  name>`, so qualification's calls carry it. The key is made per run with `/` and `+` in it, so its URL-encoded form
  differs; the forms scanned are raw, base64, base64url, URL-encoded and hex. The places scanned are both deep_job
  replies, the whole record (`events.read`), the hub's stdout and stderr, every regular file under the hub's temp
  home (the hub root, its logs and evidence store), and every call's path, query and body at both fixtures.
- **The model packages** run 1944's `served.ts.fixture` (read in place) with a `probe.json` naming each model's
  endpoint; manifest `{id, version: "1.0.0", access: {words: []}, models: [row], secrets?, requires: {preview:
  ["deep.registerModel"]}}`. Rows: `model: "fixture-image-1"`, `license: "LicenseRef-acceptance-1446-images"`,
  `sizes: [[256, 256]]`, `timeout: 30`, `max_bytes: 100000`, and per test `concurrent: 1`, `timeout: 2`, `secret`,
  `usd: 0.04`.
- **Install results** are read from `extension.install {from}`: installed and loaded is `{status: "installed"}` with
  no `not_loaded`; anything else is refused, its reason `not_loaded` or `reason`.
- **The drawing job** is `{op: "run", kind: "drawing", tool: "<model>@1.0.0", params: "{prompt, frames, size: [256,
  256]}", inputs: []}`; a tool is listed when deep_job's `{op: "list"}` names it under the kind's `tools[].tool`.
- **AC2**: made_by "filled" is read as `tool` the model's name, `model` the row's, `prompt` the job's and
  `synthetic: true`; "the same job" as the suite's one drawing args and one row builder, with the endpoint and the
  secret the only inputs changed.
- **AC3**: "down" is the fixture closed after a passing install (connection refused); "no asset exists" is no outputs
  in the reply and no PNG added to the evidence store.
- **AC4**: the bad answers are 4096 random bytes (`not_png`), a 128×128 PNG (`wrong_size`), a 256×256 PNG of noise of
  about 260 KB over `max_bytes` 100000 (`over_max_bytes`) and one colour (`flat`); refused is `status: "refused"`
  with `reason` starting with the case; kept is the answered bytes in the evidence store, a new PNG there, or a
  `frame.0`. The planted twin must be named for all four cases.
- **AC5**: the second request comes from a second `deep mcp` once the first call has reached the fixture, and the
  fixture holds that call until a second call for the prompt arrives or 5 s pass; one call and both done with the one
  answered picture. For `concurrent: 1`, both drawings start at once and each call is held until both have arrived or
  5 s pass; an overlap is a call that started while another was open.
- **AC6**: the fixed model answers one PNG for every prompt; the late model never answers (row `timeout: 2`); the
  refusal names `images@1` and `fixed` or `timeout`; the model is listed for neither `drawing` nor `texture`, and a
  drawing on it isn't done and reaches its endpoint no more. A model that answers well installs in the same hub and is
  listed for both, so the qualification is no wall.
- **AC7**: served: exactly one `job.ended` after the run naming the model, `state: "finished"`, `cost_gpu_hours` at
  least the call's time at the fixture; a `lease.acquired` of `{host: "local", kind: "gpu"}` at or before the call's
  start and a `lease.released` of its key at or after its end; `made_by.cost` `{gpu_hours > 0, host: "local"}`.
  Hosted: https with a secret and `usd: 0.04`, a two-frame drawing with no `job.rule`: `held` with an `ask:` handle and
  no call at the fixture; answered with `deep inbox answer` on the option whose decision is `allow` (else `run`);
  then done, each frame's `made_by.cost.usd` 0.08 and two `job.ended` with `cost_usd` 0.04.
- **AC8**: the refusal names `192.0.2.10` and doesn't read as a qualification case (no `timeout` or `unreachable`),
  which is how "before any network call" is read without a host to watch at that address.

## Known limits

- The criteria's live run on a GPU host (the Proof line) and the agents' and budget criteria are parts A and B.
- AC8 can't watch 192.0.2.10 for a connection; a hub that called it and then refused naming the address with another
  word than `timeout` or `unreachable` would pass.
- The redirect's other host is `localhost` against an endpoint on `127.0.0.1`: a hub that treats the two names as one
  host would fail AC2's redirect test.
