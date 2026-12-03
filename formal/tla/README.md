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

# LeaseKernel

A TLA+ model of the lease table (`packages/leases/src/index.ts`) and the record's leases projection and lifecycle gate (`packages/record/src/{projections,lifecycle}.ts`), on one host, an exact key held exclusive or shared, and a pool of `PoolSize` units (#4414). A lease's host only decides which leases can conflict, and `packages/record/test/lifecycle.test.ts` holds the two-host cases; a run of the fix with `Hosts = {local, spark}` passed 8.4M distinct states with no violation before its 300 s bound. Two lease tables share one record. Each decides on what it read of the record, then appends `lease.acquired`; the other's append can land between the two, and the record's gate refuses whichever conflicts with a lease it holds. A table tells its caller granted only once it reads its append back held. A run's process goes `starting`, `tracked`, `ended` (or is cleaned up before it is tracked); a table releases its own leases.

- `MutualExclusion`: no two leases the callers were told they hold, or the record holds, conflict on one host's key (two holders, either exclusive), and no table holds more than `PoolSize` of a pool on a host. A pool's size is its table's; the record does not bound it across tables.
- `NoProjectionOverwrite`: every lease the record holds has its own row in the projection.
- `NoEarlyRelease`: no lease is released while its run's process is starting or tracked and not proven ended.

Each run appends at most `MaxIds` leases; `IdsSpent` is the end once they are spent, so TLC still reports any other state with no next step as a deadlock. Hosts, holders and tables are interchangeable, so each config checks one state of each `Symmetric` class; the fix's check takes about 20 s with one worker, within the 100 s that `tests/acceptance/4414/model.test.ts` gives it.

`LeaseKernel.cfg` is the fix. Each other `.cfg` plants one wrong program:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `keyed-by-key` | the projection keyed by `(kind, key)` | `NoProjectionOverwrite` |
| `no-gate` | `lease.acquired` moves `requested -> held` with no guard | `MutualExclusion` |
| `ignores-refusal` | a table tells its caller granted without reading back the record's refusal | `MutualExclusion` |
| `release-while-starting` | `release()` reads only tracked processes, not a run whose process is starting | `NoEarlyRelease` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config LeaseKernel.cfg LeaseKernel.tla
```
