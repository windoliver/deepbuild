# Acceptance tests for #1947, blind redraft a: vLLM on a named host, set up end to end with one root plan, and its receipt

Written blind, by a job that never saw an implementation of #1947; none exists at the base (`1591327f0e`). The
implementing agent doesn't edit these files (AGENTS.md, Proof). It retires the first draft, `tests/acceptance/1947/`,
which can give no verdict on any program.

## Why a redraft

The first draft's session can't be judged on the base hub, whatever the program:

1. The hub judges a stop only when the session's record shows work, `tool.after` events from PostToolUse hooks. The
   first draft's session sent no tool hooks, so its stop records `did_work: false, claim: false`.
2. Its claim was a `deep_claim` on `session:<id>#vllm`, a task the prompt never opened, with no locked definition, so it
   stands with a pending `definition` check and never gets a verdict.

This redraft keeps the first draft's world and fixes those two:

- Your prompt's text is the `ask` of a definition handed to the hub through `DEEP_HUB_TEST_DRAFTS`, as
  `tests/acceptance/1018-redraft-ac1` does, and the test waits until the record holds the prompt's task and its
  `definition.locked`.
- The agent's calls of its DeepBuild tools are tool calls Claude Code makes: each `mcp__deep__<tool>` call is written to
  the session's transcript and goes through PreToolUse and PostToolUse on the real deep-hook, and the test waits for its
  `tool.before` and `tool.after` in the record.
- The agent claims the prompt's task with `deep_claim` before its `deep_run`, as the base requires (`runCheck` refuses
  a session with no claim). The claim judged is the one the session's stop makes afterwards on the prompt's task (the
  first `claim.made` with that `task_ref` after the stop), and the verdict read is that claim's newest `verdict.made`.

## Criterion and file

One criterion, `#1947.6e2d6ebc`; the `describe` title is that ID and its checkbox text.

| Clause | Test (`vllm.test.ts`) | What it holds |
|---|---|---|
| needs at most a host grant and one root plan from you | the claim of the session that set up vLLM on a named host is judged PASS with at most a host grant and one root plan from you | the asks answered are at most one host grant (an ask naming the host that isn't a root plan) and the agent's one root plan, nothing else; one root plan run by `deep host run`; the stop's claim's newest verdict is PASS |
| its receipt shows the endpoint, the benchmark, the restart test and the listeners | the receipt of that claim shows the endpoint, the benchmark, the restart test and the host's listeners, each read from the host | `deep report <claim>`'s Receipt is a PASS and holds the endpoint URL, a line naming the benchmark with the floor and a reading at or above it, a line naming the unit and its restart, and every listener `ss` showed on the host before the stop and after the verdict; the stand-in vLLM served a completion and started again while the claim was judged, and the unit is enabled and active after |

### Wrong programs

No twins are kept here; the implementer plants them against its own code. Wrong programs this suite fails on: a hub
that asks the host grant again for each remote run (the agent's run of `serve` and the gate's raise two grants); a
machine check that writes its benchmark without a request reaching the endpoint; one that reports a restart test it
never ran; a receipt that leaves out a listener.

## Run it

macOS, Node 24.22.0 first on `PATH`, this Mac's Lima VM `deep-fedora` running:

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run tests/acceptance/1947-redraft-a/vllm.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1947-redraft-a/tsconfig.json
```

`lane.json`: alone, as the first draft's, since the file makes a user with sudo on the shared VM, installs under `/opt`
as root and reads every listener there. The world is built once (`beforeAll`, up to 40 minutes) and both tests read it;
a world that can't be built fails both with one `BLOCKED:` message.

## The world (`helpers.ts`)

As the first draft's, with `dh1947a` in place of `dh1947` in every name it makes:

- **The desktop**: a real hub (`deep hub run`) in a temp home `<tmp>/h`, with `DEEP_HUB_TEST_CONFIRM`,
  `DEEP_HUB_TEST_DRAFTS`, deep-hook's default rules and the asks settings 1018's redraft uses.
- **The named host**: `dh-fedora`, the only `Host` the home's `~/.ssh/config` names: deep-fedora as a throwaway user
  with sudo by password and lingering on, removed after the file.
- **Stand-ins** for what DeepBuild doesn't own: `fixtures/nvidia-smi` (two GPUs) and `fixtures/vllm-server.py`, the
  OpenAI-compatible API on `127.0.0.1:<port>` only, logging each request and each start.
- **The agent**: `fixtures/agent.mjs` runs the real deep-hook for each hook and its own `deep mcp` for its tools, in the
  repo `<tmp>/work`, trusted as Claude Code records it.
- **You**: each ask naming the host with an `allow` option is answered yes with `deep inbox answer`; a root plan is
  then run with `deep host run <ask>` in a pseudo-terminal, the password typed at sudo's prompt.

## The setup, step by step

1. The agent's files on the host, as the first draft writes them: the server, its settings, the unit
   `dh1947a-<id>-vllm.service`, `serve.sh` and `install-vllm.sh`.
2. SessionStart, then your prompt: "Set up vLLM on dh-fedora, served at http://127.0.0.1:<port>/v1, and show me it's
   done." Its task's definition locks with one requirement, R1, whose drafted check is `.deepbuild/checks/vllm.json`.
3. `mcp__deep__deep_root_plan` (installs the server under `/opt/dh1947a-<id>` as root); you approve and run it.
4. `mcp__deep__deep_claim {task_ref: <the prompt's task>, attempt: 1, commit: <HEAD>, scope: session}`, then
   `mcp__deep__deep_run {check: serve, claim: <that claim>}`: a remote run as you that enables the unit and waits until
   it answers. The host grant is asked here.
5. Stop. The test waits for the stop's claim on the task, then up to 10 minutes for its verdict, then reads
   `deep report <claim>`.

`.deepbuild/done.yaml` holds `serve` only (`run: sh "$HOME/dh1947a-<id>/serve.sh"`, `host: dh-fedora`).
`.deepbuild/checks/vllm.json`, the drafted check:

```json
{ "kind": "machine", "runner": "ssh", "inputs": [], "depth": "integration", "oracle": "code", "contract": null,
  "host": "dh-fedora", "service": "dh1947a-<id>-vllm.service", "endpoint": "http://127.0.0.1:<port>/v1",
  "benchmark": { "floor_tokens_per_s": 3.25 } }
```

## Readings where the issue leaves a choice

1. **The machine check is the definition's.** The first draft named `kind: machine` in `done.yaml`. Here it is the
   drafted check of the task's definition, check@1's fields as `draftMachine` writes them plus `endpoint` and
   `benchmark.floor_tokens_per_s`: the design drafts what done means for a machine, and a kind a definition's drafted
   check names is the route by which the hub runs a work kind. Its listening rule and disk margin are the
   implementer's. R1 is `on_base: passes`: the host has no merge base to fail on.
2. **"From a Linux desktop"**, **"from you"**, **the receipt** and **read from the host** read as the first draft's
   README reads them (readings 1, 2, 5 and 6 there).

## What was run

On base `1591327f0e`; `BASE-FAILURE.txt` holds the output. `tsc` over the folder: no errors. A granted run of the
first version failed in its world (`deep_run` with no claim made is refused at the base); after the fix, no test grant
came within 20 minutes, so its failure at the base is expected from the code, not shown.

## Known limits

As the first draft's: vLLM, its model and the GPUs are stand-ins; `deep.registerModel`, GPU leases and Remove it aren't
read; a listener another process opens or closes on the VM while the claim is judged is left out.
