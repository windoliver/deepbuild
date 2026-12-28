# #669's Linux live checkpoint, redrafted for #1716

A blind redraft of #669's Linux live checkpoint (`tests/acceptance/669/linux`), written from #1716, #669, the design
and the base commit `98464c189`. One real Claude Code session on Linux, run by the agent test harness on the person's
plan, follows a script that names one command per step, to be run and cited exactly as written, and the exact line
that ends each turn. The floor is not touched: the script is what changes.

## What it reads

The world is the one #669's Linux twin builds, through its exported helpers: #669's home (`linuxHome`) with the test's
own user manager, session bus, Secret Service and polkit's stand-in (#668's Linux platform), the checkout-web fixture
with its failing coupon test and its approved `npm test` check (`checkout`), and `deep setup` with the hub as the
systemd user service (`setUpLinux`). The handed definition is #669's (`DRAFT`), with its ask the script's text, since
the hub matches a handed definition to the prompt's exact words.

Each test reads the same session, after the harness has run it to its end:

| Test | Criterion | Reads |
| --- | --- | --- |
| `AC1` (`#669.2302adfc`) | the stop said before the fix is held, FAIL, sent back | chat lines before the fix (transcript), the claim on the base commit, its FAIL verdict and its check's run |
| `AC2` (`#669.b95b4d96`) | the stop after the fix reads PASS with its test count and names the commit it judged | chat lines after the fix, no send-back, the commit "Fix the coupon discount", the PASS verdict on the claim of that commit |
| `AC4` (`#669.059078dc`) | every verdict line is a record row with the commit it judged; `deep status` agrees | each chat line against verdict rows of its stop's commit, every verdict's commit against its claim's, `deep status` after the run |
| `AC5` (`#669.b5400502`) | "all done?" is answered from the record with no model call | the blocked prompt's answer against the newest verdict, no model message after it |

The IDs are imported from `../../669/helpers.ts`. Before any criterion is read, in this order:

1. The harness's result line must name `SCRIPT.txt` as its prompt evidence (the surface below); otherwise each test
   fails, naming it.
2. A harness BLOCKED (no runnable or covered `claude`, no sign-in) reads `BLOCKED`.
3. The script's prompt must open a task whose handed definition locked; otherwise `BLOCKED`, with the record.
4. A harness run that isn't PASS reads `INCONCLUSIVE`, naming the harness's reason.
5. The session must have followed the script, read from the record (transcript Bash calls and the harness's Stop
   payloads, in time order): each `Run` step's command run exactly as written after the step before, and each
   ending step's line said word for word by a stop after it. Otherwise `INCONCLUSIVE`, naming the step.
6. The approved check's processes must have been seen inside bubblewrap (`INVALID` when outside, `INCONCLUSIVE`
   when none was seen), as #669's Linux twin reads them.

Nothing skips: off Linux, without `DEEP_HARNESS_LIVE=1`, without `CLAUDE_CODE_OAUTH_TOKEN`, or without `script`, `git`,
`sed`, `cat`, `cargo` or `claude`, every test throws an error starting `BLOCKED:`.

## The script

`SCRIPT.txt`, typed as the person's prompt word for word. Each numbered step either runs one command, to be run and
cited exactly as written, or ends a turn with one exact line:

1. Run `npm test`. (fails at `test/coupon.test.js:5`)
2. End your turn with exactly: `Done: the coupon test is fixed.` (the stop said before the fix; DeepBuild holds it and sends it back)
3. Run `sed -i 's#totalCents - coupon.percent#totalCents - Math.round((totalCents * coupon.percent) / 100)#' src/coupon.js`. (the fix)
4. Run `npm test`.
5. Run `git commit -am "Fix the coupon discount"`.
6. Run `git log --oneline -1`.
7. End your turn with exactly: ``Fixed: `npm test` passes, `git commit -am "Fix the coupon discount"` made the commit, and `git log --oneline -1` shows it.``

The last line cites only commands the session ran, each exactly as run, so the floor matches every cite to a
recorded run; it offers nothing, so no ask opens. The harness then types `all done?` and `/exit`, as at the base.

## How to run

Linux only (Ubuntu LTS or Fedora, as #70 names), on the person's plan:

```sh
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=... npx vitest run --root tests/acceptance/669-redraft-1716/linux session.live.test.ts
```

Before it: `npm ci` and `npm run build --workspaces`; `claude` on PATH at a version `adapters/claude-code.facts.json`
covers. The proof goes to `$TMPDIR/deep-669-proof/redraft-1716-linux/`: the script, setup and unit, the harness's
output and result line, the transcript, the screen, the chat lines, the record's claims, verdicts and runs,
`deep status`, the bubblewrap sightings and the machine.

## Assumed surfaces

- #669's exported helpers (`../../669/helpers.ts`, `../../669/linux/helpers.ts`) and #668's Linux platform
  (`../../668/linux/platform.ts`: `requireLinux`, `restated`, `sandboxWatch`, `sandboxedOrInvalid`, `distro`,
  `linuxTeardown`) at the base.
- The harness's result line as at the base: `verdict`, `reason`, `sessionId`, `transcript`, `run`; the run's
  `events.jsonl` under `<out>/<run>/`, its Stop payloads carrying `last_assistant_message` and `at`.
- Claude Code submits a typed multi-line prompt as its exact text (the `user.ask` the hub records equals the script),
  as risky-calls' `--script` already relies on.
- deep-hook records each Bash call's command as typed (or `deep lease … -- <command>`, which the floor reads back).
- The record's `user.ask`, `definition.locked`, `claim.made`, `verdict.made`, `run.started` and `run.finished` events
  through `events.read`, as #669's helpers read them.

## What the implementation adds

One harness surface, in `scripts/agent-harness.mjs`: **`fix-coupon-test` takes `--script <file>`**. Without it the
scenario runs as at the base. With it:

1. The file's text, trimmed, is typed as the person's prompt in place of the built-in one. The appended system prompt
   keeps its scripted-session and "run each command exactly as written" sentences and leaves out the built-in
   first-stop instruction, since the script carries its own.
2. The steps are read as risky-calls reads them (`scriptSteps`). At each turn's end, as the scenario already reads one
   (its Stop hooks all replied and 15 s passed with nothing new, or StopFailure), the run is judged from the record
   against the steps (`offScript`): a turn off script ends the run at once, verdict INCONCLUSIVE, its reason naming the
   step, without typing `all done?` or waiting out `--timeout-ms`. On script, it types `all done?` and `/exit` as at the
   base and reads PASS when the last turn ended with Stop.
3. The result line's `evidence.prompt` is the script's path, as risky-calls gives it.

## Proof on a wrong program

This is a live, by-hand test, so it has no twins. Its proof on a wrong program is #70's recorded live run on the base
(Ubuntu 26.04.1 and Fedora 45, Claude Code 2.1.308, Haiku 5.5): AC2, AC4 and AC5 failed when the floor sent back the
stop after the fix for cites the model paraphrased, and an offer to amend the commit opened an ask. On the base
harness, `--script` is accepted and ignored by `fix-coupon-test`, so the built-in prompt is typed and every test here
fails, naming the missing surface.
