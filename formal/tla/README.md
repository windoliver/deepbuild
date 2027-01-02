# TLA+ models of the hub

Each model's own `.cfg` is the hub's design; each other `.cfg` of that model plants one wrong program, and TLC must find its invariant violated.

## SpoolAndPowerCut

A TLA+ model of deep-hook's spool and the hub's replay of it (`crates/deep-hook/src/spool_file.rs`, `packages/hub/src/spool.ts`), with two hooks spooling while the hub replays (#4418). It models what #4418 built, one shared `spool.jsonl` with each writer's path check and retry, not the issue's per-hook `spool/<ulid>.hook` files. A hook opens `spool.jsonl` (making it when it's gone), appends its line, then looks whether the path still names the file it wrote and, if not, writes the line again, three tries in all. The hub moves `spool.jsonl` aside and reads the moved file with no wait, replays each line and makes a FULL commit, then reads the file again and replays what landed since, removing it only once a read after a FULL commit finds nothing new. A line already in the record tries no host again. With writers that look at the path, the read again only spares a writer its next try: `NoLostSpooledEvent` holds without it. The hub may crash once at any step, keeping its commits, and the power may go once, taking every commit since the last FULL one and what it did with them.

- `NoLostSpooledEvent`: a hook that finished its spool has its event in the record or its line in a file the hub will still read.
- `AtMostOnceSideEffects`: no hook's side effects in the record (its asks, holds, counters and its network try's reading) happen twice, a line spooled twice or a file replayed again after a crash before its removal included. A replayed line's network try and its event are one step here: the hub tries no host for a hook whose event is committed, but a crash between a try and its event's commit, or a power cut, can try the host again.

`SpoolAndPowerCut.cfg` is the hub's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-recheck` | a writer that doesn't look at the path after its write, so a line it writes to the moved file once the hub removed it is never read | `NoLostSpooledEvent` |
| `ungated` | the base's replay: each line's network try runs whether or not its event is in the record already | `AtMostOnceSideEffects` |
| `removes-before-sync` | a file removed with its events in NORMAL commits only | `NoLostSpooledEvent` |

## RemoteHostAndRootPlan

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

## MultiDeviceAndChannels

A TLA+ model of three hub protocols shared by several people and devices (#4469), with each behavior moving one of them:

- `invite`: two redeems of one single-use invite (`packages/hub/src/people.ts`), with a power cut. `SingleUseInviteAtomic`: at most one redeem gets a credential.
- `revoke`: a person's credential revoked while two of their sockets are open (`packages/hub/src/server.ts`). `ImmediateRevocationDisconnect`: no frame is served once the credential is gone, and the revoke's reply leaves none of their sockets open.
- `channel`: one ask's thread on one channel (`packages/hub/src/channels.ts`), whose sends may time out whether or not the card landed, whose card may be redrawn, with one hub restart. `NoDuplicateChannelSendOnRestart`: a card that landed before the restart is never sent again after it, its revision never goes down, and a thread whose send was tried still reads tried.

`MultiDeviceAndChannels.cfg` is the hub's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `unlocked-redeem` | each redeem reads the invites, then writes them back | `SingleUseInviteAtomic` |
| `unsynced-redeem` | a spent invite is written without a sync, so a power cut brings it back | `SingleUseInviteAtomic` |
| `no-live-check` | a frame is served without reading whether its credential still counts | `ImmediateRevocationDisconnect` |
| `no-sever` | the revoke leaves the person's sockets open | `ImmediateRevocationDisconnect` |
| `ram-threads` | a thread's state lives in memory only | `NoDuplicateChannelSendOnRestart` |
| `tried-after-send` | `tried` is kept only once the send ends | `NoDuplicateChannelSendOnRestart` |
| `resends-timed-out` | a timed-out card is not kept, so the restarted hub sends it again | `NoDuplicateChannelSendOnRestart` |

## LandingInTurn

A TLA+ model of landing in turn (`packages/hub/src/landing.ts`, #4415): four changes judged on main, PASS, BLOCKED on the budget window alone, FAIL and INVALID each with only a budget-window requirement open; one outside push to main; two worktrees of one repo landing; a forge that may drop a file from what it merged; and one hub crash, which loses everything but the record.

- `NeverLandFailOrInvalid`: no FAIL, INVALID or INCONCLUSIVE change lands, whatever it left open. A verdict whose word comes only from its budget-window rows, such as INVALID for a window requirement with no check, is the model's BLOCKED on the window.
- `NoUnjudgedTreeOnMain`: main never takes a tree no verdict covered: the forge takes the judged merge commit only while main is the one it was judged on.
- `RepoWidePauseAcrossWorktrees`: once a read-back finds another tree on main, no worktree of the repo lands.
- `NoLostIssueCloseOnCrash`: once no landing is begun and unsettled, every change that landed clean has its issue closed.

`LandingInTurn.cfg` is the hub's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `window-any-outcome` | the base's `onlyWindow`: any non-PASS whose open requirements the budget window settles lands | `NeverLandFailOrInvalid` |
| `merge-on-moved-main` | the base's `PUT /pulls/:n/merge` by head alone: the forge merges onto main as it stands | `NoUnjudgedTreeOnMain` |
| `pause-per-worktree` | the base's main watch keyed by the checkout's folder | `RepoWidePauseAcrossWorktrees` |
| `unsynced-intent` | the base's landing kept only in the lander's own file, lost with the crash | `NoLostIssueCloseOnCrash` |

## LeaseKernel

A TLA+ model of the lease table (`packages/leases/src/index.ts`) and the record's leases projection and lifecycle gate (`packages/record/src/{projections,lifecycle}.ts`), on one host, an exact key held exclusive or shared, and a pool of `PoolSize` units (#4414). A lease's host only decides which leases can conflict: `LeaseKernel-two-hosts.cfg` checks the fix on two hosts with two lease IDs and a pool of one, and `packages/record/test/lifecycle.test.ts` holds the record's two-host cases. Two lease tables share one record. Each decides on what it read of the record, then appends `lease.acquired`; the other's append can land between the two, and the record's gate refuses whichever conflicts with a lease it holds. A table tells its caller granted only once it reads its append back held. A run's process goes `starting`, `tracked`, `ended` (or is cleaned up before it is tracked); a table releases its own leases.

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

Run a model from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RemoteHostAndRootPlan.cfg RemoteHostAndRootPlan.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config MultiDeviceAndChannels.cfg MultiDeviceAndChannels.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config LandingInTurn.cfg LandingInTurn.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config LeaseKernel.cfg LeaseKernel.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config SpoolAndPowerCut.cfg SpoolAndPowerCut.tla
```

`TLC-RUN.txt` holds one run of each config of each model. #4422 runs this folder in the local preflight.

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

# AgentToolDiscoverability

A TLA+ model of an agent drawing through `deep_show` (`packages/hub/src/{tools,mcp-operations,canvas}.ts` and the canvas core's `crates/deep-show/src/hub.rs`, #4445): over `Calls` calls it starts a new document or works on one it has, sends the document as a JSON object or as its JSON text, and may ask for a dry run. Each constant is one thing the hub does:

- `MintsDoc`: `doc: null` mints a document ID and the reply's `doc` gives it, so a new document needs no ID made beforehand.
- `TakesObjects`: `document`, `patch`, `deep_job`'s `params` and `call_action`'s `input` take a JSON object as well as its JSON text.
- `DryRunKeepsRev`: `dry_run: true` checks the document and returns its issues with the current `rev`, and makes no revision.
- `StartGroups`: the groups of tools (`canvas`, `drive`, `hosts`) a client that reads `tools/list` again is listed at its start, beside the core tools (#5284); none.
- `ListsOnRequest`: a group is listed once the agent calls one of its tools or reads a guide that names one.
- `CoreTokens`, `CanvasTokens`, `DriveTokens`, `HostsTokens`, `Budget`: the tokens of the core list with the core skill and of each group's tools, as `gpt-tokenizer` 4.0.0 `o200k_base` counts them, and the 2,000 a start may hold.

`CanMintNewDocWithoutPreMint`: no call starting a document is stuck for want of an ID. `AcceptsNativeJsonObjects`: no call is refused for sending an object. `DryRunKeepsRevision`: no dry run advances `rev`. `LeanCoreTokenBudget`: until a group is asked for, what is listed holds no more than `Budget` tokens. `ListedOnRequest`: the groups listed are those listed at the start and those asked for, no fewer and no more.

`AgentToolDiscoverability.cfg` is the hub's design. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `needs-doc` | `doc` must be an ID minted beforehand | `CanMintNewDocWithoutPreMint` |
| `strings-only` | an object is refused; only JSON text passes | `AcceptsNativeJsonObjects` |
| `dry-run-writes` | a dry run makes a revision | `DryRunKeepsRevision` |
| `lists-every-group` | the start lists every group | `LeanCoreTokenBudget` |
| `lists-nothing-on-request` | a group asked for is never listed | `ListedOnRequest` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config AgentToolDiscoverability.cfg AgentToolDiscoverability.tla
```

The model is of the protocol, not the code: `tests/acceptance/4445` and `tests/acceptance/5284` hold the code to each constant.
