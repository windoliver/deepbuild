# Blind redraft of #23 permissions/, for #1813

This folder is a blind redraft of `../permissions/`. It holds under #23, which that suite was written for, and under #1813, which landed after it and changes the line an agent gets when a call is held.

## What was read

- **Issue #23**, body only (Scope, criteria, Proof), `updatedAt` 2026-10-29T01:44:10Z. No comments, no linked PRs.
- **Issue #1813**, body only (Scope, criteria, Proof), `updatedAt` 2026-11-28T05:35:26Z. No comments, no linked PRs.
- **The design**: `node scripts/design-section.mjs --issue 1813` (An ask, and your answer getting back; What each agent gives us). That section defines the address: `deepbuild://ask/<id>` opens the ask's card. `--issue 23` prints BLOCKED because #23 is closed, so for #23 the readings are the ones in `../permissions/README.md`.
- `AGENTS.md` and `GLOSSARY.md`.
- **The base**, `61b9ba0ba` (origin/main), read-only, to learn the surface shapes:
  - `packages/hub/src/holds.ts`: the held, allowed and denied lines (`decide`, `waiting`).
  - `packages/hub/src/inbox.ts`: the offer line `deep inbox` prints.
  - `packages/hub/src/channels.ts`: the `deepbuild://ask/<id>` link the base already gives channels.
  - `packages/hub/src/plant.ts`: the six plants are listed there.
- **The existing suite**, read as written: `../permissions/` (README, helpers, scenarios, plants, tests, BASE-FAILURE.txt, fixtures) and `../README.md`.
- For the shape of this README and `lane.json`: `tests/acceptance/111/redraft-3178/README.md` and other folders' `lane.json`.

## Why a redraft

The suite pins the held line's handle. In `asked`, what the agent reads when a call waits on an ask had to contain the bare handle `ask:<id>`.

#1813's Scope changes what that line must say:

- "you" is the agent, and the person is "the person";
- a line that waits on an answer names the ask's address (#1460), which a terminal can open;
- the question leads and the ID goes last.

A program that writes the line #1813's way, for example "…waits for the person's answer at deepbuild://ask/01J…", might no longer hold `ask:01J…`. That program would fail the old suite for doing what #1813 asks. #1813's Scope says "A string a blind suite pins moves only through that suite's blind redraft", so the change goes through this redraft.

## What it stands in for

This folder stands in for every test file in `tests/acceptance/23/permissions/`: `week`, `adapter`, `typed`, `mode-guard`, `dependency`, `cloud`, `hub-down` and `plants`. Each test keeps its title and its `#23.<hash>` tag. The criteria, scenarios, plants and wrong programs are unchanged except for the points below.

`../permissions/helpers.ts` is imported unchanged: the world, hubs, sessions, hooks, `agentReads`, and the late-hook rule (INCONCLUSIVE is a skip, never a pass). So are its `fixtures/agent.mjs`, the temp folders `/tmp/dh23p-*`, and stopping processes by PID only.

## What changed from `../permissions/`

1. **The held line names the ask's address.** In `asked` (dependency, cloud, mode-guard, hub-down, and every plant run through them), what the agent reads must hold `ask/<id>`, the ask's address (#1460), where `<id>` is the ID of the ask the hub raised. `deepbuild://ask/<id>` holds it. The bare handle `ask:<id>` is not required, and on its own it isn't enough.
2. **The offer's handle is found wherever the line puts it.** `deep inbox` lists the offer line, and #1813 reads `deep inbox` as printing the ID last (#1463). The handle is the line's first word when that word is shaped like a handle (`<kind>:<id>`, not `repo:`). Otherwise it's the last such word in the line. It must still not be an ask's handle or address. On the base the first word is `offer:<id>`, so the base reading doesn't change.
3. **No comments** in code (AGENTS.md, ADR 0001). The original's file-head comments are left out, and `decisionOf` takes `unknown` in place of an `any` with an eslint comment.
4. **Timers.** The original's ten `sleep(…)` waits in `scenarios.ts` keep their lengths and places, each written as a timer in place (`new Promise<void>((r) => setTimeout(r, ms))`) and marked `// deadline: <why>`, as a new file starts the wait ratchet at zero and the ratchet takes no marker on a `sleep(…)` call. Seven pace a poll that the awaited event ends and a deadline bounds: the saved decision in `savedFrom` (250 ms) and `saved` (250 ms, 30 s), the offer line in `offered` (1 s, 30 s), `decision.applied` in `decidedForYou` (500 ms, 20 s), the ask in `asked` (250 ms, 30 s), the rule in `rules.json` in `hubStopped` (500 ms, 30 s), and the late `tool.before` in `hubStopped` (500 ms, 60 s). Three end a window in which something must not happen, judged by the check after it: no ask in `answeredInTerminal` (3 s), no second decision in `saved` (2 s), no decision before your click in `typedApproval` (5 s). `sleep` is no longer imported from `../permissions/helpers.ts`.

These readings are kept as the original has them:

- **The pronoun isn't read.** None of the suite's checks on what the agent reads looks for a pronoun. A rule's answer is judged by its `decision:<id>`, a guard's by its name, and the hub-down floor's reason by "cloud resource". So "by your standing rule decision:…" and "by the person's standing rule decision:…" both pass. The words "your standing rule" in a test's failure message are the test speaking to the person running it, not text the agent reads.
- **Order isn't pinned.** "The question leads and its ID goes last" isn't asserted. The held line can carry other words after the address (what to do once the person answers), and #1813's own criteria judge the wording.
- **Other handles stay as they are.** The decision handle `decision:<id>` and `deep inbox answer ask:<id> <option>` aren't lines in a chat, and #1813 doesn't change them.

## Criteria and tests

| ID | Test file | Reads the held line's address |
|---|---|---|
| `#23.7232c832` | `week.test.ts` | no |
| `#23.02482c32` | `adapter.test.ts` | no |
| `#23.3b29ddde` | `typed.test.ts` | no |
| `#23.15c1cac3` | `mode-guard.test.ts` | yes (its rule is made through an ask) |
| `#23.56633035` | `dependency.test.ts` | yes |
| `#23.e3e9bdfd` | `cloud.test.ts` | yes |
| `#23.1e4ae1da` | `hub-down.test.ts` | yes (its rule is made through an ask) |
| all of the above | `plants.test.ts`: the adapter plant plus the seven hub-plant runs of `plants.ts` | the hub plants on the four scenarios above |

The wrong programs are those of `../permissions/plants.ts`, kept here in `plants.ts` with the same names and the same failures they must produce. The base also serves as a wrong program for the address: its held line names only `ask:<id>` (`BASE-RESULTS.txt`).

## How to run

From a built clone (`npm ci`, `npm run build --workspaces`, `cargo build --locked -q -p deep-hook`), with Node 24.22 first on `PATH`:

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/23/permissions-redraft-1813 --no-file-parallelism --reporter=verbose
npx tsc --noEmit -p tests/acceptance/23/permissions-redraft-1813
```

On the base `61b9ba0ba`, 6 pass and 9 fail: every test that reads a held line's address fails, because the base writes only `ask:<id>`. The original suite's four matching files pass on the same base, so the address is the only failing step. The type-check is clean. Details are in `BASE-RESULTS.txt`.

`lane.json` runs the folder alone, as `tests/acceptance/23/permissions/` runs today: each test starts its own hubs and session processes, and deep-hook's 50 ms deadline reads late beside other files.

## Files

- `scenarios.ts`: each criterion's scenario, as in `../permissions/scenarios.ts` with the changes above.
- `plants.ts`, `plants.test.ts`: the wrong programs and the failures they must produce.
- `week.test.ts`, `adapter.test.ts`, `typed.test.ts`, `mode-guard.test.ts`, `dependency.test.ts`, `cloud.test.ts`, `hub-down.test.ts`: one per criterion.
- `tsconfig.json`, `lane.json`.
- `BASE-RESULTS.txt`: the run on the base and the type-check.
