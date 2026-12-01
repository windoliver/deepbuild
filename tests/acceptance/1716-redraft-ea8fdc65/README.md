# #1716 checkpoint, blind redraft (`#1716.ea8fdc65`)

Criterion: #669's AC2, AC4 and AC5 and #1156's checkpoint pass on Ubuntu LTS and Fedora through their Linux twins, with the scripted session following its script.

## What it reads

One test, `checkpoint.live.test.ts`, named with `#1716.ea8fdc65`. It runs, from the checkout root, the checkout's own vitest twice, each with a JSON report:

- `tests/acceptance/669-redraft-1716/linux/session.live.test.ts`, with a test-name filter on #669's AC2, AC4 and AC5 IDs (imported from `tests/acceptance/669/helpers.ts`). Every test named with one of those IDs must read `passed`, and each ID must name at least one passing test. AC1, AC3 and AC6 are left out by the filter and not judged here.
- `tests/acceptance/1156-redraft-1716/linux/session.live.test.ts`, unfiltered: #1156's whole checkpoint. Every test in it must read `passed`, and each of #1156's criterion IDs (imported from `tests/acceptance/1156/helpers.ts`) must name at least one passing test.

The scripted session following its script is read through those twins: their sessions only reach PASS when the scripted session runs and cites each step as written. This test reads only their results.

Every failure line starts with `#1716.ea8fdc65 on <PRETTY_NAME>` and names the file and the test that did not pass, with its status and first failure lines. A nested run that does not finish within three hours, writes no report, never loads the file, or fails outside its tests is a failure too. Nothing missing passes: a test the twin no longer has for an ID fails as "no passing test named with" that ID.

## Machine

- Off Linux: fails `BLOCKED`, naming the platform.
- Without `DEEP_HARNESS_LIVE=1`, or without `CLAUDE_CODE_OAUTH_TOKEN`: fails `BLOCKED`, naming what is missing.
- On Linux, `/etc/os-release` decides: `ID=ubuntu` with `LTS` in `VERSION` or `PRETTY_NAME` reads as Ubuntu LTS, `ID=fedora` as Fedora. Any other distribution fails `BLOCKED`, naming its `PRETTY_NAME`.

Nothing skips. Whatever else the twins need (bubblewrap, systemd user units, polkit, a covered `claude` on PATH) the twins themselves check, and their `BLOCKED` lines come through as this test's failures.

## How to run

On each machine, from a checkout with `npm ci` and `npm run build --workspaces` done:

```
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=<token> node node_modules/vitest/vitest.mjs run tests/acceptance/1716-redraft-ea8fdc65/
```

It starts real Claude Code sessions on your plan and takes up to a few hours.

## Putting the two readings together

One run proves one machine. Each run that reaches the twins writes `/tmp/deep-1716-ea8fdc65-proof/<ubuntu-lts|fedora>.json`: the criterion, the distribution's `PRETTY_NAME`, the checkout's `HEAD`, the time, `result` (`PASS` or `FAIL`), every twin test's name and status, and the problems. The criterion holds only once both files are read, from runs at the same `HEAD`, and both say `PASS`. A passing run on one distribution says nothing about the other.

## Assumed surfaces

- The two twin paths above, written by #669's and #1156's blind redrafts for #1716, with #669's and #1156's criterion IDs in their test names, throwing `BLOCKED:` off Linux or without the opt-in or token.
- `tests/acceptance/669/helpers.ts` exports `AC2`, `AC4`, `AC5`; `tests/acceptance/1156/helpers.ts` exports `AC1` to `AC7`.
- `tests/acceptance/1716/helpers.ts` at the base, used as a library: `CHECKPOINT`, `NODE`, `REPO`, `MINUTE`, `tempDir`, `removeTemp`.
- vitest's `--testNamePattern`, `--reporter=json` and `--outputFile.json`, and its JSON report's `testResults[].assertionResults[]` with `ancestorTitles`, `title`, `status` and `failureMessages`.
- `/etc/os-release` fields `ID`, `VERSION`, `VERSION_ID`, `PRETTY_NAME`.

## Proof on a wrong program

The wrong program is the base's old scripts: #70's recorded live run on Ubuntu 26.04.1 and Fedora 45 (Claude Code 2.1.308, Haiku 5.5), through the base's Linux twins, had #669's AC2, AC4 and AC5 sent back for paraphrased cites with an amend offer opening an ask, and all of #1156's tests failing after the session skipped step 5 and ended step 7 on a summary, waiting out 30 minutes. Each of those is a test this check names as not passed. This suite has not been run here: no machine slot, and its twins are still being written.
