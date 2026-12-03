# RemoteHostAndRootPlan

A TLA+ model of the hub's remote runs and root plans (`packages/hub/src/hosts.ts`), with each behavior moving one of three parts (#4468):

- `start`: a run's start on a host (`start`, `READ_BACK`). The hub sends a start at most twice. On the host, `mkdir` of the run's folder locks the token, `systemd-run` queues its unit, and `state` is written last. The SSH link may drop at any step, and the host may reboot, which takes the queued unit with it. `NoStrandedRemoteToken`: a read-back never says `unknown` about a folder whose unit never ran. `StartsAtMostOnce`: the run's command begins at most once.
- `root`: a root plan's run (`ROOT_RUN`, `RAN`). Root makes the run's folder and files one by one, runs the script, and may crash partway. Another local user tries every file made so far. `RootPlanOutputsPrivate`: no one but root and you reads any of them. `RanReadsRootPlan`: what you read back says `running`, `crashed` or `ended` as the run is.
- `follow`: two followers of one run reconnecting at once (`FOLLOW`). The old follower shares its process group with a sibling. `SafeFollowerReconnect`: the sibling is never stopped, and once both have reconnected exactly one follower is alive.

`RemoteHostAndRootPlan.cfg` is the hub's design. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-read-back` | the base's `READ_BACK`: polls `state`, then says `unknown` | `NoStrandedRemoteToken` |
| `no-start-lock` | a read-back that doesn't wait out a start still running, then clears its folder | `StartsAtMostOnce` |
| `world-readable` | the base's `ROOT_RUN`: `umask 022`, `mkdir -m 0755` | `RootPlanOutputsPrivate` |
| `no-pid` | `RAN` with no pid record: a missing exit reads the same whether the run goes on or crashed | `RanReadsRootPlan` |
| `no-flock` | the base's `FOLLOW`: reads and replaces `follower` with no lock | `SafeFollowerReconnect` |
| `group-kill` | the base's `kill -- "-$p"` | `SafeFollowerReconnect` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RemoteHostAndRootPlan.cfg RemoteHostAndRootPlan.tla
```

`TLC-RUN.txt` holds one run of each config. #4422 runs this folder in the local preflight.

# AgentEndToEndClosure

A TLA+ model of an agent closing its task through the hub's MCP tools (`packages/hub/src/{tools,mcp-operations}.ts`, #4446): it claims with `deep_claim`, runs its checks with `deep_run`, and may slip once, calling a misspelt tool or giving a malformed commit. Each constant is one thing the hub does:

- `Defaults`: `deep_claim({})` binds the session's task, the next attempt, the worktree's HEAD and scope `session`, so no turn is spent on `git rev-parse HEAD` or looking up `task_ref` and `attempt`.
- `Batch`: `deep_run({ check: "all" })` runs every check the spec names in one call, of `Checks` checks.
- `Explicit`: `deep_run` has its own case, and a tool the hub doesn't answer is refused `not_found`, never run as a check.
- `Hints`: every refusal comes with a structured `next`, a call to make or a code's page, so the agent's next turn acts on it.

`ZeroBoilerplateTurns`: no turn is a lookup or a second `deep_run` for one more check. `NoDeadEndOrLoop`: no refusal leaves the agent with no next call, no unknown tool runs a check, and the task closes in two turns plus one per slip.

`AgentEndToEndClosure.cfg` is the hub's design. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `needs-head` | `deep_claim` requires `commit`, `task_ref` and `attempt` | `ZeroBoilerplateTurns` |
| `one-check-a-call` | `deep_run` takes one check a call | `ZeroBoilerplateTurns` |
| `default-runs-check` | the switch's `default:` runs `runCheck` | `NoDeadEndOrLoop` |
| `bare-refusals` | refusals carry prose alone, with no `next` | `NoDeadEndOrLoop` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config AgentEndToEndClosure.cfg AgentEndToEndClosure.tla
```

The model is of the protocol, not the code: the hub's tests (`packages/hub/test/claim-defaults.test.ts`) and `tests/acceptance/4446` hold the code to each constant.
