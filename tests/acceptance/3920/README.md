# #3920 acceptance: authority holds when the hub is late

Written first and blind, at base commit `d8952d2a6` (origin/main), from issue #3920's text, the design (`node scripts/design-section.mjs --issue 3920`: Hook protocol; Before each command) and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3920: its text, Fix direction and the two acceptance criteria.
- `docs/technical-design.md`, Hook protocol and Before each command. `AGENTS.md`.
- At the base, to find the surfaces: `crates/deep-hook/src/main.rs` (`exchange`, `forward`, `ACK_BUDGET`), `crates/deep-hook/default-rules.json` (`push-needs-ask` and `authority-push` match `effect:push` and are not `fail_closed`), `packages/hub/src/server.ts` (the ready line and its `pid`), and the suites 304 and 1893 for their conventions only. Nothing here imports from them.

Nothing else was read: no other branch, pull request, worktree, session notes or `reports/`.

## Run

Build first, from the checkout's root (the suite builds nothing itself and fails BLOCKED when either is missing):

```
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook
```

Then:

```
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/3920
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3920
```

Every folder is under `/tmp/dh3920-*`, the hub and deep-hook get a home of their own there (no real `~/.deepbuild` or `~/.claude` is read or written), no child inherits this process's `DEEP_*`, `GIT_*`, `CLAUDE*` or billing variables, and the hub is resumed and stopped by its own PID.

## Tests and criteria

| Test | Criterion | What it runs and asserts |
|---|---|---|
| `late-hub.test.ts`, `#3920 AC2: git push origin main through deep-hook is denied, exit 2 with a denial on stderr, while the hub is reached but paused past its acknowledgement` | AC2 | Seeds the home's `rules.json` with the shipped `default-rules.json`, starts the real hub (`deep hub run`), checks `git status` through deep-hook is allowed with the hub up, then stops the hub with SIGSTOP and checks its socket still takes a connection (else BLOCKED). Runs `target/debug/deep-hook claude-code PreToolUse` on a Claude Code Bash call `git push origin main`. Asserts exit 2, a non-empty stderr, and a deny. |
| `late-hub.test.ts`, `#3920 AC2 twin: read-only git status through deep-hook is still allowed while the same hub is paused` | AC2's twin | The same paused hub; `git status` must be allowed (exit 0, no deny), so the denial above is the push hold's, not a blanket refusal of every call with the hub late. |
| `decision.test.ts`, `#3920 AC1: the Hook protocol or Before each command section says in one sentence what a matched push, PR or merge hold does when the hub is late` | AC1 | Reads `docs/technical-design.md`'s two sections, splits them into sentences, and asserts at least one names push, PR or merge together with a late or unacknowledging hub. |

## Planted wrong programs

- **AC2.** The base itself: its deep-hook treats a hub that doesn't acknowledge within `ACK_BUDGET` as down and allows every call no `fail_closed` entry matched, so `git push origin main` exits 0 with nothing on stderr. The first test is expected to fail there, and the twin to pass.
- **AC1.** The base's design: its Hook protocol and Before each command say what deep-hook does with the hub down or late in general ("applies the `fail_closed` entries and allows the rest"), and no sentence of them ties push, PR or merge to a late hub. The test is expected to fail there.

## Readings chosen

- **Reached but late** is the real hub stopped with SIGSTOP after it started: the kernel still completes the connection into its listening socket, so deep-hook reaches it, and no hello or acknowledgement ever comes. That is the issue's "pausing the hub during a `git push origin main` hook". A socket that refuses a connection (hub down) is not tested: AC2 names the paused hub, and AC1 leaves the down case to the owner's decision.
- **A denial** is what the issue names: exit 2 with the denial on stderr, the way Claude Code reads a PreToolUse block. The words of the retry message are the owner's to choose, so they are not asserted.
- **AC1** is an owner decision, so the test checks only that the design records one, whichever way it goes: a sentence tying push, PR or merge to a late hub. It reads no wording beyond that, and passes on a decision to fail open as well as one to fail closed.
- **No timing is asserted.** The paused hub never answers, so the outcome doesn't depend on the 20 ms budget or the machine's load.

## Files

- `helpers.ts`: temp homes seeded with the shipped rules, the hub started, paused and stopped by PID, deep-hook run as Claude Code's PreToolUse hook, a hook result read as allow or deny, the design's sentences.
- `late-hub.test.ts`, `decision.test.ts`: the criteria.
- `tsconfig.json`: the root options with `noEmit` and `allowImportingTsExtensions`.
- `lane.json`: the suite runs alone, since it runs deep-hook from `target/debug` and starts a hub.
