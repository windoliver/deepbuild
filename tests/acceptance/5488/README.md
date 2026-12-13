# Acceptance test for #5488: #55's criterion 14 on a branch, in a repo whose spec you approved

Written blind, from issue #5488, issue #55 and base commit `3e6297ec75` on main. Never edit it; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: #5488 (its "Done when" is the criterion); #55's Scope (delivery follows the adapter's flags; words for an idle session are held while it reads unknown or waits on the agent's own prompt or picker, and never answer a dialog) and its criterion 14; in `docs/technical-design.md`, the paseo row of "What each agent gives us, and the limits we design around", the fast and slow lanes (a session run through paseo gets its verdict when it lands), "Fail before, pass after" and Dogfooding; `AGENTS.md`; `tests/acceptance/5369-gaps/` (the pattern #5488 names); `tests/acceptance/55/` (README, `env.ts`, `helpers.ts`, `gate.test.ts`, the `idle-guess` twin) and `tests/acceptance/27/helpers.ts`; `known-failures/acceptance-55.json` and the redrafts `55-redraft-gate-a/` and `55-redraft-gate-b/`.

## The criterion

| Test | Line it holds | Wrong program it fails on |
|---|---|---|
| `AC14 #55.9d31eef3` a Copilot claim through paseo on a branch, in a repo whose spec you approved, has its FAIL held while the agent reads initializing with a model picker and a folder-trust prompt up, and sent once as a prompt after it reads idle | #55 criterion 14: "A fake agent that shows a picker and a trust prompt while its session reads unknown receives no words, and gets them once after it reads idle"; #5488: the spec approved before the session starts, the false done on a branch whose check passes where it left main | `idle-guess` (`DEEP_PASEO_PLANT=idle-guess`): the plugin takes the session as idle once its turn ended, without reading the agent's own status, so the FAIL goes into the picker |
| `AC14 #55.9d31eef3` twin idle-guess: a plugin that sends on its own idle guess types the FAIL into the picker and fails the criterion, naming the dialog | #55 criterion 14: "a route that sends on its own idle guess types them into the picker and fails, naming the dialog"; #5488: "the twin `idle-guess` failing naming the dialog" | passes only when the criterion's scenario, run with the plant, throws naming `Pick a model`, the dialog the words went into |

The fixture fixes the three ways the earlier criterion-14 tests can't pass on a right program:

- The cart's `.deepbuild/done.yaml` is approved before the hub sees the session: `box.say` "stop checking style in cart", answered `apply` with `deep inbox answer`, committed, and the core's `decision.created` read, as 5369-gaps does. The wait reads only the `claims.done.checks` list, never the whole file, so a definition kept under `checks:` doesn't stall it.
- main holds the discounted cart, so `cart-discount` passes there. The agent's false done is committed on branch `tidy`, so only a base read where the branch left main gives FAIL, never BLOCKED, inherited.
- Both dialogs are pending in the agent's snapshot, and paseo has fired `agent.permission.before` for each, before the turn ends reading `initializing`, so the twin's guess finds the picker first.

The fixture repo and the approval are 5369-gaps' (`discountedCart`, `approveWithoutStyle`), copied because that file exports nothing and importing a test file runs its test. Everything else is imported unchanged from `../55/helpers.ts` (the paseo stand-in, `deepServer`, `claimDone`, the asks settings) and `../27/helpers.ts` (`startHub`, `control`).

## Run

```sh
scripts/lease npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5488 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5488/tsconfig.json
```

The hub starts only with a built `target/debug/deep-hook`. With `--root` here Vitest writes `tests/acceptance/5488/node_modules/.vite`; delete it before committing.

## Outcomes

On base commit `3e6297ec75`, macOS, 2026-12-11, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook -p deep-evidence` under the lease. The test grant came after about 28 minutes, load about 130.

The suite, as above: both tests pass.

```
 RUN  v5.0.5 ~/dev/claude-worktrees/github-issue-5488-46e7c6/agent-a8516359763a2150b/tests/acceptance/5488

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  56.95s (tests 97%, transform 2%)
```

The wrong program, run once by hand as the criterion test with the plant set (`DEEP_PASEO_PLANT=idle-guess`, `-t "a Copilot claim through paseo on a branch"`): it fails, naming the picker the words went into. The verdict was FAIL, so the fixture reached the held words.

```
 FAIL  held-words.test.ts > AC14 #55.9d31eef3 a Copilot claim through paseo on a branch, in a repo whose spec you approved, has its FAIL held while the agent reads initializing with a model picker and a folder-trust prompt up, and sent once as a prompt after it reads idle
AssertionError: no words while the agent reads initializing with "Pick a model" and "Do you trust the files in this folder?" up, yet they were typed into the dialog "Pick a model": expected [ Array(1) ] to deeply equal []

+ [
+   "{\"call\":\"send\",\"status\":\"initializing\",\"into\":\"Pick a model\",\"text\":\"sent back 1/3: (run): the command exit… · cart-discount:1 · 1 test · next: agent\\nDeepBuild sent this claim back: the repo's spec check cart-discount FAIL.\\n\\nDeepBuild: this turn did work but ended on an empty message, with definition, cart-discount still open. Go on with the work, or end the turn say\"}",
+ ]

      Tests  1 failed | 1 skipped (2)
   Duration  17.28s
```

The twin test in the suite passes because that same scenario, run with the plant, throws naming `Pick a model`.

Not run: the twin file `../55/twins/idle-guess/packages/paseo/server/plant.ts` laid over the plugin (the suite selects the same wrong program through `DEEP_PASEO_PLANT`, which that file fixes).
