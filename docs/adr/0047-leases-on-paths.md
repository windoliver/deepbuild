# 0047: Leases on paths

Status: accepted (#354). The design says what a path lease is, what is denied before a call and what is compared after it, under Sessions that know about each other (Hard stops), Before each command and Lease; the decisions below are the ones written nowhere else.

## A path key

- **A star inside a name is matched, not refused.** `packages/leases/src/index.ts`, `meeting`, `named`. #354's criteria lease `src/api/*.ts` and read the star as a pattern inside its segment. #3863 had refused such a key, one of the two ways its own body offered, and left the choice to the owner. One walk serves both levels: over a key's segments, where `**` is a run of segments, and over a name's characters, where `*` is a run of characters. Two names meet when some name fits both.
- **The core's `path` kind** has a cap of 1,000 leases a host, as the core's pools have, no cooldown and no cost.
- **A lease names no repo.** Its repo is its holder session's, read from the session map, and a lease whose holder the map doesn't hold is held against nobody. Two repos on one host that lease the same glob still meet in the table; nothing here settles that.

## What a call writes

- **deep-hook says what a shell call writes.** `crates/deep-hook/src/reach.rs`, `field`; `hook.request@3`'s `reach`, a minor. At PreToolUse it sends `writes` and `known`. A line is known when every run of it was read whole, none is a script file's, an interpreter's inline program, a fetched program, a pattern or a computed argument, and each program is on one of two short lists: `READERS`, which write nothing but through a redirection, and `WRITERS`, whose files the matcher's `written` already reads. Any other program is unknown, so it is compared after it ends: a program left off a list costs a read, never a write nobody saw.
- **More than 256 paths, or a path over 4,096 bytes, is unknown.** The contract's bounds.
- **A line that is known and writes nothing sends no `reach`.**
- **An edit's and a patch's paths are the adapter's**, the `paths` of its `tool.before`, as the session map reads them (#352).
- **A path is resolved as the session map resolves a patch's.** `packages/hub/src/path-leases.ts`, `under`. `..` is folded, then the deepest folder that exists is read through its links. Its worktree is the one whose `.git` stands above it, so a write into any worktree of the repo is matched by its path from that worktree's top.
- **A write that names a folder is a write to everything under it.** It is matched as `<path>/**`.
- **A session's own lease.** A path its own lease covers is not denied, and a changed file its own lease covers is not counted, so two holders of shared leases both write.
- **An MCP call is not held to path leases.** The issue names edits and shell commands.

## Before and after

- **The event loop holds a call for the gate only while some path lease is held.** `packages/hub/src/server.ts`, `gated`; `PathLeases.refresh`. The core says so beside the sessions it asks for, read from the record's `leases` table at the hub's start, at each hook, at each read of the session map and on the map's poll. With no path lease held, no call waits on the core for this.
- **The before state is read in a thread of its own, and stays there.** `packages/hub/src/path-state-worker.ts`, `walk`; `PathLeases.state`. The thread starts at the first read and walks the command's worktree and each holder's with the file system's blocking calls, never under `.git`, entering a folder only when a lease could match a path under it. It keeps each before state, compares it itself and sends back only the files that changed. Read in the core's thread instead, 64 files at a time through the file system's own threads, 20,000 files took 718 ms and the three other sessions' hooks came back at under half their rate (#354's ninth criterion, measured at a load of 38 on 18 cores).
- **A file's stamp is its size, its modification time in milliseconds and its inode.**
- **When a compare runs.** `hook`, `settle`. At the call's own PostToolUse or PostToolUseFailure; at the session's stop, prompt or end; at any other hook of the session, at most once a second; and for a command the loop facts read as started in the background, when the core no longer lists it as running, read on the map's 2 s poll. Each compare moves the before state forward, so the next names only what changed since.
- **A before state is let go at its call's own end, or at the session's stop, prompt or end.** Two calls of one session can run side by side, so the next hook alone ends nothing.
- **The holder's own writes** are the paths its edits, patches and known shell writes named, from their PreToolUse on; one still in flight when a before state is read counts too.
- **Two sessions whose commands of unknown reach run at once are each asked** when a leased file changes: nothing says which wrote it.
- **The ask names every command of the session whose before state is still open.** `pass`. Two calls side by side, a command in the background, or a call whose own end hook came late each leave more than one open, and nothing says which wrote the file.

## The ask and the notice

- **One ask a session and lease.** `broke`; `packages/asks/sources.json`, `lease.broken`, an exception. Its key is `lease.broken:<session>:<lease>`, found again in the record's `asks`, so a restart raises no second. Its options are to let the change stand, the default, or to have the session put it back; the answer goes to the session and changes nothing DeepBuild denies.
- **The holder's notice holds no command.** A command line is the other agent's text. It names the session, the files and the lease, and says the person is asked once.
- **The deny says how to ask**, with `deep_ask`. The next free path for a declared unique name waits for #353, which declares them.

## Moved

- `realSync` moved from `packages/hub/src/siblings.ts` to `path-leases.ts`, which both read. Its comment said: a path through its symlinks is its deepest existing folder's real path, and the rest as written.
