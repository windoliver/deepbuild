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
