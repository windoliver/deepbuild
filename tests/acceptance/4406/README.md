# Acceptance tests for #4406: the egress filter matches Host, refuses stand-ins in header names and reads IPv6

Written first and blind, on December 2, 2026, at the base `d7acdcfe7` (origin/main), by a job that saw only issue
#4406, the design and the base commit. No other branch, worktree, pull request or stash was read. Per AGENTS.md, the
implementing agent doesn't edit these files. A dispute goes to a blind redraft by this job (design: Dogfooding).

## What was read

- The issue: its Scope, four acceptance criteria and Proof line. `AGENTS.md`. From `docs/technical-design.md`: Sandbox
  and budgets (`node scripts/design-section.mjs --issue 4406`), Dogfooding and Wrong programs.
- At the base: `packages/supervisor/src/egress.ts` (`openEgress`, `hostPort`, `ipBytes`, `certificate`),
  `packages/supervisor/src/egress.test.ts`, #1106's suite (its loopback HTTPS sample APIs and test CA), #4407's suite
  (twins named before their fix exists), `tests/acceptance/1832/README.md` (the line form), and
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
  `scripts/lanes-lists.mjs` (`laneLists`).

## The surface under test

`openEgress()` imported from `packages/supervisor/src/egress.ts`, live, in the test's own process: no mock, no built
package, no cargo. Each test opens a filter of its own and, where it needs one, a stub HTTPS upstream on `127.0.0.1`
at a port the system picks. The upstream's certificate (names `localhost`, `127.0.0.1` and `::ffff:127.0.0.1`) is
signed by a test CA made with `/usr/bin/openssl` under a `dh4406-*` temporary folder; the test process trusts that CA
through `tls.setDefaultCACertificates`, since the filter's calls upstream trust what its process trusts. The run's
side is real: `CONNECT` to the filter's port, TLS under the run CA (`run-ca.pem`), then a request written as text, so
its `Host` and header names are exactly the test's.

The assertions use only the status the run gets, the operations the `refused` callback heard (and, for `hostPort`,
its targets), the requests the stub upstream received, and the certificate the filter presents. The credential's value
is a fixture that no service takes (`FAKE_VALUE`). Nothing leaves loopback.

## Criteria and tests

Each ID is `#4406.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, with white space
collapsed (`criterionId` in `scripts/proof-change.mjs`, through `readIssue`). Each test's name starts with its ID.

| ID | File | What it asserts | On the base |
|---|---|---|---|
| `#4406.8e0e558c` (Host) | `host-mismatch.test.ts` | Inside `CONNECT 127.0.0.1:<port>`, a request with `Authorization: Bearer <stand-in>` and `Host: other.example` gets 403, `refused` hears exactly `host-mismatch`, and the upstream received nothing. Then the same request with `Host: 127.0.0.1:<port>` gets 200 and the upstream received `Bearer <value>` | FAIL: status 200, `refused` `[]`, the upstream received `host: other.example` with `authorization: Bearer <value>` |
| `#4406.8d2ad1a2` (header name) | `header-name.test.ts` | A request with the tunnel's own `Host` and `X-<stand-in>: 1` gets 403, `refused` hears exactly `stand-in-in-header-name`, and the upstream received nothing | FAIL: status 200, `refused` `[]`, the upstream received `x-deep_standin_…: 1` |
| `#4406.13c87b5b` (IPv6) | `ipv6.test.ts` (1) | A filter with no credential refuses `CONNECT ::1` and `CONNECT 2001:db8::1` (403 each); the targets `refused` hears, split at their last colon with brackets dropped, are host `::1` port 443 and host `2001:db8::1` port 443 | FAIL: host `:` port 1, and host `2001:db8:` port 1 |
| | `ipv6.test.ts` (2) | A filter whose credential's host is `[::ffff:127.0.0.1]:<port>` presents, inside that tunnel, a certificate whose 16-byte IP names are all `00000000000000000000ffff7f000001` | FAIL: the certificate also holds `000000000000000000000000ffff0127` |
| `#4406.a13339e4` (planted) | `planted.test.ts` | One filter: the mismatched `Host` request, then the header-name request. Statuses `[403, 403]`, `refused` `['host-mismatch', 'stand-in-in-header-name']`, nothing upstream | FAIL: statuses `[200, 200]`, `refused` `[]`, both requests upstream |

## Readings where the issue leaves a choice

- **`hostPort()` and `ipBytes()` aren't exported** at the base, and the issue names no export. So they are reached
  through `openEgress()`, the surface the issue does name, and the tests need no new symbol:
  - `hostPort(x)` is the target the filter reports when it refuses `CONNECT x` for a host no credential names
    (`egress-host`, as at the base). The test splits that target at its last colon and drops brackets, as the filter's
    own code reads a target, so `[::1]:443` (the Scope's form) and `::1:443` both read as host `::1` on port 443, and
    the base's `::1` reads as host `:` on port 1, the issue's words.
  - `ipBytes("::ffff:127.0.0.1")` is the IP name the filter writes into the certificate it presents for a tunnel to
    the host `::ffff:127.0.0.1`: the certificate's first name is the tunnel's host. The stub upstream listens on
    `127.0.0.1`, which a connection to `::ffff:127.0.0.1` reaches. The test reads the `subjectAltName` extension's
    `iPAddress` entries from the certificate's DER. The upstream's own certificate names `::ffff:127.0.0.1` too (the
    filter checks it first), which Node reports as `0:0:0:0:0:FFFF:7F00:1`; the base encodes that form correctly, so
    the test asks that every distinct 16-byte name be the right one, not that one of them is.
- **"Refusal reported"**: the `refused` callback hears one refusal whose `operation` is the Scope's name. Its `target`
  wording isn't checked.
- **"Never reaches upstream"**: the stub upstream received no request at all, which is stronger than not receiving
  the value, and is what "refused" means for every other refusal.
- **`CONNECT allowed:port`**: `127.0.0.1:<port>`, the credential's one host.
- **The matching `Host`** in `host-mismatch.test.ts` is `127.0.0.1:<port>`, the target in full. Which shorter forms
  normalize to the target (a `Host` with no port on 443, letter case) is left to the tests beside the code.
- **Not tested here**: that the upstream `Host` is set from `target`, and absolute-form request URLs with another
  authority. Both are Scope lines with no criterion.
- **Criterion 4, "existing `egress.test.ts` passes unchanged"**: the test beside the code; the implementer runs it,
  and the edit guard holds it unchanged. Nothing here wraps it.

## The planted wrong programs

`twins.json` names `host-check-omitted` and `header-name-check-omitted`, and `twins/README.md` says which rule each
breaks and where each test fails on it. Their `lines.json` hold the fix's own lines, so the implementer writes them.
The merge base lacks both rules, and every test here was run on it.

## On the base

All five tests fail at their assertions (`BASE-FAILURE.txt`), each showing the base's values.

A control, not kept, ran the same helpers on the base: a request with the tunnel's own `Host` and the stand-in in
`Authorization` got 200 and the upstream received `Bearer <value>`; a request with the stand-in in two header values
got 403, `refused` heard `stand-in-twice`, and the upstream received nothing more. So the helpers see a forwarded
request, a refusal and an empty upstream when each happens.

## How it runs

Shared, so the folder has no `lane.json`: a lane file can only say `"alone": true` (`laneLists`), and nothing here
needs it. Every port is the system's pick on loopback, every folder is the test's own, the trusted test CA is set in
the test file's own process, no bound is timed and no binary is built.

With Node 24, from the repo root, after `npm ci`:

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4406 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4406/tsconfig.json --noEmit
```

`--root` runs the folder without the repo's `vitest.config.ts`, which needs the packages built. With them built
(`npm run build --workspaces`), `node node_modules/vitest/vitest.mjs run tests/acceptance/4406` runs it as the lanes
do. About 3 s. Each server and filter is closed by its own handle after its test; the `dh4406-*` folders are removed
after each file.
