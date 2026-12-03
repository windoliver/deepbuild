# #668.3ee80c65, second blind redraft: deep doctor after setup and a session, and with DeepBuild's hook entry removed by hand

This is the second blind redraft of #668's criterion `#668.3ee80c65` (its AC4), written from #668, #1713 and #3596, the design and base commit 152ff3a5e only.

#668's AC4 reads: "`deep doctor` exits 0 with every item OK or "not checked"; with DeepBuild's hook entry removed by hand it names the missing installation with its exact fix and exits non-zero". #1713 found that the doctor can't exit 0 right after setup with no app running, since an item not checked makes it exit 3. #3596 settled it, and the design now says it: `deep doctor` exits 1 when an item failed, else 3 when one wasn't checked, else 0, and a warning changes neither. #3596's scope words this redraft as: after setup and the session no item of `deep doctor` is failed and it exits 0 or 3, and the entry removed by hand is still named with its fix.

## What it proves

`doctor.test.ts`, three tests, each tagged `#668.3ee80c65`, run in order on one machine:

1. After `deep setup` and a scripted Claude Code session in checkout-web, `deep doctor --json` lists its items with none at level `fail`, and `deep doctor` and `deep doctor --json` each exit 0 or 3.
2. With DeepBuild's `PreToolUse` hook entry removed by hand from the Claude Code user settings (the person's own hook beside it kept), an item of `deep doctor --json` that isn't OK names the missing `PreToolUse` entry and gives a `deep` command as its fix; `deep doctor`, as a person reads it, shows that item's words and its fix; and `deep doctor` exits non-zero.
3. The fix is exact: each `deep` command the naming item gives is run as written, after which DeepBuild's `PreToolUse` entry is back in the user settings, no item of `deep doctor` is failed, and it exits 0 or 3.

## How the machine is set up

- A temporary folder under `/tmp` whose `h` folder is HOME for every process the suite starts, so `~/.claude/settings.json` and `~/.deepbuild` are the test's own. The settings hold one `PreToolUse` hook of the person's own before setup.
- PATH is the suite's `bin` folder, then `/usr/bin:/bin:/usr/sbin:/sbin`: `node`, a Claude Code stand-in `claude` that answers `--version` with the newest version `adapters/claude-code.facts.json` covers and `claude auth status` as signed in, and a `loginctl` stand-in that reads lingering on. No other agent is on PATH, and no `DEEP_`, `CLAUDE`, `CODEX`, `XDG_` or API billing variable of the runner's reaches a child.
- The login service: `DEEP_HUB_LAUNCHER` names `fixtures/service-manager.mjs`, a stand-in service manager that reads the service definition setup writes (launchd plist or systemd unit) and starts its program with its environment, once, recording the PID. `DEEP_HUB_TEST_CONFIRM` stands in for the OS confirming you, so setup enrolls no Secure Enclave key.
- `DEEP_DOCTOR_CANVAS_TARGET` points at an empty folder, so the canvas items read the build state setup leaves, no canvas binary built, whatever the checkout's own `target/` holds.
- checkout-web is a fresh git repo with a cart total that ignores quantities and a test that fails on it.

## How it runs the doctor and the session

`deep setup` runs from the built CLI with its working folder in checkout-web, and must exit 0. The scripted session then fires every hook entry of `~/.claude/settings.json` the way Claude Code runs them (`/bin/sh -c`, the payload on stdin, matchers by tool name, async and asyncRewake entries in the background): SessionStart, a typed prompt, the failing test run (`PostToolUseFailure`), an Edit of `cart.mjs`, the passing test run, a commit, Stop and SessionEnd, with a transcript written as it goes. The suite reads `deep doctor` and `deep doctor --json` after it, edits the settings file by hand, reads both again, runs the named fix, and reads both again.

A missing build, a setup that doesn't exit 0, or a session whose DeepBuild hook runs don't exit 0 make a test fail `BLOCKED`, naming it. An entry that comes back before the doctor read the settings fails it `INCONCLUSIVE`.

## Running it

Built first: `npm run build --workspaces` (the CLI at `packages/cli/dist/main.js`). The suite builds deep-hook itself once, `cargo build --locked -q -p deep-hook`, the program setup's entries run; nothing else is built. No hub is started by hand: setup starts it through the stand-in service manager, and the suite stops every process it started by PID at its end and removes its temporary folder.

```
npx vitest run tests/acceptance/668-redraft2-3ee80c65/
```

It spends no plan usage: no real Claude Code runs. On Linux, the doctor's `hub.polkit` item fails on a machine where polkit doesn't know `dev.deepbuild.confirm`; install the policy first, as that item's fix says.

## Planted wrong programs

`twins.json` names four, each a whole-line change under `twins/<name>/lines.json`:

- `doctor-trusts-setup-record`: the doctor takes every recorded entry as present and never reads the settings file, so the removed entry goes unnamed (test 2, and test 3 finds no fix to run).
- `failed-item-exits-0`: a failed item exits 0, so the doctor with the entry removed exits 0 (test 2).
- `fix-puts-nothing-back`: the missing entry's fix is `deep doctor` again, which puts nothing back, so the doctor still fails it after the fix ran (test 3).
- `canvas-unbuilt-fails`: the canvas items fail while no canvas binary is built, as they did before #3596, so the doctor after setup and the session has failed items (test 1).
