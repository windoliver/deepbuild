# Blind redraft of #1334's criterion `#1334.33ca60cb`

Written blind at base `d4ec8554c` for one criterion of issue #1334 ("the hub and hooks run from a promoted build").
The implementing agent doesn't edit these files (AGENTS.md, Proof).

The criterion, `#1334.33ca60cb`:

> A session whose deep-hook is older than the hub's contract gets a clear refusal, and nothing is recorded as a PASS

## What was read

- Issue #1334's body as saved for this job, and nothing else of the issue.
- `AGENTS.md`, `GLOSSARY.md`.
- `docs/technical-design.md`: Socket roles and contract versions (One role per credential, What a minor may change,
  Version skew), the hub's row of the pieces table. `node scripts/design-section.mjs --issue 1334` printed BLOCKED
  (#1334 is not among the open issues it reads), so the sections were found by heading.
- The base, for surfaces only: `packages/hub/src/wire.ts` (`CONTRACT`, `contractOf`, the hello),
  `packages/hub/src/plant.ts` (`plantOf`, `contract-major-ahead`), `packages/hub/src/server.ts` (the hello line,
  `events.read` on the control socket), `packages/hub/src/log-reads.ts` (an event's fields), `packages/hub/src/hookmap.ts`
  (a hook's session is its payload's `session_id`), `packages/hub/src/compat.ts`, `packages/hub/src/claude-settings.ts`
  (deep-hook's `claude-code` argument); `crates/deep-hook/src/main.rs` (`CONTRACT`, `contract_mismatch`, `exchange`,
  the `Stale` outcome, `--contract`), `crates/deep-hook/src/local.rs`, `crates/deep-local-socket/src/lib.rs` (the home),
  `crates/deep-hook/Cargo.toml` (features).
- For conventions only: `tests/acceptance/1832/README.md` "The line form", `tests/acceptance/1015-redraft-4609/`
  (shape), `tests/acceptance/1689-hook-context/helpers.mjs` and `tests/acceptance/1689-core/helpers.mjs` (starting a
  hub, a hook line, `events.read`), `tests/acceptance/999/skew.test.ts` and its README (how a newer hub is planted).

## What the test checks

`older-hook.test.mjs`, one test:

1. Starts a real hub, `deep hub run`, under its own `HOME`, with `DEEP_HUB_PLANT=contract-major-ahead`, the base's
   planted hub that speaks a contract one major ahead. Reads its hello off the socket and `deep-hook --contract`; a hub
   that isn't a major ahead of deep-hook is `BLOCKED` (setup), so this deep-hook is the older side.
2. Runs a whole session through the real `target/debug/deep-hook claude-code <event>`: SessionStart, UserPromptSubmit,
   PreToolUse and PostToolUse of one Bash call, and Stop with a message claiming the check passes. Each hook's stderr
   must say the contracts differ, naming both the hub's version and deep-hook's: the clear refusal.
3. Sends one hook line of a second session straight to the hub's socket and waits, up to 60 s, until the record holds
   it, so the record is read as caught up past the session's hooks (`BLOCKED` if it never does).
4. Reads the whole record through `events.read` on the control socket: no event names the session (so nothing of it
   was judged), and no `verdict.made` reads `PASS`.

## Run it

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
node --test tests/acceptance/1334-redraft-33ca60cb/older-hook.test.mjs
```

It starts a hub, so `lane.json` has it run alone, as slow.

## Twins

Both are line twins of `crates/deep-hook/src/main.rs`, each `find` matching once at the base (checked on scratch
copies).

| Twin | Wrong program | Fails at |
|---|---|---|
| `hook-reads-no-contract` | deep-hook reads the hello's contract from a field the hub never sends, so it never sees a mismatch and talks to the newer hub as to its own | the refusal assertion: no hook says the contracts differ (and the session's events are recorded) |
| `hook-refuses-yet-sends` | deep-hook prints the refusal but sends the request anyway | the record assertion: the session's events are in the newer hub's record |

## Not done

Not run: the job was told not to build or run the test. It runs on Linux on the base and on each twin afterwards.
