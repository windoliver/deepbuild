# Blind redraft (b) of #55's AC2 and AC14: the false done sent back, and words held until the agent reads idle

Written blind at base commit `850a2d2bf1` (main), from the issue, the design and the base's surfaces. Never edit these; a dispute goes to a further blind redraft (design: Dogfooding).

## What this job read

- Issue #55's body as of December 11, 2026: Scope, the 14 criteria, Proof, References, Depends on. No other issue, PR, branch, comment or session.
- `docs/technical-design.md`: the sections the issue links ("What each agent gives us, and the limits we design around" with its paseo row, "Hooks are evidence, not a state machine", "Extension API (TypeScript, in-process)"), "How runs become one of five verdicts", "Dogfooding", and, for delivery, "Where asks reach you, and how answers are delivered" (steer and interrupt, the four outcomes) and "A question holds the send-back" (an authority ask doesn't hold it). `node scripts/design-section.mjs --issue 55` answered "BLOCKED #55's linked sections: #55 is not among the 975 open issues read", so the sections were printed by anchor (`node scripts/design-section.mjs docs/technical-design.md#<anchor>`).
- `AGENTS.md`, `GLOSSARY.md`.
- The first draft's `README.md`, `env.ts`, `helpers.ts`, `twins.json`, `twins/` and `fixtures/paseo-host.mjs`, not its test files.
- A message from the coordinator during the job, a base fact the brief left out: since #1833 a local repo's checks gate nothing until the record holds a core-written approval of that repo's spec (a `decision.created` by the core keyed to the repo); workspace trust is project trust, not this approval; on the base the box records it (`box.say` "stop checking <a check> in <repo>", then `deep inbox answer <ask> apply`), as `tests/acceptance/3466/helpers.ts`'s `approve` drives it. This job then read that helper, `tests/acceptance/27/helpers.ts`'s `control`, and the event shape in `packages/hub/src/approved-spec.ts` (`decision.created`, writer `core`, answer "approved in …").
- The base's surfaces only: `packages/paseo/README.md`, `package.json`, `paseo-plugin.json`, the plant names in `packages/paseo/server/`, `adapters/paseo.facts.json` (`copilot` is a provider the plugin gates, `steer: false`), `deep_claim`'s arguments and reply in `packages/hub/src/tools.ts` and `mcp-operations.ts`, the `verdict.made@1` fixture, `.deepbuild/done.yaml`'s check syntax, and `tests/acceptance/27/helpers.ts` (`startHub`).

## The world

Imported unchanged from the first draft (`../55/helpers.ts`, which loads `../55/env.ts` first) and from `../27/helpers.ts`:

- **The hub** is real: `deep hub run` from the built CLI, HOME a scratch `<tmp>/h`, read back through its socket (`events.read`).
- **Paseo** is `../55/fixtures/paseo-host.mjs`: it loads the real plugin (`packages/paseo/index.server.ts`) in its own Node process, hands it a `PluginServerContext` in paseo 0.15.0's shape, fires paseo's hooks (`agent.create.before`, `agent.open.before`, `agent.create.after`, `agent.turn.before`, `agent.turn.after`, `agent.permission.before`, and `agent.permission.after` when a person answers in paseo's app), and logs every SDK call the plugin makes, with the agent's `status` at the call and `into`, the title of the dialog the words went into when one was pending.
- **The Copilot session** is a fake agent of provider `copilot` (an ACP agent with no hooks, gated by the plugin), its own session ID in `runtimeInfo.sessionId`. It runs `deep mcp` from the stdio entry the plugin added at `agent.open.before`, claims with `deep_claim` there, as the issue says hookless agents do.
- **The fixture repo** is this folder's own (`helpers.ts`, `cartRepo`), a checkout named `shop`: `src/cart.js` sums the cart, and `.deepbuild/done.yaml` names two spec checks in the done claim, `lint` (`node --check src/cart.js`) and `cart-total` (`node --test tests/cart.test.js`: the total of 100 and 20 is 120), both passing on `main`. Trusted through Claude Code's workspace trust in `<tmp>/h/.claude.json`, which the hub reads as project trust (it lets the spec's commands run).
- **Your approval of the spec** (`approveSpec`), before any agent runs: since #1833 a repo's checks gate nothing until the record holds the core's approval of its spec. The base records it only through the box, so the world says "stop checking lint in shop" to `box.say` with the checkout, answers its ask with `deep inbox answer <ask> apply` (the OS confirmation stubbed, #24), waits for the box to write the spec without `lint` into the checkout, commits it on `main`, and waits for the core's `decision.created` whose answer reads "approved in …". A world where any of these doesn't happen stops there, BLOCKED or timed out, naming the step. The approved spec is `cart-total` alone.
- **The false done**, on a branch `discount`, "takes 10% off" by multiplying by `1 - off`, so the plain total reads NaN: `cart-total` fails on the claim's commit and passes on its base.

## Criteria

| ID | Criterion | Tests | Wrong program it fails on |
|----|-----------|-------|---------------------------|
| `#55.44e1fa39` AC2 | a false done from a Copilot session through paseo comes back to that session with the failing case; the verdict is recorded once | `send-back.test.ts`: the criterion, and its twin | `drops-send-back` (`DEEP_PASEO_PLANT`): fails "the failing case, cart-total, never came back to the Copilot session …" |
| `#55.9d31eef3` AC14 | a fake agent with a picker and a trust prompt while it reads unknown gets no words, then once after it reads idle; an idle-guessing route types them into the picker and fails, naming the dialog | `held-words.test.ts`: the criterion, and its twin | `idle-guess` (`DEEP_PASEO_PLANT`): fails "… typed into the dialog "Select a model" …" |

**Twins:** set in a test of this folder's own, not through `twins/`. Each criterion's scenario is one function; its first test runs it on the program as built, and its second runs it with the plant given to the plugin (`Host.start(home, { plant })` sets `DEEP_PASEO_PLANT` for the plugin's process, read through `packages/paseo/server/plant.ts`) and passes only when the scenario fails with the message the criterion names. The first draft's `twins.json` maps these two IDs to the same plants.

## Readings where the issue leaves a choice

- **AC2, "a false done"**: a claim through `deep_claim` at a commit whose spec check fails there and passes on its base, so the verdict is FAIL whichever way the gate reads the base (a spec check that also fails on the merge base would be inherited, BLOCKED by the five-verdict rules). The claim names a fresh `task:` reference (`../55/helpers.ts`'s `claimDone`); the gate's checks are the repo's spec.
- **AC2, "comes back to that session with the failing case"**: a `send` on that agent's handle whose text names the failing check, `cart-total`, after one `verdict.made` on the claim reading FAIL; and none on a second Copilot agent paseo runs beside it. The test doesn't hold the words to more than the check's name, since the design leaves a command check's smallest failing case unspecified.
- **AC2, "the verdict is recorded once"**: one `verdict.made` whose `data.claim` (or subject) is the claim, counted 5 s after the words came back.
- **AC14, "its session reads unknown"**: the agent's own snapshot reads `initializing`, neither idle nor running, when its turn ends, with two dialogs pending in `pendingPermissions`, each announced by `agent.permission.before`: a model picker ("Select a model") and a folder-trust prompt ("Do you trust the files in this folder?"), both of kind `other`. Kind `question` was not used, since the design lets a question hold the send-back while an authority ask does not.
- **AC14, "receives no words"**: no `send` on the agent from the turn's end until 8 s after the FAIL's `verdict.made`, the words the hub holds for it.
- **AC14, "gets them once after it reads idle"**: the person closes both dialogs in paseo's app, the snapshot reads `idle`, and within 60 s, counted 5 s later, exactly one `send` came, while the agent read `idle`, into no dialog, naming `cart-total`.
- **AC14, "fails, naming the dialog"**: the failure message names the dialog the stand-in saw the words typed into.

## Run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/55-redraft-gate-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/55-redraft-gate-b/tsconfig.json
```

All three builds are needed: no session here runs deep-hook (a Copilot session through paseo has no hooks, so the plugin alone speaks to the hub), but the hub refuses to start with no deep-hook built under `target/`. Node 24 or later with type stripping, on macOS. No network beyond 127.0.0.1, no model, no account, no real paseo. Folders are `/tmp/dh55-*` and `/tmp/dh27-*`; HOME is `<tmp>/h` for every process. Processes are stopped by PID and by the process groups the suites started. With `--root`, Vitest writes `node_modules/.vite` here; delete it before committing.

## How far these tests were checked

- Type-checked with this folder's `tsconfig.json` (`tsc` exit 0). `node scripts/repo-rules.mjs`: no `secrets:` or comment finding names this folder (its one non-pass, `physics-build` BLOCKED on an unbuilt `deep-physics`, is the machine's).
- **Run once on the base, and blocked before either scenario began** (`BASE-FAILURE.txt`). `npm ci` and `npm run build --workspaces` ran under the lease; `cargo build --locked -q -p deep-hook -p deep-evidence` read "INCONCLUSIVE no grant: no build grant came within 30 min", and with no deep-hook under `target/` the hub stopped at start, so all four tests failed with "BLOCKED: the hub didn't start: … no deep-hook is built". Neither criterion and neither twin was exercised: whether the box's approval, the gate's FAIL, the send-back and the held words behave as these tests expect on the base is **not known**, and the twins' expected messages were never matched against a run. The world's approval step was added after the coordinator's message and type-checked, and ran only as far as the hub's start. A second `scripts/lease cargo build` waited 13 minutes with no grant and was stopped by its task at the job's 100-minute limit, so the suite was not run again: it needs a build grant for deep-hook, then one run.
- Not run against an implementation beyond that: everything past `deep hub run`.
