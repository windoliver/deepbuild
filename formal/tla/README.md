# TLA+ models of the hub

Each model's own `.cfg` is the hub's design; each other `.cfg` of that model plants one wrong program, and TLC must find its invariant violated.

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

Run a model from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RemoteHostAndRootPlan.cfg RemoteHostAndRootPlan.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config MultiDeviceAndChannels.cfg MultiDeviceAndChannels.tla
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config LandingInTurn.cfg LandingInTurn.tla
```

`TLC-RUN.txt` holds one run of each config of each model. #4422 runs this folder in the local preflight.
