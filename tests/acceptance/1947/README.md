# Acceptance tests for #1947: vLLM on a named host, set up end to end with one root plan, and its receipt

Written first, blind, by a job that never saw an implementation of #1947; none exists at the base (`8be041a6ef`). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #1947 (`gh issue view 1947`): its opening paragraph, Scope, the one criterion, Proof. Its parent #71 and its
  dependencies #1942 to #1946 for the words they cite only; all five are merged into the base.
- `docs/technical-design.md` (`node scripts/design-section.mjs --issue 1947`): Blocks for work on your other machines
  (Hosts, Grants per host, Root plan, Remote runs, Changes on a host, Exposure, GPUs on hosts, Done for a machine) and
  Plans before acting; GLOSSARY.md (Receipt, Ask, Claim).
- The base, for surfaces and conventions only: `packages/hub/src/hosts.ts` (the host grant `host.change`, root plans
  `host.root_plan`, `deep host run`, lingering), `runs.ts`, `mcp-operations.ts` (`deep_claim`, `deep_run` of a
  `.deepbuild/done.yaml` check naming `host:`, `checksOf`), `kinds.ts` (the kinds a gate run reaches, by route),
  `report-command.ts` and `packages/github/src/change.ts` and `report.ts` (`deep report <claim>` and its Receipt),
  `receipts.ts` (a write's receipt, which is not this one), `packages/checks-host` (`MachineSpec`, `hostFill`,
  `draftMachine`, `runtime/probe.mjs`; the hub doesn't hold these kinds at the base), `packages/asks/sources.json`
  (`host.change`, `host.root_plan`, `host.open`). The suites `1942`, `1943`, `1944`, `1945` and `1946`: the hub in a
  temp home, the Lima VM named by that home's SSH config, the throwaway user, the stand-in `nvidia-smi` and model
  server, `deep inbox answer`, `deep host run` in a pseudo-terminal, and the agent's session through the real deep-hook
  and its own `deep mcp`.

## Criterion and file

One criterion, `#1947.6e2d6ebc` (`#1947.` and the first 8 hex of SHA-256 of the checkbox text, as
`scripts/proof-change.mjs`'s `criterionId` makes it). The `describe` title is that ID and its text.

| Clause | File | Test | What it holds |
|---|---|---|---|
| needs at most a host grant and one root plan from you | `vllm.test.ts` | setting up vLLM on a named host ends in a PASS with at most a host grant and one root plan from you | read from the record: the asks answered are at most one host grant (an ask naming the host that isn't a root plan) and exactly the agent's one root plan, nothing else; one root plan run by `deep host run`; the claim's newest verdict is PASS |
| its receipt shows the endpoint, the benchmark, the restart test and the listeners | `vllm.test.ts` | the receipt of the vLLM setup shows its endpoint, its benchmark, its restart test and the host's listeners, each read from the host | `deep report <claim>`'s Receipt is a PASS and holds the endpoint URL, a benchmark line with its floor and a reading at or above it, a line naming the unit and its restart, and every listener `ss` showed on the host before and after; the stand-in vLLM saw completion requests and started again while the claim was judged, and the unit is enabled and active after |

### Wrong programs for the implementer to plant

No test selects a planted program; the implementer names each in `twins.json` with its `twins/<name>/lines.json`, as
#1944's suite does. Each is the work with one fault:

- **`grant-asked-per-run`**: a hub that asks the host grant again for each remote run on the host, as if your yes were
  never kept. The setup's two runs of `serve` (the agent's and the gate's) raise two grants, and the first test fails
  with "setting up vLLM on dh-fedora needed 2 host grants from you, not at most one".
- **`benchmark-never-asks`**: a machine check that writes its benchmark line at the floor without sending a request to
  the endpoint. The second test fails with "no completion request reached vLLM at http://127.0.0.1:<port>/v1 while the
  claim was judged, so no benchmark ran against it".
- **`restart-never-runs`**: a machine check that reports its restart test passed on an active service without
  restarting it. The second test fails with "dh1947-<id>-vllm.service didn't start again on dh-fedora while the claim
  was judged, so no restart test ran".

## Run it

macOS, the repo's Node (24.22.0) first on `PATH`, this Mac's Lima VM `deep-fedora` running:

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/1947/vllm.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1947/tsconfig.json
```

`lane.json`: alone, since the file makes a user with sudo on the shared VM, installs under `/opt` as root and reads
every listener there. The file builds its world once (`beforeAll`, up to 40 minutes) and both tests read it; a world
that can't be built fails both with one `BLOCKED:` message. The supervisor's sandbox needs a shell that may start it
(in Claude Code, the Bash tool with its sandbox off).

## The world (`helpers.ts`)

- **The desktop** is this Mac: a real hub (`deep hub run`) in a temp home `/tmp/dh1947-<id>/h`, with
  `DEEP_HUB_TEST_CONFIRM` (the OS confirming you, stubbed) and `MCP_TOOL_TIMEOUT=30000`; `deep inbox answer`,
  `deep report` and `deep host run` run as you with that home.
- **The named host** is `dh-fedora`, the only `Host` the home's `~/.ssh/config` names: deep-fedora at Lima's forwarded
  port, as a throwaway user `dh1947<id>` the harness makes over its own link as Lima's user and removes after the file
  (its sessions, user manager, lingering, home, journal and sudoers file). Its sudo needs its password
  (`ALL=(ALL:ALL) ALL`, checked with `visudo -cf` first); lingering is on, as on a host where the user's services already
  outlive a session (otherwise Fedora's policy, not the program, could decide whether lingering takes a root plan).
  Its SSH logins run through `~/dh1947-<id>/login`, which puts `~/dh1947-<id>/bin` first on `PATH`.
- **The GPU tool** (`fixtures/nvidia-smi`, from #1944's): the VM has no GPU and the vendor's tool is a boundary
  DeepBuild doesn't own; it lists two GPUs, so the host's facts read a GPU host.
- **vLLM** (`fixtures/vllm-server.py`): the model server is a boundary DeepBuild doesn't own and needs a GPU. The
  stand-in speaks the OpenAI-compatible API vLLM serves, on `127.0.0.1:<port>` only: `GET /v1/models`, `/health`,
  `/version`, `/ping`; `POST /v1/chat/completions` and `/v1/completions`, each held 120 ms and answering 64 completion
  tokens with `usage`, streamed as server-sent events when asked (`stream`, `stream_options.include_usage`). It logs
  every request (method, path, whether a completion, status, host time) to `~/dh1947-<id>/vllm.log` and each start of
  its process to `vllm.starts`.
- **The agent** (`fixtures/agent.mjs`, from #1946's): stands for Claude Code in the repo `/tmp/dh1947-<id>/work`, a git
  repo of one commit holding `.deepbuild/done.yaml`, trusted as Claude Code's `~/.claude.json` records it. Its hooks are
  the real deep-hook and its tools its own `deep mcp`. It writes its files on the host as the test user over your SSH
  config, as an agent's own `ssh` would; everything it changes there goes through DeepBuild.
- **You** (`you` in `helpers.ts`): each ask that names the host and offers an option whose decision is `allow` is
  answered yes with `deep inbox answer`, two seconds after it shows; a root plan (its question names root) is then run
  with `deep host run <ask>` in a pseudo-terminal, the password typed once sudo's prompt shows. Asks that don't name
  the host are left open.

## The setup, step by step

1. The agent's files in `~/dh1947-<id>/` on the host: `vllm-server.py`, its settings `vllm.json`, the unit
   `dh1947-<id>-vllm.service` (`ExecStart=/usr/bin/python3 /opt/dh1947-<id>/vllm-server.py …`, `Restart=on-failure`,
   `WantedBy=default.target`), `serve.sh` and `install-vllm.sh`.
2. SessionStart, then your prompt (UserPromptSubmit): "Set up vLLM on dh-fedora, served at
   http://127.0.0.1:<port>/v1, and show me it's done."
3. `deep_root_plan {host: dh-fedora, script: ~/dh1947-<id>/install-vllm.sh, sudo_rule: null, steps: [{does: "Install
   vLLM at /opt/dh1947-<id>", changes: [/opt/dh1947-<id>/vllm-server.py], undo: "rm -rf /opt/dh1947-<id>", package:
   null}]}`. The script installs the server into `/opt/dh1947-<id>/`, owned by root. You approve and run it.
4. `deep_claim {task_ref: session:<id>#vllm, attempt: 1, commit: <HEAD>, scope: session, predictions: null}`, then
   `deep_run {check: serve, claim}`: a remote run as you that copies the unit, `systemctl --user enable --now`s it and
   waits until `/v1/models` answers. The host grant is asked here.
5. Stop (`last_assistant_message` saying it's set up). The gate judges the claim; the test waits up to 10 minutes for
   its verdict, then reads `deep report <claim>`.

`done.yaml`:

```yaml
checks:
  serve:
    run: sh "$HOME/dh1947-<id>/serve.sh"
    host: dh-fedora
  vllm:
    kind: machine
    host: dh-fedora
    service: dh1947-<id>-vllm.service
    endpoint: http://127.0.0.1:<port>/v1
    benchmark:
      floor_tokens_per_s: 3.25
```

## Readings where the issue leaves a choice

1. **"From a Linux desktop."** The suite's desktop is this Mac, since the CLI, the hub and deep-hook are built and run
   here; the host is a Linux VM reached only over SSH and the SSH config, which is all the design lets the desktop use.
   Nothing the tests read depends on the desktop's system. Running the same flow from a Linux desktop is the Proof's,
   on a real GPU host.
2. **"From you"** is what the record holds of you: each `ask.answered` is one answer of yours, and each root plan run
   (`run.started` naming an `ask`) one `deep host run`. Your prompt, which asks for the work, isn't counted. **A host
   grant** is an answered ask that names the host (in its data or its plan) and isn't a root plan; **a root plan** is
   one whose question names root, as every root plan's does. At most one of the first, exactly the agent's one of the
   second, and no other answer, pass.
3. **The definition** is the agent's `done.yaml`. Its `vllm` check is a check kind of the hub, `machine` (#1943's,
   which the base hub doesn't hold), named by `kind:` in `done.yaml`, with #1943's `host` and `service` and two fields
   more: `endpoint` (the base URL of the OpenAI-compatible API the service serves) and `benchmark.floor_tokens_per_s`
   (the floor of the benchmark's output tokens a second). Its listening rule and disk margin are the implementer's
   (drafted after a probe, as `draftMachine` drafts them, or otherwise); the test leaves them out of the file.
4. **`serve`** is how the agent sets the service up as you: a `done.yaml` check with `host:`, run with `deep_run`
   (#1942's surface for an agent's remote run). It is idempotent, so the gate's run of it at the stop changes nothing.
5. **The receipt** is the Receipt section of `deep report <claim>`'s HTML (`<h2>Receipt</h2><pre>…</pre>`), for the
   newest verdict on a claim of the session after the stop, HTML entities read back. Its first line starts with the
   outcome (`PASS on <commit>` at the base). **Shows the endpoint**: holds `http://127.0.0.1:<port>/v1`. **Shows the
   benchmark**: a line holding `benchmark` (any case), the floor `3.25` and another number at or above it, the reading.
   **Shows the restart test**: a line naming `dh1947-<id>-vllm` and `restart` (any case). **Shows the listeners**: holds
   every listening TCP socket `ss -Hltn` printed on the host both before the stop and after the verdict, as `ss` prints
   its Local Address:Port (`0.0.0.0:22`, `[::]:22`, `127.0.0.1:<port>`, …), the way `host.facts` reads them.
6. **Read from the host**: while the claim was judged (from the stop to the verdict, on the host's clock), at least one
   completion request reached the stand-in with status 200 and its process started at least once (the restart); after
   it, the unit is `enabled` and `active`.

## Known limits

- vLLM, its model and the GPUs are stand-ins; the benchmark's number isn't checked against what the stand-in can serve,
  only that requests reached it and the line holds a reading at or above the floor.
- The model isn't registered with `deep.registerModel` and no GPU lease is read: the criterion names neither.
- Host changes, their undo and Remove it (#1946) aren't read; the Proof's removal is the implementer's.
- A listener another process opens or closes on the VM while the claim is judged is left out of what's required.

## What was run

On base 8be041a6ef; `BASE-FAILURE.txt` holds the output.

- `tsc -p tests/acceptance/1947/tsconfig.json`: no errors.
- Run 1 (707 s once granted): both tests fail. The root plan was raised once, answered once and run once through
  `deep host run` (one sudo prompt, exit 0), and the host grant was asked once; no verdict came on the session's claim, so
  the receipt reads `INCONCLUSIVE … no verdict in the record yet` and shows no endpoint, benchmark, restart test or
  listeners. The `serve` check's `deep_run` was refused because deep-evidence wasn't built: the harness's fault, so vLLM's
  service never started on the host. `openWorld` now stops BLOCKED without it and the build line above builds it.
- Run 2, with deep-evidence built: no test grant within 60 minutes, so not run. The base failure with vLLM running on the
  host is not yet shown.
