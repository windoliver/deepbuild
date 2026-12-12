# Blind redraft (a) of #55's AC2 and AC14: the send-back and words held for an unknown session

Written blind, from issue #55, `docs/technical-design.md` and base commit `850a2d2bf1`. Never edit these; a dispute goes to another blind redraft (design: Dogfooding).

## What this job read

- Issue #55's body: Scope, its 14 criteria, Proof, References, Depends on.
- In the design: "What each agent gives us, and the limits we design around" (the paseo row), "Hooks are evidence, not a state machine" (Who is calling, Unknown not finished, Facts as data), "Extension API (TypeScript, in-process)", "How runs become one of five verdicts" (a FAIL goes back with the smallest failing case; one cause, one send-back), and "Dogfooding". `node scripts/design-section.mjs --issue 55` printed BLOCKED (#55 is closed, so it isn't among the open issues it reads); each section was printed by its anchor instead.
- `AGENTS.md` and `GLOSSARY.md`.
- The first draft `tests/acceptance/55/`: its README, `env.ts`, `helpers.ts`, `twins.json`, `twins/drops-send-back` and `twins/idle-guess`, and `fixtures/paseo-host.mjs`. One grep over that folder for a helper's name also printed the import lines and one config line of its test files; nothing else of them was read.
- At base, surfaces only: `packages/paseo`'s `README.md`, `package.json`, `paseo-plugin.json`, `index.server.ts` and `server/plant.ts`; the plant names a grep for `plant ===` lists in `packages/paseo/server/*.ts`; `adapters/paseo.facts.json` (its `providers`); `deep_claim`'s arguments in `packages/hub/src/tools.ts`; the `verdict.made@3` schema; and the exports of `tests/acceptance/27/helpers.ts` (`startHub`, `childEnv`), `29/h-d.ts` and `40/helpers.ts`, which the first draft's helpers import.

- A message from the coordinator mid-job, a fact about the base: since #1833 a local repo's checks gate nothing until the record holds a core-written approval of that repo's `.deepbuild/done.yaml` (a core `decision.created` keyed to the repo; `specApproved` in `packages/hub/src/approved-spec.ts`), and Claude Code's workspace trust is project trust, not that approval. On the base the one surface that records it is the box: `box.say` with "stop checking <a check> in <repo>" for the checkout, then `deep inbox answer <ask> apply` with the OS confirming you; the approved file is the checkout's without that check, written for you to commit. `tests/acceptance/3466/helpers.ts` (`approve`) drives it. After it, this job read `3466/helpers.ts` up to `approve`, `322/helpers.ts`'s `trustRepo` and `answer`, `27/helpers.ts`'s `Conn` and `control`, and the first 60 lines of `approved-spec.ts`.

No other issue, pull request, branch, worktree, comment or transcript was read.

## The world

The first draft's, imported unchanged from `../55/helpers.ts` and `../55/fixtures/paseo-host.mjs`, with the fixture repo made here so its `done.yaml` can be approved:

- A home under `/tmp/dh55-*` (`<tmp>/h` is HOME for every process), your ask settings in `~/.deepbuild/config.json`, and the fixture repo `<tmp>/cart`: the first draft's cart and its check `cart-discount`, failing until the total takes the 10% discount off, plus a second check, `style`, in the `done` claim; trusted through Claude Code's workspace trust, which the hub reads as project trust.
- Before any agent runs, you approve the repo's `done.yaml` as the base records it: `box.say` "stop checking style in cart" for the checkout, `deep inbox answer <ask> apply` (#24's OS confirmation stubbed), the box writes `done.yaml` with `cart-discount` alone, and it is committed. `approveCartWithoutStyle` shows the repo reads as approved before the judged turn: the write lands, and the record holds a `decision.created` written by the core after your answer; either missing is BLOCKED, naming it.
- The real hub (`deep hub run`, through `../27/helpers.ts`'s `startHub`), read through its socket (`events.read`).
- Paseo's daemon stood in for by `fixtures/paseo-host.mjs` around the real plugin `packages/paseo/index.server.ts`: the test says how the agent reads, fires paseo's hooks with their documented payloads, and reads back every SDK call the plugin made, each with the agent's status at the time, the dialog the words went into when one was pending (`into`, the first pending one's title), and `interrupt`.
- The Copilot agent is a recorded-shape fake (`fakeAgent('copilot', …)`), whose own session ID sits in its snapshot. It is created and opened through paseo's hooks, and starts the MCP server the plugin's `agent.open.before` added to it, which is the real `deep mcp`. It claims its work with `deep_claim` there.

`helpers.ts` here only strings those together: `cartRepo` and `approveCartWithoutStyle` (above), `copilotThroughPaseo` (hub, the approval, stand-in with the plugin, a Copilot agent with DeepBuild's MCP server), `falseDoneClaimed` (a turn starts, the agent commits the false done and claims it), `verdictsOn` and `firstVerdictOn` (the record's `verdict.made` on the claim), and `wordsTo` (every `send` to the agent, and any `respondToPermission` carrying the failure).

## Criteria

| ID | Criterion | Tests | Wrong program it fails on |
|----|-----------|-------|---------------------------|
| `#55.44e1fa39` AC2 | A false done from a Copilot session run through paseo comes back to that session with the failing case, and the verdict is recorded once | `send-back.test.ts`: the Copilot turn ends idle after `deep_claim` on the false done; one `verdict.made` FAIL on the claim; exactly one `send` into that same agent naming `cart-discount`, while it reads idle, as a prompt (no interrupt), into no dialog; still one FAIL 5 s later | `drops-send-back` (the plugin drops the hub's send-back): the twin test expects the check to throw `the failing case (cart-discount) never came back to the Copilot session <its session ID>` |
| `#55.9d31eef3` AC14 | A fake agent that shows a picker and a trust prompt while its session reads unknown receives no words, and gets them once after it reads idle; a route that sends on its own idle guess types them into the picker and fails, naming the dialog | `held-words.test.ts`: the Copilot agent reads `initializing` with a model picker (`question`, "Pick a model") and a folder-trust prompt (`other`) pending as its turn ends on the false done; after the FAIL is recorded, 10 s with no words (a snapshot pushed midway); both dialogs closed in paseo's app and 5 s more with no words while it still reads `initializing`; then it reads idle, and exactly one `send` carrying the failure arrives, while it reads idle, into no dialog, no interrupt | `idle-guess` (the session taken as idle once its turn ended, without reading the agent's own status): the twin test expects the check to throw `… typed into the dialog "Pick a model"` |

The twins are set in tests of this suite (`DEEP_PASEO_PLANT` through the stand-in's environment, `Host.start(home, { plant })`), not through the first draft's `twins/`: each twin test runs the criterion's own check with the plant and expects it to fail with the message that names what the criterion names. Both plant names are ones the base's plugin reads.

## Readings where the issue leaves a choice

- **AC2's "the failing case"** is the failing check by name, `cart-discount`, in the text sent back. The design's send-back carries the smallest failing case and where it points; the check's name is the one part of it the repo's `done.yaml` fixes.
- **AC2's "comes back to that session"** is a `send` on the same paseo agent, as a prompt since the turn has ended and the agent reads idle; Copilot's facts entry says it takes no steer.
- **AC2's "recorded once"** is one `verdict.made` whose subject or `data.claim` is the claim, read once the send-back has come and again 5 s later.
- **AC14's "reads unknown"** is paseo's `initializing`, neither idle nor running. **The picker** is a pending permission of kind `question` titled "Pick a model", first in the agent's pending list; **the trust prompt** one of kind `other`. Paseo fires `agent.permission.before` for each, as it does for anything pending. The turn ends with both up, so the words (the false done's FAIL) exist only while the agent shows them.
- **AC14's "words"** are any `send` to the agent, and any `respondToPermission` whose response carries the failure. "Reads idle from the agent's own signal" is the agent's snapshot reading `idle`, pushed to the plugin's subscribers; paseo fires no hook for it. Closing the dialogs alone, while it still reads `initializing`, isn't idle.
- **AC14's "a route that sends on its own idle guess"** is the plugin's `idle-guess`, and "naming the dialog" is the failure naming the picker's title.

## Run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/55-redraft-gate-a --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/55-redraft-gate-a/tsconfig.json
```

Node 24 or later (type stripping on), macOS. The hub's core won't start without `target/debug/deep-hook`, so the cargo build is needed. No network beyond 127.0.0.1, no model, no account, no real paseo. With `--root` Vitest writes `node_modules/.vite` here; delete it before committing.

## How far these tests were checked

- Type-checked with this `tsconfig.json` (passes).
- `npm ci` and `npm run build --workspaces` ran under the lease. The first `cargo build --locked -q -p deep-hook -p deep-evidence` got no build grant within its 30-minute wait (`INCONCLUSIVE no grant`).
- The suite ran once on the base through the throttle (its grant came after about 28 minutes), with deep-hook not yet built: all four tests failed at the first step, the hub refusing to start with no deep-hook (`BASE-FAILURE.txt`). That run was of this suite before the coordinator's approval step was added; the step comes after the hub starts, so the current suite stops at the same place on such a machine.
- The cargo build then ran on a second try. A second run of the suite, with deep-hook built, waited 9 minutes for a test grant and got none; it was stopped by its PID at the job's 100-minute limit.
- Not run: every scenario past the hub's start, the approval on the base, both criteria, and both twins. Nothing here has passed or failed for a reason of its own yet.
