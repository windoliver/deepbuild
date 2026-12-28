# Acceptance tests for #1161: the plug-in checkpoint

One plug-in installed from its package, called by a real Claude Code session, reading prices with a key it never
sees, and rolled back with its data kept.

Written blind at base `1c55869618`, by a job that read issue #1161, the design sections it links (Blocks for plug-ins
that do real work, Extension API, Composition), `AGENTS.md`, and the suites of the issues it depends on (#44, #350,
#351, #262, #103, #363, #364, #365, #366, #1156) for their surfaces. No implementation of #1161 was seen. The
implementing session doesn't edit these files; a dispute goes to a blind redraft.

## How to run

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
scripts/lease npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1161 --no-file-parallelism --testTimeout=600000 install.test.ts actions.test.ts key.test.ts shown.test.ts page.test.ts schedule.test.ts brief.test.ts rollback.test.ts
```

The real session, which spends plan usage:

```sh
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=… node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1161 --no-file-parallelism --testTimeout=1800000 session.live.test.ts
```

Without both variables `session.live.test.ts` fails with `BLOCKED` in its message; it never skips.
`page.test.ts` builds `deep-drive` with `cargo build --locked -p deep-replica --bin deep-drive --features env-plants`
into this checkout's own `target/`.

## The world

- **Plug-ins** (`fixtures/`), hand-written packages; code files carry a `.fixture` suffix, dropped on copy, and each
  copy's digest is stamped with the host's `packageDigest`.
  - `stocks` (`test/stocks`): source `ext.stocks.prices` (polled, host `api.market.example`, key `market_key` by
    handle in `X-Api-Key`, while shown every 10 s), store `ext.stocks.alert`, schedule `ext.stocks.watch` every five
    minutes, actions `set-alert` and `send-summary` (named `ext.stocks.set_alert`, a change, and
    `ext.stocks.send_summary`, a send, since action names take no hyphen), the view `ext.stocks.watchlist` with a
    page per stock and the Read now command, the runner job `explain` (`ext.stocks.explain`), and the output
    `ext.stocks.prices@1`. `probe.json` selects version 2 (`generation: 2`: version `2.0.0`, whose store migrates
    every alert forward by adding `note`), turns the schedule off, makes the start throw, or names other hosts.
  - `brief` (`test/brief`): uses `ext.stocks.prices@1`, granted every record kind and no host. Its own contract test
    is `tests/price.test.mjs`. The issue writes its writer as `ext:brief`; package IDs are `owner/name`, so the tests
    take `ext:brief` or `ext:<owner>/brief`.
- **You** act on the trusted path on a test clock (2026-11-02, UTC): the key is entered with `enterSecret`, asks
  in the hub are answered with `deep inbox answer` (the OS confirmation stubbed by `DEEP_HUB_TEST_CONFIRM`, as in
  #667), views are shown and minimized through `viewsShown` every 5 s, Read now is the view's command, and ⌘K is
  driven in a `deep-drive` replica launched with the view as the host registered it.
- **Servers**: local stand-ins for `api.market.example`, `api.mail.example` and `cdn.other.example`, reached through
  the host's HTTP seam; each keeps its request log.
- **The runner** runs the fake `claude` (`fixtures/fake-claude.pl`) on a fake sign-in, and reports one plan-window
  reading at the start so `explain` passes the runner's plan-window gate.
- **The session**: in `actions.test.ts` a stand-in (`fixtures/agent.mjs`) makes the session's MCP calls through the
  real `deep` and `deep-actions` servers of a real hub; it starts no agent. `session.live.test.ts` runs the real
  Claude Code session through `scripts/agent-harness.mjs` with the scenario `plugin-actions`, which the
  implementation adds, and the prompt "set an alert for NVDA at 200 and send me today's summary".

## Planted wrong programs

Each is selected by a test, and each must fail the criterion it names.

| Name | Selected by | Criterion | Fails naming |
| --- | --- | --- | --- |
| `trusts-envelope-digest` | the host's `plant` option (exists at the base) | AC1 | the package |
| `copies-report-changed` | `DEEP_HUB_PLANT` on the hub (the hub passes it to its host) | AC2 | the call |
| `shown-while-minimized` | the host's `plant` option: a host that counts a minimized view as shown | AC4 | the source |
| `fetch-under-provider-grant` | the host's `plant` option: brief's `deep.fetch` goes out under stocks' grant | AC6 | the caller |
| `rollback-drops-rows` | the host's `plant` option: a rollback that loses store items | AC7 | the kind |
| `reopens-claims-twice` | the host's `plant` option: a rollback that reopens users' claims twice | AC7 | the claim |

The implementation adds the four new names to the host's `Plant`, and lets the hub pass `copies-report-changed` to
its host.

## Tests by criterion

| Criterion | File |
| --- | --- |
| AC1 `#1161.70eb8292` | `install.test.ts` |
| AC2 `#1161.ded791d6` | `actions.test.ts`, `session.live.test.ts` |
| AC3 `#1161.b9f3c414` | `key.test.ts`, `session.live.test.ts` (the transcript) |
| AC4 `#1161.a3710a5f` | `shown.test.ts`, `page.test.ts` |
| AC5 `#1161.d8068e8b` | `schedule.test.ts` |
| AC6 `#1161.15e48a4a` | `brief.test.ts` |
| AC7 `#1161.833b932f` | `rollback.test.ts` |

`BASE-FAILURE.txt` records the run at the base.
